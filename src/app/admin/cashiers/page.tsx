"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PeriodPicker, useStats } from "@/components/admin/stats-ui";
import { PageHeader } from "@/components/PageHeader";
import type { CashierRow, StatsRequest } from "@/lib/dashboard-stats";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { CashierDetailView } from "./CashierDetailView";

const MISTAKE_KINDS = ["reducedAfterPrint", "lineRemoved", "cancelled", "reprint"] as const;

function CashierList({ request }: { request: StatsRequest }) {
  const t = useTranslations();
  const { data, loading, error } = useStats<CashierRow[]>("stats.cashiers", request);

  if (error) return <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>;
  if (!data) return <p className="text-stone-600">{t("common.loading")}</p>;
  return (
    <ul className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${loading ? "opacity-60" : ""}`}>
      {data.map((c) => (
        <li key={c.userId}>
          <Link
            href={`/admin/cashiers?id=${encodeURIComponent(c.userId)}`}
            className="block h-full rounded-2xl border border-stone-200 bg-white p-4 hover:border-amber-300 sm:p-5"
          >
            <span className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="min-w-0 break-words text-lg font-semibold text-stone-900">
                {c.displayName}
                {c.active ? null : (
                  <span className="text-sm font-normal text-stone-600"> ({t("admin.cashiers.inactive")})</span>
                )}
              </span>
              <span className="font-bold tabular-nums text-stone-900">{formatTmt(c.revenueTmt)}</span>
            </span>
            <span className="block text-sm text-stone-600">
              {t("admin.dashboard.openCount", { count: String(c.count) })}
            </span>
            <span className="mt-3 block border-t border-stone-200 pt-2 text-sm">
              {MISTAKE_KINDS.map((kind) => (
                <span key={kind} className="flex justify-between gap-3 py-1">
                  <span className="text-stone-700">{t(`admin.cashiers.kind.${kind}`)}</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      kind === "reducedAfterPrint" && c[kind] > 0 ? "text-red-700" : "text-stone-900"
                    }`}
                  >
                    {c[kind]}
                  </span>
                </span>
              ))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CashiersContent() {
  const t = useTranslations();
  const userId = useSearchParams().get("id");
  const [request, setRequest] = useState<StatsRequest>({ period: "day" });

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {userId ? (
        <CashierDetailView
          key={userId}
          userId={userId}
          request={request}
          picker={<PeriodPicker value={request} onChange={setRequest} />}
        />
      ) : (
        <>
          <PageHeader title={t("admin.cashiers.title")} backHref="/admin/dashboard" />
          <PeriodPicker value={request} onChange={setRequest} />
          <CashierList request={request} />
        </>
      )}
    </div>
  );
}

export default function AdminCashiersPage() {
  return (
    <Suspense fallback={null}>
      <CashiersContent />
    </Suspense>
  );
}
