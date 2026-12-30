"use client";

import { useState, type FormEvent } from "react";
import { AdminFormModal } from "@/components/admin/AdminFormModal";
import { unikassaInvoke } from "@/lib/electron-api";
import { useTranslations } from "@/lib/i18n/LocaleProvider";

type ResetResult = { ok: true; orders: number; backupFile: string } | { ok: false; code?: string };

/** Lets an admin delete all orders, e.g. after testing. Asks for the password first. */
export function ResetOrdersSettings({ actorUserId }: { actorUserId?: string }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function openDialog() {
    setPassword("");
    setError(null);
    setDone(null);
    setOpen(true);
  }

  async function reset(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<ResetResult>("orders.resetAll", { actorUserId, password });
      if (!res.ok) {
        setError(
          t(
            res.code === "wrong_password"
              ? "admin.settings.resetOrders.wrongPassword"
              : "admin.settings.resetOrders.failed",
          ),
        );
        return;
      }
      setOpen(false);
      setDone(
        t("admin.settings.resetOrders.done", { count: String(res.orders), file: res.backupFile }),
      );
    } catch {
      setError(t("admin.settings.resetOrders.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-red-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-medium text-stone-800">{t("admin.settings.resetOrders")}</h2>
      <p className="mt-1 text-sm text-stone-500">{t("admin.settings.resetOrders.hint")}</p>
      <button
        type="button"
        className="mt-4 min-h-[48px] touch-manipulation rounded-xl border border-red-300 bg-white px-4 py-2 text-base font-medium text-red-800 hover:bg-red-50"
        onClick={openDialog}
      >
        {t("admin.settings.resetOrders")}
      </button>
      {done ? (
        <p className="mt-3 break-words text-sm text-emerald-800" role="status">
          {done}
        </p>
      ) : null}
      <AdminFormModal
        open={open}
        title={t("admin.settings.resetOrders")}
        onClose={() => setOpen(false)}
        onSubmit={(e) => void reset(e)}
        submitLabel={t("admin.settings.resetOrders.confirm")}
        busy={busy}
      >
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
          {t("admin.settings.resetOrders.warning")}
        </p>
        <label className="block text-sm font-medium text-stone-600">
          {t("admin.settings.resetOrders.password")}
          <input
            type="password"
            required
            autoComplete="off"
            className="mt-1 min-h-[48px] w-full touch-manipulation rounded-xl border border-stone-300 px-4 py-3 text-base outline-none focus:ring-2 focus:ring-stone-400"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error ? (
          <p className="text-sm text-red-800" role="alert">
            {error}
          </p>
        ) : null}
      </AdminFormModal>
    </section>
  );
}
