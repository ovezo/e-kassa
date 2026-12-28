"use client";

import { OrderType } from "@prisma/client";
import { useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { buildReceiptPrintHtml } from "@/lib/pos/receipt-html";
import { calcReceiptTotals, type ReceiptLine } from "@/lib/pos/receipt-print";
import { buildReceiptPrintPayload, receiptPrintLabels } from "@/lib/pos/receipt-print-payload";
import {
  parseReceiptTemplate,
  RECEIPT_TEMPLATE_SETTING,
  RECEIPT_TEMPLATES,
  type ReceiptTemplate,
} from "@/lib/pos/receipt-template";
import { DEFAULT_VENUE_NAME } from "@/lib/pos/venue";

const SAMPLE_LINES: ReceiptLine[] = [
  { id: "1", productName: "Latte", unitPriceTmt: 30, qty: 2, lineTotalTmt: 60 },
  { id: "2", productName: "Cheesecake", unitPriceTmt: 40, qty: 1, lineTotalTmt: 40 },
];

type ReceiptTemplateSettingsProps = {
  settings: Record<string, string>;
  actorUserId?: string;
  onError: (message: string | null) => void;
  onReload: () => Promise<void>;
};

/** Which layout customer receipts print in; each choice shows a sample. A tap is saved. */
export function ReceiptTemplateSettings({
  settings,
  actorUserId,
  onError,
  onReload,
}: ReceiptTemplateSettingsProps) {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  const selected = parseReceiptTemplate(settings[RECEIPT_TEMPLATE_SETTING]);

  function sampleHtml(template: ReceiptTemplate): string {
    const labels = receiptPrintLabels(t);
    labels.footer = settings.receipt_footer ?? labels.footer;
    return buildReceiptPrintHtml({
      ...buildReceiptPrintPayload({
        venueName: settings.venue_name ?? DEFAULT_VENUE_NAME,
        venueAddress: settings.venue_address ?? "",
        cashierName: "Kassir 1",
        customerLabel: "5",
        timestamp: new Date(),
        orderType: OrderType.TABLE,
        lines: SAMPLE_LINES,
        totals: calcReceiptTotals(OrderType.TABLE, SAMPLE_LINES, {
          serviceFeePercent: 10,
          fullDeliveryFeeTmt: 0,
          includeDelivery: false,
          discountType: "PERCENT",
          discountValue: 10,
        }),
        labels,
        servicePct: "10",
        template,
      }),
      receiptNo: 128,
    });
  }

  async function save(template: ReceiptTemplate) {
    if (template === selected) return;
    setBusy(true);
    onError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("settings.set", {
        key: RECEIPT_TEMPLATE_SETTING,
        value: template,
        actorUserId,
      });
      if (!res.ok) {
        onError(res.error ?? t("admin.settings.errSave"));
        return;
      }
      await onReload();
    } catch (e) {
      onError(e instanceof Error ? e.message : t("admin.settings.errSave"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-medium text-stone-800">{t("admin.settings.receiptTemplate")}</h2>
      <p className="mt-1 text-sm text-stone-500">{t("admin.settings.receiptTemplateHint")}</p>
      <div className="mt-4 flex flex-wrap gap-4">
        {RECEIPT_TEMPLATES.map((template) => {
          const isSelected = template === selected;
          return (
            <button
              key={template}
              type="button"
              disabled={busy}
              aria-pressed={isSelected}
              onClick={() => void save(template)}
              className={`max-w-full touch-manipulation overflow-hidden rounded-xl border-2 bg-white text-left disabled:opacity-60 ${
                isSelected ? "border-stone-900" : "border-stone-200 hover:border-stone-400"
              }`}
            >
              <span className="flex items-center justify-between gap-2 px-4 py-3 text-base font-medium text-stone-900">
                {t(`admin.settings.receiptTemplate.${template}`)}
                {isSelected ? <span aria-hidden>✓</span> : null}
              </span>
              {/* 80 mm paper; the click belongs to the button. */}
              <iframe
                title={t(`admin.settings.receiptTemplate.${template}`)}
                srcDoc={sampleHtml(template)}
                sandbox=""
                tabIndex={-1}
                className="pointer-events-none h-[340px] w-[80mm] border-t border-stone-200 pt-2"
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
