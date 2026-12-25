import { createHash, createHmac, timingSafeEqual } from "crypto";

export const PANEL_COOKIE = "unikassa_panel";
export const PANEL_SESSION_SECONDS = 7 * 24 * 60 * 60;

/** Derived from both secrets, so changing either one signs every phone out. */
function signingKey(): Buffer {
  return createHmac("sha256", process.env.TURSO_AUTH_TOKEN!.trim())
    .update(`unikassa-panel:${process.env.PANEL_PASSWORD!.trim()}`)
    .digest();
}

function sign(body: string): string {
  return createHmac("sha256", signingKey()).update(body).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export function isPanelPassword(input: string): boolean {
  return safeEqual(input.trim(), process.env.PANEL_PASSWORD!.trim());
}

export function createPanelToken(userId: string, now = Date.now()): string {
  const body = Buffer.from(
    JSON.stringify({ userId, exp: now + PANEL_SESSION_SECONDS * 1000 }),
  ).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** User id of a valid, unexpired token. */
export function readPanelToken(token: string | undefined, now = Date.now()): string | null {
  const [body, signature, ...rest] = token?.split(".") ?? [];
  if (!body || !signature || rest.length > 0 || !safeEqual(signature, sign(body))) return null;
  const { userId, exp } = JSON.parse(Buffer.from(body, "base64url").toString()) as {
    userId: string;
    exp: number;
  };
  return exp > now ? userId : null;
}
