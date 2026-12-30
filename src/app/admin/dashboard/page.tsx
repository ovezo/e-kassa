"use client";

import { formatLocaleDate } from "@/lib/format-datetime";
import Link from "next/link";
import { useState } from "react";
import { AttentionCard } from "@/components/admin/AttentionCard";
import { BusyHours } from "@/components/admin/BusyHours";
import { SalesBarChart } from "@/components/admin/SalesBarChart";
import { SalesByType } from "@/components/admin/SalesByType";
import { CURRENT_COLOR, PeriodPicker, SalesTiles, StatsCard, useStats } from "@/components/admin/stats-ui";
import { TopProductsChart } from "@/components/admin/TopProductsChart";
import { PageHeader } from "@/components/PageHeader";
import type { DashboardStats, StatsRequest } from "@/lib/dashboard-stats";
import { formatTmt } from "@/lib/format-money";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";

export default function AdminDashboardPage() {
  const t = useTranslations();
  const { locale } = useLocale();
  const [request, setRequest] = useState<StatsRequest>({ period: "day" });
  const { data: stats, loading, error } = useStats<DashboardStats>("stats.dashboard", request);

  const dateLabel = (key: string, options: Intl.DateTimeFormatOptions) =>
    formatLocaleDate(`${key}T12:00:00`, locale, options);
  const hour = (key: string) => key.padStart(2, "0");
  const earlierLabel = t(`admin.dashboard.earlier.${request.period}`);

  const parts = stats
    ? ([
        ["products", stats.parts.productsTmt],
        ["serviceFee", stats.parts.serviceTmt],
        ["discounts", -stats.parts.discountTmt],
      ] as const)
    : [];
  const bestCashier = Math.max(1, ...(stats?.cashiers ?? []).map((c) => c.revenueTmt));

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader title={t("admin.dashboard.title")} showBack={false} />
      <PeriodPicker value={request} onChange={setRequest} />
      {error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p> : null}
      {!stats && loading ? <p className="text-stone-600">{t("common.loading")}</p> : null}

      {stats ? (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
          <SalesTiles
            current={stats.current}
            previous={stats.previous}
            when={t(`admin.dashboard.vs.${request.period}`)}
          >
            <Link
              href="/admin/order-history"
              className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 max-xl:col-span-2 sm:p-5"
            >
              <p className="text-sm text-stone-600">{t("admin.dashboard.openNow")}</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-stone-900 sm:text-2xl">
                {formatTmt(stats.open.revenueTmt)}
              </p>
              <p className="mt-1 text-sm text-stone-600">
                {t("admin.dashboard.openCount", { count: String(stats.open.count) })}
              </p>
            </Link>
          </SalesTiles>

          <div className="grid items-start gap-4 lg:grid-cols-3">
            <div className="min-w-0 space-y-4 lg:col-span-2">
              {stats.byDay.length > 0 ? (
                <SalesBarChart
                  title={t("admin.dashboard.byDay")}
                  points={stats.byDay}
                  earlierLabel={earlierLabel}
                  shortLabel={(key) => dateLabel(key, { day: "numeric", month: "numeric" })}
                  fullLabel={(key) =>
                    dateLabel(key, { weekday: "short", day: "numeric", month: "short" })
                  }
                />
              ) : null}
              <SalesBarChart
                title={t("admin.dashboard.byHour")}
                points={stats.byHour}
                earlierLabel={earlierLabel}
                shortLabel={hour}
                fullLabel={(key) => `${hour(key)}:00–${hour(key)}:59`}
              />
              <TopProductsChart rows={stats.products} />
            </div>

            <div className="min-w-0 space-y-4 max-lg:order-first">
              <AttentionCard reprintCount={stats.reprintCount} />
              <StatsCard title={t("admin.dashboard.mix")}>
                <SalesByType byType={stats.byType} />
                <dl className="mt-3 border-t border-stone-200 pt-2 text-sm tabular-nums">
                  {parts.map(([name, amount]) => (
                    <div key={name} className="flex justify-between gap-3 py-1.5">
                      <dt className="text-stone-700">{t(`admin.dashboard.${name}`)}</dt>
                      <dd className="text-stone-900">{formatTmt(amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-stone-200 py-1.5 font-semibold">
                    <dt>{t("admin.dashboard.total")}</dt>
                    <dd>{formatTmt(stats.current.revenueTmt)}</dd>
                  </div>
                  {stats.parts.deliveryTmt > 0 ? (
                    <div className="flex justify-between gap-3 border-t border-stone-200 py-1.5 text-stone-600">
                      <dt>{t("admin.dashboard.deliveryFee")}</dt>
                      <dd>{formatTmt(stats.parts.deliveryTmt)}</dd>
                    </div>
                  ) : null}
                </dl>
              </StatsCard>
              <StatsCard title={t("admin.dashboard.cancelled")} note={t("admin.dashboard.cancelledNote")}>
                <Link
                  href="/admin/order-history"
                  className="mt-2 flex min-h-[44px] items-center justify-between gap-3 tabular-nums"
                >
                  <span className="text-sm text-stone-900 underline">
                    {t("admin.dashboard.openCount", { count: String(stats.cancelled.count) })}
                  </span>
                  <span className="font-bold text-stone-900">{formatTmt(stats.cancelled.revenueTmt)}</span>
                </Link>
              </StatsCard>
              <StatsCard title={t("admin.nav.cashiers")} note={t("admin.dashboard.cashiersNote")}>
                {stats.cashiers.length === 0 ? (
                  <p className="mt-3 text-stone-600">{t("admin.dashboard.noSales")}</p>
                ) : null}
                <ul className="mt-2">
                  {stats.cashiers.map((c) => (
                    <li key={c.userId}>
                      <Link
                        href={`/admin/cashiers?id=${encodeURIComponent(c.userId)}`}
                        className="block rounded-lg py-2 text-sm hover:bg-stone-50"
                      >
                        <span className="flex justify-between gap-3">
                          <span className="min-w-0 break-words font-semibold text-stone-900 underline">
                            {c.displayName}
                          </span>
                          <span className="tabular-nums text-stone-900">{formatTmt(c.revenueTmt)}</span>
                        </span>
                        <span className="my-1.5 block h-2 rounded-full bg-stone-100">
                          <span
                            className="block h-2 rounded-full"
                            style={{
                              width: `${(c.revenueTmt / bestCashier) * 100}%`,
                              backgroundColor: CURRENT_COLOR,
                            }}
                          />
                        </span>
                        <span className="text-stone-600">
                          {t("admin.dashboard.openCount", { count: String(c.count) })}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </StatsCard>
            </div>
          </div>

          <BusyHours counts={stats.busyHours} />
        </div>
      ) : null}
    </div>
  );
}
