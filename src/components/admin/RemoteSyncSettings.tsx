"use client";

import { useCallback, useEffect, useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { syncErrorKey } from "@/lib/sync-errors";

type SyncStatus = { configured?: boolean; url?: string | null };

const input =
  "mt-1 w-full min-h-[48px] touch-manipulation rounded-xl border border-stone-300 px-4 py-3 text-base outline-none focus:ring-2 focus:ring-stone-400";

/** Connects this restaurant computer to the shared Turso database. */
export function RemoteSyncSettings({ actorUserId }: { actorUserId?: string }) {
  const t = useTranslations();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    const next = await unikassaInvoke<SyncStatus>("sync.status");
    setStatus(next);
    setUrl(next.url ?? "");
  }, []);

  useEffect(() => {
    if (window.unikassa) void load();
  }, [load]);

  if (!status) return null;

  async function save() {
    setBusy(true);
    setErrorCode(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; code?: string }>("sync.configure", {
        url,
        token,
        actorUserId,
      });
      if (!res.ok) {
        setErrorCode(res.code ?? "failed");
        return;
      }
      // Loads the page again so that the Sync button appears in the header.
      window.location.reload();
    } catch {
      setErrorCode("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-medium text-stone-800">{t("sync.settings.title")}</h2>
      <p className="mt-1 text-sm text-stone-500">
        {status.configured ? t("sync.settings.connected") : t("sync.settings.hint")}
      </p>
      <form
        className="mt-4 grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="text-sm font-medium text-stone-600">
          {t("sync.settings.url")}
          <input
            className={input}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="libsql://…turso.io"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="text-sm font-medium text-stone-600">
          {t("sync.settings.token")}
          <input
            type="password"
            className={input}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={status.configured ? "••••••••" : ""}
            autoComplete="off"
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={busy || !url.trim() || !token.trim()}
            className="min-h-[48px] touch-manipulation rounded-xl bg-stone-900 px-4 py-2 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-50"
          >
            {busy ? t("sync.settings.checking") : t("sync.settings.connect")}
          </button>
        </div>
      </form>
      {errorCode ? (
        <p className="mt-3 text-sm text-red-800" role="alert">
          {t(syncErrorKey(errorCode))}
        </p>
      ) : null}
    </section>
  );
}
