import { ipcMain } from "electron";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { logPrint } from "../services/print-log";
import { printReceiptHtml } from "../services/print-receipt";
import { handleSyncChannel } from "../services/remote-sync";
import { handleKeyboardChannel } from "../services/touch-keyboard";
import { buildReceiptPrintHtml, type ReceiptPrintPayload } from "../../src/lib/pos/receipt-html";
import { RECEIPT_TEMPLATES } from "../../src/lib/pos/receipt-template";
import { dispatchIpc } from "../../src/lib/server/ipc/index";

const envelope = z.object({
  channel: z.string(),
  payload: z.unknown().optional(),
});

/** IPC may pass `Date` (structured clone); coerce to ISO string for print HTML. */
const ipcTimestamp = z.preprocess((value) => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}, z.string().min(1));

const printReceiptSchema = z.object({
  venueName: z.string(),
  venueAddress: z.string(),
  cashierName: z.string(),
  customerLabel: z.string(),
  note: z.string(),
  timestamp: ipcTimestamp,
  orderType: z.enum(["TABLE", "TAKEAWAY_PICKUP", "TAKEAWAY_DELIVERY"]),
  lines: z.array(
    z.object({
      id: z.string(),
      productName: z.string(),
      unitPriceTmt: z.number(),
      qty: z.number().int().positive(),
      lineTotalTmt: z.number(),
    }),
  ),
  totals: z.object({
    subtotalTmt: z.number(),
    serviceFeeTmt: z.number(),
    deliveryFeeTmt: z.number(),
    totalTmt: z.number(),
    serviceFeeWaived: z.boolean().optional(),
    discountTmt: z.number().optional(),
    discountPercent: z.number().optional(),
  }),
  labels: z.object({
    kassir: z.string(),
    musderi: z.string(),
    bellik: z.string(),
    wagt: z.string(),
    sene: z.string(),
    colProduct: z.string(),
    colQty: z.string(),
    colPrice: z.string(),
    colTotal: z.string(),
    grandTotal: z.string(),
    eltipBerme: z.string(),
    hyzmat: z.string(),
    arzanladys: z.string(),
    receiptNo: z.string(),
    footer: z.string(),
  }),
  servicePct: z.string(),
  logo: z
    .object({
      dataUrl: z.string().min(1),
      widthPercent: z.number().min(10).max(100),
    })
    .optional(),
  receiptNo: z.number().int().optional(),
  kitchen: z.boolean().optional(),
  cancelReason: z.string().optional(),
  template: z.enum(RECEIPT_TEMPLATES).optional(),
  printedAt: z.string().optional(),
  breakdown: z
    .object({
      title: z.string(),
      rows: z.array(z.object({ name: z.string(), amountTmt: z.number() })),
      courier: z.object({ name: z.string(), amountTmt: z.number() }).optional(),
    })
    .optional(),
  report: z
    .object({
      title: z.string(),
      period: z.string(),
      sections: z.array(
        z.object({
          title: z.string(),
          totalTmt: z.number(),
          rows: z.array(
            z.object({
              name: z.string(),
              amountTmt: z.number(),
              note: z.string().optional(),
              detail: z.string(),
            }),
          ),
        }),
      ),
    })
    .optional(),
});

export function registerIpcHandlers(prisma: PrismaClient): void {
  ipcMain.removeHandler("unikassa");
  ipcMain.handle("unikassa", async (evt, raw: unknown) => {
    const parsed = envelope.safeParse(raw);
    if (!parsed.success) {
      throw new Error("Invalid IPC envelope");
    }

    if (parsed.data.channel === "print.log") {
      const body = z
        .object({
          message: z.string(),
          detail: z.unknown().optional(),
        })
        .safeParse(parsed.data.payload);
      if (body.success) logPrint(body.data.message, body.data.detail);
      return { ok: true as const };
    }

    if (parsed.data.channel === "print.receipt") {
      const body = printReceiptSchema.safeParse(parsed.data.payload);
      if (!body.success) {
        logPrint("Invalid print payload", { issues: body.error.flatten() });
        return { ok: false as const, error: "Invalid print payload", dialogFallback: true };
      }
      const printerRow = await prisma.setting.findUnique({
        where: { key: "receipt_printer_name" },
      });
      const html = buildReceiptPrintHtml(body.data as ReceiptPrintPayload);
      return printReceiptHtml(html, printerRow?.value);
    }

    if (parsed.data.channel === "keyboard.show" || parsed.data.channel === "keyboard.hide") {
      return handleKeyboardChannel(evt.sender, parsed.data.channel);
    }

    if (parsed.data.channel.startsWith("sync.")) {
      return handleSyncChannel(prisma, parsed.data.channel, parsed.data.payload);
    }

    return dispatchIpc(prisma, parsed.data.channel, parsed.data.payload);
  });
}
