export type SyncErrorCode =
  | "not_configured"
  | "invalid_input"
  | "forbidden"
  | "network"
  | "auth"
  | "other_device"
  | "busy"
  | "failed";

export class SyncError extends Error {
  constructor(
    readonly code: SyncErrorCode,
    message: string = code,
  ) {
    super(message);
  }
}
