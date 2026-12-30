"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { StockAlertBadge } from "@/components/stock/StockAlertBadge";
import type { StockAlertItem } from "@/components/stock/StockAlertBanner";
import { useTranslations } from "@/lib/i18n/LocaleProvider";

type NavItem = { href: string; labelKey: string; icon: ReactNode };

const TABS: NavItem[] = [
  {
    href: "/admin/dashboard",
    labelKey: "admin.nav.dashboard",
    icon: <path d="M4 20V10m5.5 10V4M15 20v-7m5 7V8" />,
  },
  {
    href: "/admin/order-history",
    labelKey: "admin.nav.orders",
    icon: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3zm3 5h6m-6 4h6" />,
  },
  {
    href: "/admin/stock",
    labelKey: "admin.nav.stock",
    icon: <path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5v-9zm0 0L12 12l8.5-4.5M12 12v9" />,
  },
  {
    href: "/admin/catalog",
    labelKey: "admin.nav.catalog",
    icon: <path d="M4 4h6.5v6.5H4V4zm9.5 0H20v6.5h-6.5V4zM4 13.5h6.5V20H4v-6.5zm9.5 0H20V20h-6.5v-6.5z" />,
  },
];

const MORE_LINKS = [
  { href: "/admin/receipts", labelKey: "admin.nav.receipts" },
  { href: "/admin/cashiers", labelKey: "admin.nav.cashiers" },
  { href: "/admin/bonuses", labelKey: "admin.nav.bonuses" },
  { href: "/admin/users", labelKey: "admin.nav.users" },
  { href: "/admin/settings", labelKey: "admin.nav.settings" },
];

const tab =
  "flex min-h-[56px] w-full touch-manipulation flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium";
const tabActive = "text-amber-900";
const tabIdle = "text-stone-500";

function TabIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Bottom tab bar of the admin pages on phones. Wider screens have the links in the header. */
export function AdminMobileNav({
  exitAction,
  stockAlerts,
  reductionCount,
}: {
  exitAction: ReactNode;
  stockAlerts: StockAlertItem[];
  /** Orders reduced after printing that no admin has checked. */
  reductionCount: number;
}) {
  const t = useTranslations();
  const pathname = usePathname() ?? "";
  const [moreOpen, setMoreOpen] = useState(false);
  const isActive = (href: string) => pathname.startsWith(href);
  const moreActive = moreOpen || MORE_LINKS.some((l) => isActive(l.href));

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  return (
    <div className="md:hidden">
      {moreOpen ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-stone-900/40"
            aria-label={t("common.close")}
            onClick={() => setMoreOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-40 rounded-t-2xl bg-white p-4 shadow-xl">
            <ul className="divide-y divide-stone-100">
              {MORE_LINKS.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex min-h-[52px] touch-manipulation items-center px-2 text-base ${
                      isActive(l.href) ? "font-semibold text-amber-900" : "text-stone-800"
                    }`}
                  >
                    {t(l.labelKey)}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-stone-200 pt-3">
              <LanguageSwitcher />
              {exitAction}
            </div>
          </div>
        </>
      ) : null}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="grid grid-cols-5">
          {TABS.map((item) => {
            const active = !moreOpen && isActive(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`${tab} ${active ? tabActive : tabIdle}`}
                >
                  <span className="relative">
                    <TabIcon>{item.icon}</TabIcon>
                    {item.href === "/admin/stock" ? (
                      <StockAlertBadge items={stockAlerts} className="absolute -right-3 -top-1" />
                    ) : null}
                    {item.href === "/admin/dashboard" && reductionCount > 0 ? (
                      <span className="absolute -right-3 -top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold tabular-nums text-white">
                        {reductionCount}
                      </span>
                    ) : null}
                  </span>
                  <span className="max-w-full truncate">{t(item.labelKey)}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((open) => !open)}
              className={`${tab} ${moreActive ? tabActive : tabIdle}`}
            >
              <TabIcon>
                <path d="M4 7h16M4 12h16M4 17h16" />
              </TabIcon>
              <span className="max-w-full truncate">{t("admin.nav.more")}</span>
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
