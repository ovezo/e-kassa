"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { StockItemRow } from "@/app/admin/stock/stock-ui";
import { stockInput, STOCK_UNITS } from "@/app/admin/stock/stock-ui";
import { useTranslations } from "@/lib/i18n/LocaleProvider";

export function findStockItemByName(
  items: StockItemRow[],
  name: string,
): StockItemRow | null {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return null;
  return items.find((i) => i.name.toLowerCase() === trimmed) ?? null;
}

type Props = {
  items: StockItemRow[];
  value: string;
  onValueChange: (text: string) => void;
  onSelectItem?: (item: StockItemRow) => void;
  disabled?: boolean;
};

export function StockItemCombobox({
  items,
  value,
  onValueChange,
  onSelectItem,
  disabled,
}: Props) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const lower = value.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!lower) return items;
    return items.filter((i) => i.name.toLowerCase().includes(lower));
  }, [items, lower]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function pickItem(item: StockItemRow) {
    onValueChange(item.name);
    onSelectItem?.(item);
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="relative min-w-0 flex-1">
      <input
        className={stockInput}
        value={value}
        disabled={disabled}
        autoComplete="off"
        placeholder={t("admin.stock.namePlaceholder")}
        onFocus={() => setOpen(true)}
        onChange={(e) => onValueChange(e.target.value)}
      />
      {open && filtered.length > 0 ? (
        <ul
          className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-stone-200 bg-white py-1 shadow-lg"
          role="listbox"
        >
          {filtered.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="w-full px-4 py-2.5 text-left text-base hover:bg-stone-100"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickItem(item)}
              >
                {item.name}
                <span className="ml-2 text-sm text-stone-500">
                  ({t(`admin.stock.unit.${item.unit}`)})
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
