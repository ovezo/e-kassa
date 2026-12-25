"use client";

import { useState } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import {
  REPRINT_REASON_PRESET_MAX_LENGTH,
  REPRINT_REASONS_MAX_COUNT,
  reprintReasons,
} from "@/lib/pos/reprint-reasons";

type ReprintReasonsSettingsProps = {
  settings: Record<string, string>;
  actorUserId?: string;
  onError: (message: string | null) => void;
  onReload: () => Promise<void>;
};

/** Admin list of the quick reasons offered when a receipt is printed again. */
export function ReprintReasonsSettings({
  settings,
  actorUserId,
  onError,
  onReload,
}: ReprintReasonsSettingsProps) {
  const t = useTranslations();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const reasons = reprintReasons(settings, t);
  const trimmed = draft.trim();
  const isDuplicate = reasons.some((r) => r.toLowerCase() === trimmed.toLowerCase());
  const isFull = reasons.length >= REPRINT_REASONS_MAX_COUNT;

  async function save(next: string[]): Promise<boolean> {
    setBusy(true);
    onError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>(
        "settings.setReprintReasons",
        { reasons: next, actorUserId },
      );
      if (!res.ok) {
        onError(res.error ?? t("admin.settings.errSave"));
        return false;
      }
      await onReload();
      return true;
    } catch (e) {
      onError(e instanceof Error ? e.message : t("admin.settings.errSave"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-medium text-stone-800">{t("admin.settings.reprintReasons")}</h2>
      <p className="mt-1 text-sm text-stone-500">{t("admin.settings.reprintReasonsHint")}</p>

      {reasons.length > 0 ? (
        <ul className="mt-4 divide-y divide-stone-100 rounded-xl border border-stone-200">
          {reasons.map((reason) => (
            <li key={reason} className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="min-w-0 break-words text-base text-stone-900">{reason}</span>
              <button
                type="button"
                disabled={busy}
                aria-label={`${t("common.delete")}: ${reason}`}
                onClick={() => void save(reasons.filter((r) => r !== reason))}
                className="min-h-[44px] shrink-0 touch-manipulation rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-800 hover:bg-red-50 disabled:opacity-50"
              >
                {t("common.delete")}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-stone-500">{t("admin.settings.reprintReasonsEmpty")}</p>
      )}

      <form
        className="mt-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!trimmed || isDuplicate || isFull) return;
          void save([...reasons, trimmed]).then((saved) => {
            if (saved) setDraft("");
          });
        }}
      >
        <input
          value={draft}
          maxLength={REPRINT_REASON_PRESET_MAX_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("admin.settings.reprintReasonNew")}
          aria-label={t("admin.settings.reprintReasonNew")}
          className="min-h-[48px] min-w-[220px] flex-1 rounded-xl border border-stone-300 px-4 py-2 text-base outline-none focus:ring-2 focus:ring-stone-400"
        />
        <button
          type="submit"
          disabled={busy || !trimmed || isDuplicate || isFull}
          className="min-h-[48px] touch-manipulation rounded-xl bg-stone-900 px-4 py-2 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-50"
        >
          {t("admin.settings.reprintReasonAdd")}
        </button>
      </form>
      {trimmed && isDuplicate ? (
        <p className="mt-2 text-sm text-red-800">{t("admin.settings.reprintReasonDuplicate")}</p>
      ) : null}
      {isFull ? (
        <p className="mt-2 text-sm text-stone-500">
          {t("admin.settings.reprintReasonsFull", { max: String(REPRINT_REASONS_MAX_COUNT) })}
        </p>
      ) : null}
    </section>
  );
}
