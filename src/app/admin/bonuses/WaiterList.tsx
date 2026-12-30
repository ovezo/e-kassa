"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AdminFormModal } from "@/components/admin/AdminFormModal";
import { StatsCard } from "@/components/admin/stats-ui";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import type { WaiterRow } from "@/lib/pos/waiter";
import { readSession } from "@/lib/session";

const btn =
  "min-h-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50";

/** Adds, renames and switches off waiters. */
export function WaiterList({ onChanged }: { onChanged: () => void }) {
  const t = useTranslations();
  const [waiters, setWaiters] = useState<WaiterRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** `id` null = a new waiter. */
  const [form, setForm] = useState<{ id: string | null; name: string } | null>(null);
  const closeForm = useCallback(() => setForm(null), []);

  const load = useCallback(async () => {
    try {
      setWaiters(await unikassaInvoke<WaiterRow[]>("waiters.list"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.dashboard.errLoad"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(channel: string, payload: object) {
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>(channel, {
        ...payload,
        actorUserId: readSession()?.id,
      });
      if (!res.ok) setError(res.error ?? t("admin.settings.errSave"));
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("admin.settings.errSave"));
    } finally {
      setBusy(false);
      setForm(null);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = form?.name.trim();
    if (!form || !name) return;
    void (form.id
      ? change("waiters.update", { id: form.id, name })
      : change("waiters.create", { name }));
  }

  return (
    <StatsCard title={t("admin.bonus.waiterList")} note={t("admin.bonus.waiterListHint")}>
      {error ? <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p> : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => setForm({ id: null, name: "" })}
        className="mt-3 min-h-[44px] touch-manipulation rounded-xl bg-stone-900 px-4 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-50"
      >
        {t("admin.bonus.addWaiter")}
      </button>
      {waiters?.length === 0 ? <p className="mt-3 text-stone-600">{t("admin.bonus.noWaiters")}</p> : null}
      <ul className="mt-2 divide-y divide-stone-200">
        {waiters?.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className={`min-w-0 break-words font-medium ${w.active ? "text-stone-900" : "text-stone-500"}`}>
              {w.name}
              {w.active ? null : <span className="font-normal"> ({t("admin.cashiers.inactive")})</span>}
            </span>
            <span className="flex flex-wrap gap-2">
              <button type="button" className={btn} disabled={busy} onClick={() => setForm({ id: w.id, name: w.name })}>
                {t("common.edit")}
              </button>
              <button
                type="button"
                className={btn}
                disabled={busy}
                onClick={() => void change("waiters.update", { id: w.id, active: !w.active })}
              >
                {t(w.active ? "admin.users.deactivate" : "admin.users.activate")}
              </button>
              {/* A waiter with orders stays, or their bonuses would lose their name. */}
              {w._count.orders === 0 ? (
                <button
                  type="button"
                  className={`${btn} border-red-200 text-red-800 hover:bg-red-50`}
                  disabled={busy}
                  onClick={() => {
                    if (confirm(t("admin.bonus.confirmDelete", { name: w.name }))) {
                      void change("waiters.delete", { id: w.id });
                    }
                  }}
                >
                  {t("common.delete")}
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <AdminFormModal
        open={form !== null}
        title={t(form?.id ? "admin.bonus.editWaiter" : "admin.bonus.addWaiter")}
        onClose={closeForm}
        onSubmit={submit}
        submitLabel={t("common.save")}
        busy={busy}
      >
        <label className="block text-sm font-medium text-stone-600">
          {t("admin.users.name")}
          <input
            autoFocus
            required
            maxLength={64}
            value={form?.name ?? ""}
            onChange={(e) => setForm((f) => (f ? { ...f, name: e.target.value } : f))}
            className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 px-4 text-base text-stone-900 outline-none focus:ring-2 focus:ring-stone-400"
          />
        </label>
      </AdminFormModal>
    </StatsCard>
  );
}
