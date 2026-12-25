import { clearSession, type SessionUser } from "./session";

export type PanelStatus = {
  user: SessionUser;
  /** Changes made here that the restaurant has not picked up yet. */
  pendingChanges: number;
  lastSyncedAt: string | null;
};

export class PanelError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Fired after every change, so that the header can count it. */
export const PANEL_CHANGED_EVENT = "unikassa-panel-changed";

async function panelFetch<T>(init?: RequestInit): Promise<T> {
  const res = await fetch("/api/panel/", { cache: "no-store", ...init });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new PanelError(res.status, data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

function post<T>(channel: string, payload?: unknown): Promise<T> {
  return panelFetch<T>({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channel, payload }),
  });
}

export function fetchPanelStatus(): Promise<PanelStatus> {
  return panelFetch<PanelStatus>();
}

export async function panelLogin(login: string, password: string): Promise<SessionUser> {
  return (await post<{ user: SessionUser }>("panel.login", { login, password })).user;
}

export async function panelLogout(): Promise<void> {
  await post("panel.logout");
  clearSession();
}

/** Same channels as in the restaurant app, run on the server for the signed-in admin. */
export async function panelInvoke<T>(channel: string, payload?: unknown): Promise<T> {
  try {
    const result = await post<T>(channel, payload);
    window.dispatchEvent(new Event(PANEL_CHANGED_EVENT));
    return result;
  } catch (e) {
    if (e instanceof PanelError && e.status === 401) {
      clearSession();
      window.location.assign("/login/");
    }
    throw e;
  }
}
