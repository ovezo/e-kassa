/** Setting row holding the admin's quick reprint reasons, as a JSON string array. */
export const REPRINT_REASONS_SETTING = "reprint_reasons";
export const REPRINT_REASONS_MAX_COUNT = 20;
export const REPRINT_REASON_PRESET_MAX_LENGTH = 60;

const DEFAULT_REASON_KEYS = [
  "pos.reprint.reasonPrinter",
  "pos.reprint.reasonCustomer",
  "pos.reprint.reasonChanged",
];

/** Saved reasons, or the translated defaults until an admin edits the list. */
export function reprintReasons(
  settings: Record<string, string>,
  t: (key: string) => string,
): string[] {
  const raw = settings[REPRINT_REASONS_SETTING];
  if (raw === undefined) return DEFAULT_REASON_KEYS.map((key) => t(key));
  return JSON.parse(raw) as string[];
}
