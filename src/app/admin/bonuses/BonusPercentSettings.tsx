"use client";

import { useEffect, useState } from "react";
import { StatsCard } from "@/components/admin/stats-ui";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import {
  BONUS_KINDS,
  BONUS_PERCENT_DEFAULT,
  BONUS_PERCENT_SETTINGS,
  isValidBonusPercent,
  type BonusKind,
} from "@/lib/pos/bonus";
import { readSession } from "@/lib/session";

type Percents = Record<BonusKind, string>;

export function BonusPercentSettings() {
  const t = useTranslations();
  const [saved, setSaved] = useState<Percents | null>(null);
  const [draft, setDraft] = useState<Percents>({ waiter: "", cashier: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    unikassaInvoke<Record<string, string>>("settings.getAll").then(
      (settings) => {
        const of = (kind: BonusKind) => settings[BONUS_PERCENT_SETTINGS[kind]] ?? BONUS_PERCENT_DEFAULT;
        const percents = { waiter: of("waiter"), cashier: of("cashier") };
        setSaved(percents);
        setDraft(percents);
      },
      (e: unknown) => setError(e instanceof Error ? e.message : t("admin.settings.errLoad")),
    );
  }, [t]);

  async function save(kind: BonusKind) {
    const value = draft[kind].trim().replace(",", ".");
    if (!isValidBonusPercent(value)) {
      setError(t("admin.bonus.errPercent"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("settings.set", {
        key: BONUS_PERCENT_SETTINGS[kind],
        value,
        actorUserId: readSession()?.id,
      });
      if (!res.ok) {
        setError(res.error ?? t("admin.settings.errSave"));
        return;
      }
      setSaved((s) => (s ? { ...s, [kind]: value } : s));
      setDraft((d) => ({ ...d, [kind]: value }));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.settings.errSave"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <StatsCard title={t("admin.bonus.percentTitle")} note={t("admin.bonus.percentHint")}>
      {error ? <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p> : null}
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {BONUS_KINDS.map((kind) => (
          <form
            key={kind}
            onSubmit={(e) => {
              e.preventDefault();
              void save(kind);
            }}
          >
            <label className="text-sm font-medium text-stone-600" htmlFor={`bonus-${kind}`}>
              {t(`admin.bonus.percent.${kind}`)}
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                id={`bonus-${kind}`}
                inputMode="decimal"
                className="min-h-[48px] w-24 rounded-xl border border-stone-300 px-4 text-base outline-none focus:ring-2 focus:ring-stone-400"
                value={draft[kind]}
                disabled={!saved || busy}
                onChange={(e) => setDraft((d) => ({ ...d, [kind]: e.target.value }))}
              />
              <span className="text-stone-600">%</span>
              <button
                type="submit"
                disabled={!saved || busy || draft[kind] === saved[kind]}
                className="min-h-[48px] touch-manipulation rounded-xl bg-stone-900 px-4 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-40"
              >
                {t("common.save")}
              </button>
            </div>
          </form>
        ))}
      </div>
    </StatsCard>
  );
}
