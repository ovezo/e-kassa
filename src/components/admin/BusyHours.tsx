"use client";

import { formatLocaleDate } from "@/lib/format-datetime";
import { BUSINESS_DAY_START_HOUR } from "@/lib/business-day";
import { useLocale, useTranslations } from "@/lib/i18n/LocaleProvider";
import { StatsCard } from "./stats-ui";

const STEPS = ["#fff4ec", "#ffe2d0", "#ffc9a8", "#ffa877", "#f98a50", "#a8410c"];
const HOURS = Array.from({ length: 24 }, (_, i) => (i + BUSINESS_DAY_START_HOUR) % 24);
const DAYS = [0, 1, 2, 3, 4, 5, 6];

/** Order counts per weekday and hour: hours run across on wide screens and down on phones. */
export function BusyHours({ counts }: { counts: number[][] }) {
  const t = useTranslations();
  const { locale } = useLocale();
  const max = Math.max(1, ...counts.flat());
  // 1 January 2024 was a Monday.
  const dayName = (day: number) =>
    formatLocaleDate(new Date(2024, 0, 1 + day), locale, {
      weekday: "short",
    });
  const hourName = (i: number) => String(HOURS[i]).padStart(2, "0");

  const cell = (day: number, hour: number) => {
    const count = counts[day]![hour]!;
    const step = count === 0 ? 0 : Math.ceil((count / max) * (STEPS.length - 1));
    return (
      <td key={`${day}-${hour}`} className="p-px">
        <span
          className="flex h-8 items-center justify-center rounded text-xs tabular-nums"
          style={{
            backgroundColor: STEPS[step],
            color: step === STEPS.length - 1 ? "#ffffff" : "#1c1917",
          }}
        >
          {count > 0 ? count : ""}
        </span>
      </td>
    );
  };
  const head = "p-px text-center text-xs font-medium tabular-nums text-stone-600";

  return (
    <StatsCard title={t("admin.dashboard.busy")} note={t("admin.dashboard.busyNote")}>
      <table className="mt-3 hidden w-full table-fixed md:table">
        <thead>
          <tr>
            <td className="w-10" />
            {HOURS.map((_, hour) => (
              <th key={hour} scope="col" className={head}>
                {hourName(hour)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DAYS.map((day) => (
            <tr key={day}>
              <th scope="row" className={head}>
                {dayName(day)}
              </th>
              {HOURS.map((_, hour) => cell(day, hour))}
            </tr>
          ))}
        </tbody>
      </table>
      <table className="mt-3 w-full table-fixed md:hidden">
        <thead>
          <tr>
            <td className="w-8" />
            {DAYS.map((day) => (
              <th key={day} scope="col" className={head}>
                {dayName(day)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {HOURS.map((_, hour) => (
            <tr key={hour}>
              <th scope="row" className={head}>
                {hourName(hour)}
              </th>
              {DAYS.map((day) => cell(day, hour))}
            </tr>
          ))}
        </tbody>
      </table>
    </StatsCard>
  );
}
