const KNOWN_CODES = [
  "not_configured",
  "invalid_input",
  "forbidden",
  "network",
  "auth",
  "other_device",
  "busy",
];

/** Dictionary key for an error code from the sync.* channels. */
export function syncErrorKey(code: string | undefined): string {
  return `sync.err.${code && KNOWN_CODES.includes(code) ? code : "failed"}`;
}
