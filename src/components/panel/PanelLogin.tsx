"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { PanelError, panelLogin } from "@/lib/panel-api";
import { saveSession } from "@/lib/session";

const KNOWN_ERRORS = ["invalid_credentials", "too_many_attempts", "not_synced_yet"];

const input =
  "mt-1 w-full rounded-xl border border-stone-300 px-4 py-3 text-base outline-none focus:ring-2 focus:ring-stone-400";

/** Sign-in of the phone panel. Unlike the till, it does not list the users. */
export function PanelLogin() {
  const router = useRouter();
  const t = useTranslations();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      saveSession(await panelLogin(login, password));
      router.replace("/admin/dashboard");
    } catch (e) {
      if (!(e instanceof PanelError)) setError(t("panel.err.network"));
      else setError(KNOWN_ERRORS.includes(e.message) ? t(`panel.err.${e.message}`) : e.message);
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-stone-50 px-4">
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h1 className="text-center text-2xl font-semibold text-stone-800">{t("panel.title")}</h1>
        <label className="block text-sm font-medium text-stone-600">
          {t("panel.login")}
          <input
            className={input}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </label>
        <label className="block text-sm font-medium text-stone-600">
          {t("panel.password")}
          <input
            type="password"
            className={input}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error ? (
          <p className="text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="min-h-[48px] w-full touch-manipulation rounded-xl bg-stone-900 px-4 py-3 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-50"
        >
          {busy ? t("common.loading") : t("panel.signIn")}
        </button>
      </form>
      <LanguageSwitcher />
    </div>
  );
}
