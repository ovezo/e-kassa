"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { OrderType } from "@prisma/client";
import type { SalesMetric, StatsRequest } from "@/lib/dashboard-stats";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import type { BonusKind } from "@/lib/pos/bonus";
import { readSession } from "@/lib/session";
import { STATS_PERIODS } from "@/lib/stats-period";

export const CURRENT_COLOR = "#f47230";
export const EARLIER_COLOR = "#cfcac5";
export const TYPE_COLORS: Record<OrderType, string> = {
  TABLE: "#f47230",
  TAKEAWAY_PICKUP: "#257de0",
  TAKEAWAY_DELIVERY: "#00a888",
};

export function StatsCard({
  title,
  note,
  className = "",
  children,
}: {
  title: string;
  note?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 ${className}`}>
      <h2 className="text-lg font-semibold text-stone-900">{title}</h2>
      {note ? <p className="text-sm text-stone-600">{note}</p> : null}
      {children}
    </section>
  );
}

/** Change against an earlier value; nothing when there is nothing to compare with. */
export function Delta({ current, previous }: { current: number; previous: number }) {
  if (previous === 0) return null;
  const percent = Math.round(((current - previous) / previous) * 1000) / 10;
  if (percent === 0) return <span className="font-semibold text-stone-600">0%</span>;
  return (
    <span className={`whitespace-nowrap font-semibold ${percent > 0 ? "text-green-800" : "text-red-700"}`}>
      {percent > 0 ? "▲ +" : "▼ −"}
      {Math.abs(percent)}%
    </span>
  );
}

export function averageBill(metric: SalesMetric): number {
  return metric.count > 0 ? metric.revenueTmt / metric.count : 0;
}

export function SalesTiles({
  current,
  previous,
  when,
  children,
}: {
  current: SalesMetric;
  previous: SalesMetric;
  /** What `previous` is, e.g. "last week by now". */
  when: string;
  children?: ReactNode;
}) {
  const t = useTranslations();
  const tiles = [
    {
      label: t("admin.dashboard.revenue"),
      value: formatTmt(current.revenueTmt),
      before: formatTmt(previous.revenueTmt),
      pair: [current.revenueTmt, previous.revenueTmt],
    },
    {
      label: t("admin.dashboard.orders"),
      value: String(current.count),
      before: String(previous.count),
      pair: [current.count, previous.count],
    },
    {
      label: t("admin.dashboard.average"),
      value: formatTmt(averageBill(current)),
      before: formatTmt(averageBill(previous)),
      pair: [averageBill(current), averageBill(previous)],
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {tiles.map((tile, i) => (
        <div
          key={tile.label}
          className={`min-w-0 rounded-2xl border p-4 sm:p-5 ${
            i === 0 ? "border-transparent bg-[#ffc27a] max-xl:col-span-2" : "border-stone-200 bg-white"
          }`}
        >
          <p className={`text-sm ${i === 0 ? "text-stone-900" : "text-stone-600"}`}>{tile.label}</p>
          <p
            className={`mt-1 break-words font-bold tabular-nums text-stone-900 ${
              i === 0 ? "text-3xl" : "text-xl sm:text-2xl"
            }`}
          >
            {tile.value}
          </p>
          <p className={`mt-1 text-sm ${i === 0 ? "text-stone-900" : "text-stone-600"}`}>
            <Delta current={tile.pair[0]!} previous={tile.pair[1]!} />{" "}
            {t("admin.dashboard.was", { value: tile.before, when })}
          </p>
        </div>
      ))}
      {children}
    </div>
  );
}

export function PeriodPicker({
  value,
  onChange,
}: {
  value: StatsRequest;
  onChange: (value: StatsRequest) => void;
}) {
  const t = useTranslations();
  const [custom, setCustom] = useState(value.period === "custom");
  const [from, setFrom] = useState(value.from ?? "");
  const [to, setTo] = useState(value.to ?? "");

  function pickDates(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    if (nextFrom && nextTo && nextFrom <= nextTo) {
      onChange({ period: "custom", from: nextFrom, to: nextTo });
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-wrap gap-1 rounded-2xl bg-stone-200/70 p-1">
        {STATS_PERIODS.map((period) => {
          const active = custom ? period === "custom" : period === value.period;
          return (
            <button
              key={period}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setCustom(period === "custom");
                if (period === "custom") pickDates(from, to);
                else onChange({ period });
              }}
              className={`min-h-[44px] touch-manipulation rounded-xl px-4 text-base font-medium ${
                active ? "bg-stone-900 text-white" : "text-stone-700 hover:bg-stone-200"
              }`}
            >
              {t(`admin.dashboard.period.${period}`)}
            </button>
          );
        })}
      </div>
      {custom ? (
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["from", from, (v: string) => pickDates(v, to)],
              ["to", to, (v: string) => pickDates(from, v)],
            ] as const
          ).map(([name, date, set]) => (
            <label key={name} className="text-sm text-stone-600">
              {t(`admin.dashboard.${name}`)}
              <input
                type="date"
                value={date}
                min={name === "to" ? from : undefined}
                onChange={(e) => set(e.target.value)}
                className="mt-0.5 block min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900"
              />
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Loads a stats channel; keeps showing the last figures while the next ones load. */
export function useStats<T>(
  channel: string,
  request: StatsRequest,
  userId?: string,
  bonusKind?: BonusKind,
) {
  const t = useTranslations();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { period, from, to } = request;

  const load = useCallback(() => {
    let current = true;
    setLoading(true);
    setError(null);
    unikassaInvoke<{ ok: true; data: T } | { ok: false; error: string }>(channel, {
      actorUserId: readSession()?.id,
      period,
      from,
      to,
      userId,
      bonusKind,
    })
      .then((res) => {
        if (!current) return;
        if (res.ok) setData(res.data);
        else setError(res.error);
      })
      .catch((e: unknown) => {
        if (current) setError(e instanceof Error ? e.message : t("admin.dashboard.errLoad"));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [channel, period, from, to, userId, bonusKind, t]);

  useEffect(() => load(), [load]);

  return { data, loading, error };
}
