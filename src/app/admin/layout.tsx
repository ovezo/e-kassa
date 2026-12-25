"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IS_CLOUD_PANEL } from "@/lib/cloud-panel";
import { fetchPanelStatus, panelLogout, type PanelStatus } from "@/lib/panel-api";
import { readSession, saveSession, type SessionUser } from "@/lib/session";
import { AdminMobileNav } from "@/components/admin/AdminMobileNav";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { PanelStatusBar } from "@/components/panel/PanelStatusBar";
import { StockAlertBadge } from "@/components/stock/StockAlertBadge";
import { StockAlertBanner } from "@/components/stock/StockAlertBanner";
import { useStockAlerts } from "@/components/stock/use-stock-alerts";
import { SyncButton } from "@/components/sync/SyncButton";
import { useTranslations } from "@/lib/i18n/LocaleProvider";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [panelStatus, setPanelStatus] = useState<PanelStatus | null>(null);
  const t = useTranslations();
  const page = usePathname()?.replace(/\/$/, "");
  const stockAlerts = useStockAlerts(user !== null);

  useEffect(() => {
    if (IS_CLOUD_PANEL) {
      // The sign-in lives in a cookie that outlasts the tab; ask the server who it is.
      fetchPanelStatus().then(
        (status) => {
          saveSession(status.user);
          setPanelStatus(status);
          setUser(status.user);
        },
        () => router.replace("/login"),
      );
      return;
    }
    const s = readSession();
    if (!s) {
      router.replace("/login");
      return;
    }
    if (s.role !== "ADMIN") {
      router.replace("/pos/open");
      return;
    }
    setUser(s);
  }, [router]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-stone-500">
        {t("common.loading")}
      </div>
    );
  }

  const exitAction = IS_CLOUD_PANEL ? (
    <button
      type="button"
      onClick={() => void panelLogout().then(() => router.replace("/login"))}
      className="min-h-[44px] touch-manipulation rounded-xl px-4 py-2.5 text-base font-medium text-amber-900 underline"
    >
      {t("pos.nav.logout")}
    </button>
  ) : (
    <Link
      href="/pos/open"
      className="min-h-[44px] touch-manipulation rounded-xl px-4 py-2.5 text-base font-medium text-amber-900 underline"
    >
      {t("admin.backPos")}
    </Link>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="hidden flex-wrap items-center gap-3 border-b border-amber-100 bg-amber-50 px-4 py-3 md:flex">
        {/* <span className="text-lg font-semibold text-amber-950">{t("admin.brand")}</span> */}
        <nav className="flex flex-wrap text-base sm:gap-2">
          <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/dashboard"
          >
            {t("admin.nav.dashboard")}
          </Link>
          <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/order-history"
          >
            {t("admin.nav.orderHistory")}
          </Link>
          <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/receipts"
          >
            {t("admin.nav.receipts")}
          </Link>
          <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/users"
          >
            {t("admin.nav.users")}
          </Link>
          {/* <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/logs"
          >
            {t("admin.nav.logs")}
          </Link> */}
          <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/catalog"
          >
            {t("admin.nav.catalog")}
          </Link>
          <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/stock"
          >
            {t("admin.nav.stock")}
            <StockAlertBadge items={stockAlerts} className="ml-1.5" />
          </Link>
          <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/settings"
          >
            {t("admin.nav.settings")}
          </Link>
          {/* <Link
            className="min-h-[44px] touch-manipulation rounded-xl px-3 py-2.5 hover:bg-amber-100 sm:px-4"
            href="/admin/reports"
          >
            {t("admin.nav.reports")}
          </Link> */}
        </nav>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <SyncButton />
          <LanguageSwitcher variant="amber" />
          {exitAction}
        </div>
      </header>
      {panelStatus ? <PanelStatusBar initial={panelStatus} /> : null}
      <main className="flex-1 bg-stone-50 p-4 pb-[calc(72px+env(safe-area-inset-bottom))] md:pb-4">
        {page === "/admin/dashboard" || page === "/admin/stock" ? (
          <div className="space-y-2 empty:hidden [&:not(:empty)]:mb-4">
            <StockAlertBanner items={stockAlerts} />
          </div>
        ) : null}
        {children}
      </main>
      <AdminMobileNav exitAction={exitAction} stockAlerts={stockAlerts} />
    </div>
  );
}
