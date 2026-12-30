/** Receipt date: `15.05.2026` */
export function formatReceiptPrintDate(iso: string): string {
  const d = new Date(iso);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

/** Receipt time: `19:33:35` */
export function formatReceiptPrintTime(iso: string): string {
  const d = new Date(iso);
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  const s = String(d.getSeconds()).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

/** Print time on a receipt: `2026-05-15 19:33` */
export function formatReceiptPrintedAt(iso: string): string {
  const [day, month, year] = formatReceiptPrintDate(iso).split(".");
  return `${year}-${month}-${day} ${formatReceiptPrintTime(iso).slice(0, 5)}`;
}

/** Chromium ships no Turkmen date names, so `toLocaleString("tk")` would print another language. */
const TK_MONTHS = ["ýan", "few", "mar", "apr", "maý", "iýn", "iýl", "awg", "sen", "okt", "noý", "dek"];
const TK_WEEKDAYS = ["ýek", "duş", "siş", "çar", "pen", "ann", "şen"];

/** `toLocaleString` for an app locale (`en`, `ru`, `tk`); Turkmen names are always the short ones. */
export function formatLocaleDate(
  value: string | Date,
  locale: string,
  options: Intl.DateTimeFormatOptions,
  englishTag: "en-US" | "en-GB" = "en-US",
): string {
  const date = new Date(value);
  if (locale !== "tk") {
    return date.toLocaleString(locale === "ru" ? "ru-RU" : englishTag, options);
  }
  return new Intl.DateTimeFormat("en-GB", options)
    .formatToParts(date)
    .map((part) => {
      if (part.type === "weekday") return TK_WEEKDAYS[date.getDay()];
      if (part.type === "month" && !/^\d/.test(part.value)) return TK_MONTHS[date.getMonth()];
      return part.value === "/" ? "." : part.value;
    })
    .join("");
}

/** Date/time for order list cards (no seconds). */
export function formatOrderListDateTime(iso: string, locale: string): string {
  const options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  };
  return formatLocaleDate(iso, locale, options, "en-GB");
}
