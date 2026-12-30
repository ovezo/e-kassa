"use client";

import { useEffect, useState } from "react";
import { useOutdatedPage } from "@/components/sync/use-outdated-page";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatLocaleDate } from "@/lib/format-datetime";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import { syncErrorKey } from "@/lib/sync-errors";

type SyncStatus = {
  configured?: boolean;
  lastSyncedAt?: string | null;
  lastErrorCode?: string | null;
  lastPulledAt?: string | null;
};
type SyncRun = { ok: true; pulled: number; pushed: number } | { ok: false; code: string };

const DONE_MESSAGE_MS = 5000;
/** Reads only the local database. */
const STATUS_POLL_MS = 5000;

function formatSyncTime(iso: string, locale: string): string {
  const isToday = new Date(iso).toDateString() === new Date().toDateString();
  return formatLocaleDate(
    iso,
    locale,
    {
      ...(isToday ? {} : { day: "numeric", month: "short" }),
      hour: "2-digit",
      minute: "2-digit",
    },
    "en-GB",
  );
}

/**
 * Shows when the app last exchanged changes with the phone panel, which it does by itself every
 * few minutes, and starts a sync at once. Shown only in the restaurant app once it is set up.
 */
export function SyncButton() {
  const t = useTranslations();
  const { locale } = useLocale();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (!window.unikassa) return;
    const load = () =>
      void unikassaInvoke<SyncStatus>("sync.status").then(setStatus, () => undefined);
    load();
    const timer = setInterval(load, STATUS_POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const outdated = useOutdatedPage(status?.lastPulledAt);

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
      setStatus((prev) => ({
        ...prev,
        configured: true,
        lastSyncedAt: new Date().toISOString(),
        lastErrorCode: null,
      }));
      setMessage({ text: t("sync.done"), isError: false });
    } catch {
      setMessage({ text: t("sync.err.failed"), isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex items-center gap-2">
      <div className="max-w-52 text-right text-xs leading-tight text-stone-500">
        <p className="tabular-nums">
          {status.lastSyncedAt
            ? t("sync.last", { time: formatSyncTime(status.lastSyncedAt, locale) })
            : t("sync.never")}
        </p>
        {status.lastErrorCode ? (
          <p className="font-medium text-red-700" title={t(syncErrorKey(status.lastErrorCode))}>
            {t("sync.autoFailed")}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void sync()}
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
      ) : outdated ? (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="absolute right-0 top-full z-40 mt-2 w-72 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left text-sm text-amber-950 shadow-lg"
        >
          {t("sync.newData")}
        </button>
      ) : null}
    </div>
  );
}
