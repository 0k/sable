import type { LatestEventView } from '#src/generated/protocol';

import { DAY_MS, HOUR_MS } from '#lib/day.js';
import { dayKey, firstWeekday } from '#lib/ui/date-time.js';

/** A time and where it falls on the calendar, each counted so that a later time is never less. */
export interface Moment {
  time: number;
  /** Its day, in days. */
  day: number;
  /** The first day of its week, in days. */
  week: number;
  /** Its month, in months. */
  month: number;
}

export interface TimePeriod {
  /** Translation key of its name. */
  label: string;
  /** Whether a room last active at `at` belongs to it, `now` being the present. */
  holds: (at: Moment, now: Moment) => boolean;
}

const EARLIER: TimePeriod = { label: 'nav.periodEarlier', holds: () => true };

/**
 * The periods a list in the order of recent activity is cut into, the most recent first: a room
 * belongs to the first one that holds its latest event. Change the steps here. A period has to
 * hold every time after one it holds, so that the periods follow each other down the list.
 */
export const TIME_PERIODS: readonly TimePeriod[] = [
  { label: 'nav.periodLastHour', holds: (at, now) => at.time > now.time - HOUR_MS },
  { label: 'common.today', holds: (at, now) => at.day >= now.day },
  { label: 'common.yesterday', holds: (at, now) => at.day >= now.day - 1 },
  { label: 'nav.periodThisWeek', holds: (at, now) => at.week >= now.week },
  { label: 'nav.periodThisMonth', holds: (at, now) => at.month >= now.month },
  EARLIER,
];

/** `time` on the calendar that dates are shown in: its time zone and its first day of the week. */
export function momentOf(time: number): Moment {
  const [month = 1, date = 1, year = 0] = dayKey(time).split('/').map(Number);
  const midnight = Date.UTC(year, month - 1, date);
  const day = midnight / DAY_MS;
  const weekday = new Date(midnight).getUTCDay();
  return { time, day, week: day - ((weekday - firstWeekday() + 7) % 7), month: year * 12 + month };
}

export function timePeriod(time: number, now: Moment): TimePeriod {
  const at = momentOf(time);
  return TIME_PERIODS.find((period) => period.holds(at, now)) ?? EARLIER;
}

/** What a list row knows of the latest event of its room. */
export type LatestActivity = Pick<LatestEventView, 'timestamp'>;

type Rows = readonly (LatestActivity | null | undefined)[];

/** The time of the nearest room that has one: a room has none before its latest event is known. */
function nearestTime(rows: Rows, index: number, step: 1 | -1): number | null {
  for (let at = index; at >= 0 && at < rows.length; at += step) {
    const time = rows[at]?.timestamp ?? null;
    if (time !== null) return time;
  }
  return null;
}

/**
 * The period to announce above row `index` of a list in the order of recent activity, if any:
 * the one of its room, when the room above it is of another period. A room without a time
 * announces none and stays with the rooms around it, and the first row announces the period the
 * list begins with. A room out of the order of the times, as one kept first by a message that
 * could not be sent, is still under its own period, which is then announced again further down.
 */
export function periodAbove(rows: Rows, index: number, now: Moment): TimePeriod | undefined {
  if (index === 0) {
    const first = nearestTime(rows, 0, 1);
    return first === null ? undefined : timePeriod(first, now);
  }
  const time = rows[index]?.timestamp ?? null;
  const above = nearestTime(rows, index - 1, -1);
  if (time === null || above === null) return undefined;
  const period = timePeriod(time, now);
  return period === timePeriod(above, now) ? undefined : period;
}
