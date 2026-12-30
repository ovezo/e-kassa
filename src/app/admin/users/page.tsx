"use client";

import { PageHeader } from "@/components/PageHeader";
import { useCallback, useEffect, useState } from "react";
import { Role } from "@prisma/client";
import { unikassaInvoke } from "@/lib/electron-api";
import { readSession } from "@/lib/session";
import { ChangePasswordModal } from "@/components/ChangePasswordModal";
import { NumberPad } from "@/components/NumberPad";
import { useTranslations } from "@/lib/i18n/LocaleProvider";

type UserRow = {
  id: string;
  login: string;
  displayName: string;
  role: Role;
  active: boolean;
  createdAt: string;
};

const btn =
  "rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50 disabled:opacity-50";
const btnPrimary =
  "rounded-lg bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50";
const input =
  "mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-base outline-none sm:text-sm focus:ring-2 focus:ring-stone-400";

export default function AdminUsersPage() {
  const t = useTranslations();
  const actorId = readSession()?.id;
  const [users, setUsers] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changingPasswordUser, setChangingPasswordUser] = useState<UserRow | null>(null);
  const [showAddPasswordModal, setShowAddPasswordModal] = useState(false);

  const [form, setForm] = useState({
    login: "",
    password: "",
    displayName: "",
    role: Role.STAFF as Role,
  });

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await unikassaInvoke<UserRow[]>("users.list");
      setUsers(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    if (form.password.length < 3) {
      setError(t("password.tooShort"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>(
        "users.create",
        { ...form, actorUserId: actorId },
      );
      if (!res.ok) {
        setError(res.error ?? "Create failed");
        return;
      }
      setForm({ login: "", password: "", displayName: "", role: Role.STAFF });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(u: UserRow) {
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>(
        "users.update",
        { id: u.id, active: !u.active, actorUserId: actorId },
      );
      if (!res.ok) setError(res.error ?? "Update failed");
      else await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function removeUser(u: UserRow) {
    if (!confirm(t("admin.users.confirmDelete", { login: u.login }))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>(
        "users.delete",
        { id: u.id, actorUserId: actorId },
      );
      if (!res.ok) setError(res.error ?? "Delete failed");
      else await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  function userActions(u: UserRow) {
    return (
      <>
        <button
          type="button"
          className={btn}
          disabled={busy}
          onClick={() => setChangingPasswordUser(u)}
        >
          {t("login.password")}
        </button>
        <button
          type="button"
          className={btn}
          disabled={busy}
          onClick={() => void toggleActive(u)}
        >
          {t(u.active ? "admin.users.deactivate" : "admin.users.activate")}
        </button>
        <button
          type="button"
          className={`${btn} border-red-200 text-red-800 hover:bg-red-50`}
          disabled={busy}
          onClick={() => void removeUser(u)}
        >
          {t("common.delete")}
        </button>
      </>
    );
  }

  return (
    <div className="space-y-5 md:space-y-8">
      <PageHeader title={t("admin.nav.users")} backHref="/admin/dashboard" />

      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {error}
        </p>
      ) : null}

      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-lg font-medium text-stone-800">{t("admin.users.add")}</h2>
        <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={createUser}>
          <div>
            <label className="text-xs font-medium text-stone-600" htmlFor="nu-login">
              {t("login.login")}
            </label>
            <input
              id="nu-login"
              className={input}
              value={form.login}
              onChange={(e) => setForm((f) => ({ ...f, login: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="text-xs font-medium text-stone-600 mb-2 block">
              {t("login.password")}
            </label>
            <div className="flex items-center gap-3">
              <input
                type="password"
                className={`${input} mt-0 flex-1`}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                disabled={busy}
              />
              <button
                type="button"
                className={btn}
                onClick={() => setShowAddPasswordModal(true)}
              >
                {t("admin.users.numpad")}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-stone-600" htmlFor="nu-name">
              {t("setup.displayName")}
            </label>
            <input
              id="nu-name"
              className={input}
              value={form.displayName}
              onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="text-xs font-medium text-stone-600" htmlFor="nu-role">
              {t("admin.users.role")}
            </label>
            <select
              id="nu-role"
              className={input}
              value={form.role}
              onChange={(e) =>
                setForm((f) => ({ ...f, role: e.target.value as Role }))
              }
            >
              <option value={Role.STAFF}>{t("role.STAFF")}</option>
              <option value={Role.ADMIN}>{t("role.ADMIN")}</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className={btnPrimary} disabled={busy}>
              {t("admin.users.create")}
            </button>
          </div>
        </form>
      </section>

      <ul className="space-y-3 md:hidden">
        {users.map((u) => (
          <li key={u.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-medium text-stone-900">{u.displayName}</p>
                <p className="break-words text-sm text-stone-600">
                  {u.login} · {t(`role.${u.role}`)}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                  u.active ? "bg-emerald-50 text-emerald-800" : "bg-stone-200 text-stone-600"
                }`}
              >
                {t(u.active ? "admin.users.active" : "admin.users.inactive")}
              </span>
            </div>
            <div className="mt-3 flex gap-2 [&>button]:min-h-[44px] [&>button]:flex-1 [&>button]:px-1">
              {userActions(u)}
            </div>
          </li>
        ))}
      </ul>

      <section className="hidden overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-600">
            <tr>
              <th className="px-4 py-3">{t("admin.users.name")}</th>
              <th className="px-4 py-3">{t("login.login")}</th>
              <th className="px-4 py-3">{t("admin.users.role")}</th>
              <th className="px-4 py-3">{t("admin.users.active")}</th>
              <th className="px-4 py-3 text-right">{t("admin.users.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-stone-100 last:border-0">
                <td className="px-4 py-3 font-medium text-stone-900">{u.displayName}</td>
                <td className="px-4 py-3 text-stone-600">{u.login}</td>
                <td className="px-4 py-3 text-stone-600">{t(`role.${u.role}`)}</td>
                <td className="px-4 py-3">
                  <span
                    className={
                      u.active ? "text-emerald-700" : "text-stone-400 line-through"
                    }
                  >
                    {t(u.active ? "admin.users.active" : "admin.users.inactive")}
                  </span>
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  {userActions(u)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {changingPasswordUser && (
        <ChangePasswordModal
          userId={changingPasswordUser.id}
          actorId={actorId}
          userName={changingPasswordUser.displayName}
          onClose={() => setChangingPasswordUser(null)}
          onSuccess={() => {
            setChangingPasswordUser(null);
            alert(t("password.changed"));
          }}
        />
      )}

      {showAddPasswordModal && (
        <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[95dvh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-6 text-center">
              <h2 className="text-xl font-semibold text-stone-800">{t("admin.users.setPassword")}</h2>
              <p className="mt-1 text-sm text-stone-500">{t("admin.users.forNew")}</p>
            </div>

          <div className="mb-4">
            <input
              type="password"
              data-number-pad
              className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-center text-lg tracking-widest outline-none focus:border-stone-400 focus:ring-2 focus:ring-stone-400/20"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  setShowAddPasswordModal(false);
                }
              }}
              autoFocus
            />
          </div>

            <NumberPad
              value={form.password}
              onChange={(val) => setForm((f) => ({ ...f, password: val }))}
              onSubmit={() => setShowAddPasswordModal(false)}
            />

            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => setShowAddPasswordModal(false)}
                className="text-sm font-medium text-stone-600 hover:text-stone-900"
              >
                {t("common.close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
