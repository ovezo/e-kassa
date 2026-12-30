"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { NumberPad } from "@/components/NumberPad";
import { formatTmt } from "@/lib/format-money";
import {
  DISCOUNT_PERCENT_PRESETS,
  isValidDiscount,
  type DiscountType,
} from "@/lib/pos/discount";

type Translate = (key: string, params?: Record<string, string>) => string;

type DiscountRowProps = {
  discountTmt: number;
  /** Set when the discount is a percentage; shown next to the label. */
  discountPercent?: number;
  t: Translate;
};

/** Read-only discount line; hidden when there is no discount. */
export function DiscountRow({ discountTmt, discountPercent, t }: DiscountRowProps) {
  if (discountTmt <= 0) return null;
  return (
    <div className="flex justify-between gap-2 text-emerald-800">
      <dt>
        {t("pos.order.discount")}
        {discountPercent ? ` (${discountPercent}%)` : ""}
      </dt>
      <dd className="font-medium tabular-nums">−{formatTmt(discountTmt)}</dd>
    </div>
  );
}

type DiscountPickerProps = {
  type: DiscountType | null;
  value: number;
  disabled?: boolean;
  onChange: (type: DiscountType | null, value: number) => void;
  t: Translate;
};

const chip =
  "min-h-[44px] touch-manipulation rounded-lg border px-1 text-sm font-semibold active:scale-[0.98] disabled:opacity-50";
const chipOn = "border-stone-900 bg-stone-900 text-white";
const chipOff = "border-stone-300 bg-white text-stone-800 hover:bg-stone-50";

/** One-tap percent presets, plus a popup for a custom percent or TMT amount. */
export function DiscountPicker({ type, value, disabled = false, onChange, t }: DiscountPickerProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customType, setCustomType] = useState<DiscountType>("PERCENT");
  const [customValue, setCustomValue] = useState("");

  const isPreset =
    type === "PERCENT" && (DISCOUNT_PERCENT_PRESETS as readonly number[]).includes(value);
  const isCustom = type !== null && !isPreset;
  const parsedCustom = Number(customValue.replace(",", "."));
  const customValid = isValidDiscount(customType, parsedCustom);

  function pick(nextType: DiscountType | null, nextValue: number) {
    setCustomOpen(false);
    onChange(nextType, nextValue);
  }

  function openCustom() {
    setCustomType(type ?? "PERCENT");
    setCustomValue(isCustom ? String(value) : "");
    setCustomOpen(true);
  }

  function applyCustom() {
    if (!disabled && customValid) pick(customType, parsedCustom);
  }

  useEffect(() => {
    if (!customOpen) return;
    // Capture phase: Escape closes only this popup, not the receipt behind it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setCustomOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [customOpen]);

  const customLabel = isCustom
    ? type === "PERCENT"
      ? `${value}%`
      : `${value} TMT`
    : t("pos.order.discountOther");

  return (
    <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3 text-left">
      <div className="mb-2 text-sm font-medium text-stone-700">{t("pos.order.discount")}</div>
      <div className="grid grid-cols-6 gap-1.5">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={type === null}
          className={`${chip} ${type === null ? chipOn : chipOff}`}
          onClick={() => pick(null, 0)}
        >
          {t("pos.order.discountNone")}
        </button>
        {DISCOUNT_PERCENT_PRESETS.map((pct) => {
          const on = type === "PERCENT" && value === pct;
          return (
            <button
              key={pct}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              className={`${chip} ${on ? chipOn : chipOff}`}
              onClick={() => pick("PERCENT", pct)}
            >
              {pct}%
            </button>
          );
        })}
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isCustom}
          aria-haspopup="dialog"
          className={`${chip} ${isCustom ? chipOn : chipOff}`}
          onClick={openCustom}
        >
          {customLabel}
        </button>
      </div>
      {customOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label={t("pos.order.discount")}
            >
              <button
                type="button"
                tabIndex={-1}
                className="absolute inset-0 bg-stone-900/50"
                aria-label={t("common.close")}
                onClick={() => setCustomOpen(false)}
              />
              <div className="relative z-10 w-full max-w-sm space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-stone-900">{t("pos.order.discount")}</h3>
                  <button
                    type="button"
                    className={`${chip} ${chipOff} px-4`}
                    onClick={() => setCustomOpen(false)}
                  >
                    {t("common.cancel")}
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    autoFocus
                    inputMode="decimal"
                    data-number-pad
                    value={customValue}
                    aria-label={t("pos.order.discountValue")}
                    placeholder={t("pos.order.discountValue")}
                    className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 text-base"
                    onChange={(e) => setCustomValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") applyCustom();
                    }}
                  />
                  {(["PERCENT", "AMOUNT"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={customType === kind}
                      className={`${chip} min-w-[56px] ${customType === kind ? chipOn : chipOff}`}
                      onClick={() => setCustomType(kind)}
                    >
                      {kind === "PERCENT" ? "%" : "TMT"}
                    </button>
                  ))}
                </div>
                {customValue && !customValid ? (
                  <p className="text-sm text-red-800">{t("pos.order.discountInvalid")}</p>
                ) : null}
                <NumberPad
                  value={customValue}
                  onChange={setCustomValue}
                  onSubmit={applyCustom}
                  disabled={disabled}
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
