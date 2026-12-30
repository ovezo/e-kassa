import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { BONUS_PERCENT_DEFAULT, BONUS_PERCENT_SETTINGS, isValidBonusPercent } from "../../../pos/bonus";
import {
  REASON_KINDS,
  REASON_PRESET_MAX_LENGTH,
  REASON_PRESET_SETTINGS,
  REASON_PRESETS_MAX_COUNT,
} from "../../../pos/reason-presets";
import {
  isValidReceiptPrintLimit,
  RECEIPT_PRINT_LIMIT_DEFAULTS,
  RECEIPT_PRINT_LIMIT_MAX,
  RECEIPT_PRINT_LIMIT_MIN,
  RECEIPT_PRINT_LIMIT_SETTINGS,
} from "../../../pos/receipt-print-limit";
import {
  DEFAULT_RECEIPT_TEMPLATE,
  isReceiptTemplate,
  RECEIPT_TEMPLATE_SETTING,
} from "../../../pos/receipt-template";
import { DEFAULT_VENUE_NAME } from "../../../pos/venue";
import { audit } from "../audit";
import { isActiveAdmin } from "../is-active-admin";
import {
  clearReceiptLogo,
  parseReceiptLogoWidthPercent,
  readReceiptLogoDataUrl,
  saveReceiptLogoFromBase64,
} from "../../receipt-logo";

const DEFAULTS: Record<string, string> = {
  service_fee_percent: "10",
  delivery_fee_tmt: "3",
  [BONUS_PERCENT_SETTINGS.waiter]: BONUS_PERCENT_DEFAULT,
  [BONUS_PERCENT_SETTINGS.cashier]: BONUS_PERCENT_DEFAULT,
  venue_name: DEFAULT_VENUE_NAME,
  venue_address: "",
  receipt_footer: "NOŞ BOLSUN !",
  receipt_logo_width_percent: "60",
  [RECEIPT_TEMPLATE_SETTING]: DEFAULT_RECEIPT_TEMPLATE,
  [RECEIPT_PRINT_LIMIT_SETTINGS.TABLE]: String(RECEIPT_PRINT_LIMIT_DEFAULTS.TABLE),
  [RECEIPT_PRINT_LIMIT_SETTINGS.TAKEAWAY_PICKUP]: String(RECEIPT_PRINT_LIMIT_DEFAULTS.TAKEAWAY_PICKUP),
  [RECEIPT_PRINT_LIMIT_SETTINGS.TAKEAWAY_DELIVERY]: String(RECEIPT_PRINT_LIMIT_DEFAULTS.TAKEAWAY_DELIVERY),
  /** Optional; partial match. Empty = auto-detect XP-Q80H / Xprinter. */
  receipt_printer_name: "Q80H",
};

const imageMimeEnum = z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]);

async function settingValue(prisma: PrismaClient, key: string): Promise<string | undefined> {
  const row = await prisma.setting.findUnique({ where: { key } });
  return row?.value;
}

export async function handleSettingsChannel(
  prisma: PrismaClient,
  channel: string,
  payload: unknown,
): Promise<unknown> {
  switch (channel) {
    case "settings.getAll": {
      const rows = await prisma.setting.findMany();
      const map = { ...DEFAULTS };
      for (const r of rows) {
        map[r.key] = r.value;
      }
      return map;
    }
    case "settings.set": {
      const parsed = z
        .object({
          key: z.string().min(1).max(64),
          value: z.string().max(2000),
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      if (Object.values(REASON_PRESET_SETTINGS).includes(parsed.data.key)) {
        return { ok: false as const, error: "Use settings.setReasonPresets" };
      }
      if (parsed.data.key === "receipt_logo_width_percent") {
        const n = Number.parseInt(parsed.data.value.trim(), 10);
        if (!Number.isFinite(n) || n < 10 || n > 100) {
          return { ok: false as const, error: "Width must be between 10 and 100" };
        }
      }
      if (
        Object.values(BONUS_PERCENT_SETTINGS).includes(parsed.data.key) &&
        !isValidBonusPercent(parsed.data.value)
      ) {
        return { ok: false as const, error: "Bonus must be between 0 and 100 percent" };
      }
      if (parsed.data.key === RECEIPT_TEMPLATE_SETTING && !isReceiptTemplate(parsed.data.value)) {
        return { ok: false as const, error: "Unknown receipt template" };
      }
      if (
        Object.values(RECEIPT_PRINT_LIMIT_SETTINGS).includes(parsed.data.key) &&
        !isValidReceiptPrintLimit(parsed.data.value)
      ) {
        return {
          ok: false as const,
          error: `Print limit must be between ${RECEIPT_PRINT_LIMIT_MIN} and ${RECEIPT_PRINT_LIMIT_MAX}`,
        };
      }
      await prisma.setting.upsert({
        where: { key: parsed.data.key },
        create: { key: parsed.data.key, value: parsed.data.value },
        update: { value: parsed.data.value },
      });
      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "settings.set",
        entity: "Setting",
        payload: { key: parsed.data.key },
      });
      return { ok: true as const };
    }
    case "settings.setReasonPresets": {
      const parsed = z
        .object({
          kind: z.enum(REASON_KINDS),
          reasons: z
            .array(z.string().trim().min(1).max(REASON_PRESET_MAX_LENGTH))
            .max(REASON_PRESETS_MAX_COUNT),
          actorUserId: z.string(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const { kind, reasons, actorUserId } = parsed.data;
      if (!(await isActiveAdmin(prisma, actorUserId))) {
        return { ok: false as const, error: "Forbidden" };
      }
      const key = REASON_PRESET_SETTINGS[kind];
      const value = JSON.stringify(reasons);
      await prisma.setting.upsert({
        where: { key },
        create: { key, value },
        update: { value },
      });
      await audit(prisma, {
        userId: actorUserId,
        action: "settings.setReasonPresets",
        entity: "Setting",
        payload: { kind, reasons },
      });
      return { ok: true as const };
    }
    case "settings.getReceiptLogo": {
      const dataUrl = readReceiptLogoDataUrl();
      if (!dataUrl) return { ok: false as const };
      const widthRaw = await settingValue(prisma, "receipt_logo_width_percent");
      return {
        ok: true as const,
        dataUrl,
        widthPercent: parseReceiptLogoWidthPercent(widthRaw ?? DEFAULTS.receipt_logo_width_percent),
      };
    }
    case "settings.uploadReceiptLogo": {
      const parsed = z
        .object({
          imageBase64: z.string().min(1).max(6_000_000),
          imageMimeType: imageMimeEnum,
          actorUserId: z.string().optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { ok: false as const, error: "Invalid input" };
      const saved = saveReceiptLogoFromBase64(parsed.data.imageBase64, parsed.data.imageMimeType);
      if (!saved.ok) return saved;
      await audit(prisma, {
        userId: parsed.data.actorUserId,
        action: "settings.uploadReceiptLogo",
        entity: "Setting",
      });
      return { ok: true as const };
    }
    case "settings.clearReceiptLogo": {
      const parsed = z
        .object({ actorUserId: z.string().optional() })
        .safeParse(payload ?? {});
      clearReceiptLogo();
      await audit(prisma, {
        userId: parsed.success ? parsed.data.actorUserId : undefined,
        action: "settings.clearReceiptLogo",
        entity: "Setting",
      });
      return { ok: true as const };
    }
    default:
      throw new Error(`Unknown settings channel: ${channel}`);
  }
}
