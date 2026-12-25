"use client";

import { useEffect, useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { syncErrorKey } from "@/lib/sync-errors";

type SyncStatus = { configured?: boolean; lastSyncedAt?: string | null };
type SyncRun = { ok: true; pulled: number; pushed: number } | { ok: false; code: string };

const DONE_MESSAGE_MS = 5000;

/** Exchanges changes with the phone panel. Shown only in the restaurant app once it is set up. */
export function SyncButton() {
  const t = useTranslations();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (!window.unikassa) return;
    unikassaInvoke<SyncStatus>("sync.status").then(setStatus, () => setStatus(null));
  }, []);

  useEffect(() => {
    if (!message || message.isError) return;
    const timer = setTimeout(() => setMessage(null), DONE_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  if (!status?.configured) return null;

  async function sync() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await unikassaInvoke<SyncRun>("sync.run");
      if (!res.ok) {
        setMessage({ text: t(syncErrorKey(res.code)), isError: true });
        return;
      }
      if (res.pulled > 0) {
        // The page still shows the menu and prices from before.
        window.location.reload();
        return;
      }
      setStatus({ configured: true, lastSyncedAt: new Date().toISOString() });
      setMessage({ text: t("sync.done"), isError: false });
    } catch {
      setMessage({ text: t("sync.err.failed"), isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        disabled={busy}
        onClick={() => void sync()}
        title={
          status.lastSyncedAt
            ? t("sync.last", { time: new Date(status.lastSyncedAt).toLocaleString() })
            : t("sync.never")
        }
        className="min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-4 py-2 text-base text-stone-700 hover:bg-stone-100 disabled:opacity-50"
      >
        {busy ? t("sync.running") : t("sync.button")}
      </button>
      {message ? (
        <p
          role="status"
          onClick={() => setMessage(null)}
          className={`absolute right-0 top-full z-50 mt-2 w-72 cursor-pointer rounded-xl border px-4 py-3 text-sm shadow-lg ${
            message.isError
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
