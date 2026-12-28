/** Occasions on which staff must give a reason, each with its own admin list of quick reasons. */
export const REASON_KINDS = ["reprint", "cancel"] as const;
export type ReasonKind = (typeof REASON_KINDS)[number];

export const REASON_PRESETS_MAX_COUNT = 20;
export const REASON_PRESET_MAX_LENGTH = 60;

/** Setting rows holding the lists, as JSON string arrays. */
export const REASON_PRESET_SETTINGS: Record<ReasonKind, string> = {
  reprint: "reprint_reasons",
  cancel: "cancel_reasons",
};

const DEFAULT_REASON_KEYS: Record<ReasonKind, string[]> = {
  reprint: ["pos.reprint.reasonPrinter", "pos.reprint.reasonCustomer", "pos.reprint.reasonChanged"],
  cancel: ["pos.cancel.reasonMind", "pos.cancel.reasonWait", "pos.cancel.reasonWrong"],
};

/** Saved reasons, or the translated defaults until an admin edits the list. */
export function reasonPresets(
  kind: ReasonKind,
  settings: Record<string, string>,
  t: (key: string) => string,
): string[] {
  const raw = settings[REASON_PRESET_SETTINGS[kind]];
  if (raw === undefined) return DEFAULT_REASON_KEYS[kind].map((key) => t(key));
  return JSON.parse(raw) as string[];
}
