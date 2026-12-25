import { BUSINESS_DAY_START_HOUR, getBusinessDayRange } from "./business-day";

export const STATS_PERIODS = ["day", "week", "month", "custom"] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];

export type PeriodRange = { start: Date; end: Date };

export type PeriodRanges = {
  /** Up to now while the period is still running. */
  current: PeriodRange;
  /** The earlier period, cut off after the same time as `current`. */
  previous: PeriodRange;
  /** End of the whole earlier period. */
  previousFullEnd: Date;
  /** Business days from the start of `current` up to and including its last one. */
  days: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

/** Same day and time in another month, or that month's last day when it is shorter. */
function addMonths(d: Date, months: number): Date {
  const r = new Date(d);
  r.setDate(1);
  r.setMonth(r.getMonth() + months);
  const lastDay = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(d.getDate(), lastDay));
  return r;
}

/** Start of the business day named by a `YYYY-MM-DD` date. */
export function businessDayStart(date: string): Date {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return new Date(year, month - 1, day, BUSINESS_DAY_START_HOUR);
}

/** Whole days between two business-day starts. */
export function daysBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / DAY_MS);
}

/**
 * Every period starts and ends at a business-day boundary, so days add up to
 * weeks and months. A day is compared with the same weekday a week earlier.
 */
export function getPeriodRanges(
  period: StatsPeriod,
  now: Date = new Date(),
  custom?: { from: string; to: string },
): PeriodRanges {
  const today = getBusinessDayRange(now).start;
  let start: Date;
  let end = now;
  let previousStart: Date;
  let previousEnd: Date;
  let previousFullEnd: Date;

  switch (period) {
    case "day":
      start = today;
      previousStart = addDays(start, -7);
      previousEnd = addDays(now, -7);
      previousFullEnd = addDays(previousStart, 1);
      break;
    case "week":
      start = addDays(today, -((today.getDay() + 6) % 7));
      previousStart = addDays(start, -7);
      previousEnd = addDays(now, -7);
      previousFullEnd = start;
      break;
    case "month":
      start = addDays(today, 1 - today.getDate());
      previousStart = addMonths(start, -1);
      previousEnd = new Date(addMonths(today, -1).getTime() + (now.getTime() - today.getTime()));
      previousFullEnd = start;
      break;
    case "custom": {
      if (!custom) throw new Error("A custom period needs from and to");
      start = businessDayStart(custom.from);
      const fullEnd = addDays(businessDayStart(custom.to), 1);
      if (fullEnd < now) end = fullEnd;
      const length = daysBetween(start, fullEnd);
      previousStart = addDays(start, -length);
      previousEnd = addDays(end, -length);
      previousFullEnd = start;
      break;
    }
  }

  return {
    current: { start, end },
    previous: { start: previousStart, end: previousEnd },
    previousFullEnd,
    days: Math.max(1, Math.ceil((end.getTime() - start.getTime()) / DAY_MS)),
  };
}
