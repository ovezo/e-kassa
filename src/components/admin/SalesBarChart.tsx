"use client";

import { useState } from "react";
import type { ChartPoint } from "@/lib/dashboard-stats";
import { formatTmt } from "@/lib/format-money";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { CURRENT_COLOR, EARLIER_COLOR, StatsCard } from "./stats-ui";

/** Paired revenue bars. The line above names the pointed-at or tapped pair, at first the best one. */
export function SalesBarChart({
  title,
  points,
  earlierLabel,
  shortLabel,
  fullLabel,
}: {
  title: string;
  points: ChartPoint[];
  earlierLabel: string;
  shortLabel: (key: string) => string;
  fullLabel: (key: string) => string;
}) {
  const t = useTranslations();
  const [selected, setSelected] = useState<string | null>(null);
  const max = Math.max(1, ...points.flatMap((p) => [p.current.revenueTmt, p.previous.revenueTmt]));
  const best = points.reduce((a, b) => (b.current.revenueTmt > a.current.revenueTmt ? b : a));
  const shown = points.find((p) => p.key === selected) ?? best;
  const labelStep = Math.ceil(points.length / 8);
  const describe = (p: ChartPoint) =>
    t("admin.dashboard.point", {
      when: fullLabel(p.key),
      value: formatTmt(p.current.revenueTmt),
      count: String(p.current.count),
      before: formatTmt(p.previous.revenueTmt),
    });
  const bar = (value: number, color: string) => (
    <span
      className="block max-w-4 flex-1 rounded-t"
      style={{ height: `${(value / max) * 100}%`, backgroundColor: color }}
    />
  );

  return (
    <StatsCard title={title}>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-600">
        {[
          [t("admin.dashboard.thisPeriod"), CURRENT_COLOR],
          [earlierLabel, EARLIER_COLOR],
        ].map(([label, color]) => (
          <span key={label} className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: color }} />
            {label}
          </span>
        ))}
      </div>
      <p className="mt-2 min-h-[2.5rem] text-sm tabular-nums text-stone-900">{describe(shown)}</p>
      <div className="flex h-52 border-b border-stone-400">
        {points.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-label={describe(p)}
            onMouseEnter={() => setSelected(p.key)}
            onFocus={() => setSelected(p.key)}
            onClick={() => setSelected(p.key)}
            className={`flex h-full min-w-0 flex-1 items-end justify-center gap-px px-px sm:gap-0.5 ${
              p.key === shown.key ? "bg-stone-100" : ""
            }`}
          >
            {bar(p.previous.revenueTmt, EARLIER_COLOR)}
            {bar(p.current.revenueTmt, CURRENT_COLOR)}
          </button>
        ))}
      </div>
      <div className="mt-1 flex text-xs tabular-nums text-stone-600" aria-hidden>
        {points.map((p, i) => (
          <span key={p.key} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
            {i % labelStep === 0 ? shortLabel(p.key) : ""}
          </span>
        ))}
      </div>
    </StatsCard>
  );
}
