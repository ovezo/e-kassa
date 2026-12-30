"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PeriodPicker, StatsCard, useStats } from "@/components/admin/stats-ui";
import { PageHeader } from "@/components/PageHeader";
import type { StatsRequest } from "@/lib/dashboard-stats";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { BONUS_KINDS, type BonusKind, type BonusReport, type BonusRow } from "@/lib/pos/bonus";
import { BonusDetailView } from "./BonusDetailView";
import { BonusPercentSettings } from "./BonusPercentSettings";
import { WaiterList } from "./WaiterList";

function BonusTable({ kind, rows }: { kind: BonusKind; rows: BonusRow[] }) {
  const t = useTranslations();
  if (rows.length === 0) return <p className="mt-3 text-stone-600">{t("admin.bonus.noWaiters")}</p>;
  const total = rows.reduce((sum, r) => sum + r.bonusTmt, 0);
  return (
    <>
      <ul className="mt-2 divide-y divide-stone-200">
        {rows.map((r) => (
          <li key={r.id}>
            <Link
              href={`/admin/bonuses?${kind}=${encodeURIComponent(r.id)}`}
              className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-amber-50"
            >
              <span className="min-w-0">
                <span className="block break-words font-semibold text-stone-900">
                  {r.name}
                  {r.active ? null : (
                    <span className="text-sm font-normal text-stone-600"> ({t("admin.cashiers.inactive")})</span>
                  )}
                </span>
                <span className="block text-sm text-stone-600">
                  {t(`admin.bonus.count.${kind}`)}: {r.count} · {formatTmt(r.salesTmt)}
                </span>
              </span>
              <span className="shrink-0 text-lg font-bold tabular-nums text-stone-900">
                {formatTmt(r.bonusTmt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-1 flex justify-between border-t border-stone-900 pt-2 font-bold tabular-nums text-stone-900">
        <span>{t("admin.dashboard.total")}</span>
        <span>{formatTmt(total)}</span>
      </p>
    </>
  );
}

function BonusLists({ request }: { request: StatsRequest }) {
  const t = useTranslations();
  const { data, loading, error } = useStats<BonusReport>("stats.bonuses", request);

  if (error) return <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>;
  if (!data) return <p className="text-stone-600">{t("common.loading")}</p>;
  return (
    <div className={`grid items-start gap-4 lg:grid-cols-2 ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
      <StatsCard title={t("admin.bonus.waiters")} note={t("admin.bonus.waitersNote")}>
        <BonusTable kind="waiter" rows={data.waiters} />
        {data.tablesWithoutWaiter > 0 ? (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
            {t("admin.bonus.withoutWaiter", { count: String(data.tablesWithoutWaiter) })}
          </p>
        ) : null}
      </StatsCard>
      <StatsCard title={t("admin.bonus.cashiers")} note={t("admin.bonus.cashiersNote")}>
        <BonusTable kind="cashier" rows={data.cashiers} />
      </StatsCard>
    </div>
  );
}

function BonusesContent() {
  const t = useTranslations();
  const params = useSearchParams();
  // Salaries are monthly.
  const [request, setRequest] = useState<StatsRequest>({ period: "month" });
  /** Counts changes to the waiter list, to load the figures again. */
  const [version, setVersion] = useState(0);
  const kind = BONUS_KINDS.find((k) => params.get(k));
  const picker = <PeriodPicker value={request} onChange={setRequest} />;

  if (kind) {
    const id = params.get(kind)!;
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        <BonusDetailView key={id} kind={kind} id={id} request={request} picker={picker} />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader title={t("admin.bonus.title")} backHref="/admin/dashboard" />
      {picker}
      <BonusLists key={version} request={request} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <WaiterList onChanged={() => setVersion((v) => v + 1)} />
        <BonusPercentSettings />
      </div>
    </div>
  );
}

export default function AdminBonusesPage() {
  return (
    <Suspense fallback={null}>
      <BonusesContent />
    </Suspense>
  );
}
