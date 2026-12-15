import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { HOUR_MS } from '#lib/day.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';

import {
  momentOf,
  periodAbove,
  TIME_PERIODS,
  timePeriod,
  type LatestActivity,
} from './time-periods.js';

beforeEach(() => {
  setPreference('timeZone', 'UTC');
  setPreference('weekStartDay', 'monday');
});

afterEach(() => {
  setPreference('timeZone', 'auto');
  setPreference('weekStartDay', 'system');
});

const at = (time: string) => Date.parse(time);

/** The period of a room last active at `time`, as its translation key. */
function period(time: string, now: string): string {
  return timePeriod(at(time), momentOf(at(now))).label;
}

/** The latest event of a room, which is still being sent, or could not be, when `sending`. */
function active(time: string, sending = false) {
  return { timestamp: at(time), sending };
}

/** What is announced above each row of a list, as translation keys. */
function announced(rows: readonly (LatestActivity | null | undefined)[], now: string) {
  const present = momentOf(at(now));
  return rows.map((_, index) => periodAbove(rows, index, present)?.label);
}

describe('the period of a room, from the time of its latest event', () => {
  // A Wednesday, in a week that began on Monday the 14th.
  const now = '2026-12-16T15:30:00Z';

  test.each([
    ['half an hour ago', '2026-12-16T15:00:00Z', 'nav.periodLastHour'],
    ['fifty-nine minutes ago', '2026-12-16T14:31:00Z', 'nav.periodLastHour'],
    ['an hour ago to the second', '2026-12-16T14:30:00Z', 'common.today'],
    ['the first instant of today', '2026-12-16T00:00:00Z', 'common.today'],
    ['the last instant of yesterday', '2026-12-15T23:59:59.999Z', 'common.yesterday'],
    ['the first instant of yesterday', '2026-12-15T00:00:00Z', 'common.yesterday'],
    ['the day before yesterday, in this week', '2026-12-14T23:59:00Z', 'nav.periodThisWeek'],
    ['the first instant of this week', '2026-12-14T00:00:00Z', 'nav.periodThisWeek'],
    ['the last day of last week', '2026-12-13T23:59:00Z', 'nav.periodThisMonth'],
    ['the first instant of this month', '2026-12-01T00:00:00Z', 'nav.periodThisMonth'],
    ['the last instant of last month', '2026-11-30T23:59:59.999Z', 'nav.periodEarlier'],
    ['years ago', '2019-03-02T10:00:00Z', 'nav.periodEarlier'],
  ])('%s is in %s', (_, time, expected) => {
    expect(period(time, now)).toBe(expected);
  });

  test('a time ahead of the clock, as a sender with a wrong clock gives, is in the last hour', () => {
    expect(period('2026-12-16T15:35:00Z', now)).toBe('nav.periodLastHour');
    expect(period('2026-12-18T09:00:00Z', now)).toBe('nav.periodLastHour');
  });

  test('just after midnight, the last hour reaches into yesterday', () => {
    const night = '2026-12-16T00:20:00Z';

    expect(period('2026-12-15T23:40:00Z', night)).toBe('nav.periodLastHour');
    expect(period('2026-12-15T23:10:00Z', night)).toBe('common.yesterday');
  });

  test('on the first day of the week, what came before yesterday is no longer this week', () => {
    const monday = '2026-12-14T10:00:00Z';

    expect(period('2026-12-13T18:00:00Z', monday)).toBe('common.yesterday');
    expect(period('2026-12-12T18:00:00Z', monday)).toBe('nav.periodThisMonth');
  });

  test('a week that began last month still counts as this week', () => {
    // Thursday the 3rd, in a week that began on Monday the 30th of November.
    const thursday = '2026-12-03T10:00:00Z';

    expect(period('2026-11-30T08:00:00Z', thursday)).toBe('nav.periodThisWeek');
    expect(period('2026-11-29T08:00:00Z', thursday)).toBe('nav.periodEarlier');
  });

  test('the week begins on the day chosen as the first of the calendar week', () => {
    setPreference('weekStartDay', 'sunday');

    expect(period('2026-12-13T12:00:00Z', now)).toBe('nav.periodThisWeek');
    expect(period('2026-12-12T12:00:00Z', now)).toBe('nav.periodThisMonth');
  });

  test('days are those of the time zone times are shown in', () => {
    const early = '2026-12-16T03:00:00Z';
    const evening = '2026-12-15T23:00:00Z';

    expect(period(evening, early)).toBe('common.yesterday');

    // Noon of the 16th there, and 8 in the morning of the same day.
    setPreference('timeZone', 'Asia/Tokyo');

    expect(period(evening, early)).toBe('common.today');
  });

  test('a day that loses an hour to the clock change keeps its own bounds', () => {
    setPreference('timeZone', 'Europe/Paris');
    // Clocks went from 2:00 to 3:00 on Sunday the 29th of March 2026, a day of 23 hours.
    const monday = '2026-03-30T08:00:00Z';

    expect(period('2026-03-29T22:00:00Z', monday)).toBe('common.today');
    expect(period('2026-03-29T21:59:00Z', monday)).toBe('common.yesterday');
    expect(period('2026-03-28T23:00:00Z', monday)).toBe('common.yesterday');
    expect(period('2026-03-28T22:59:00Z', monday)).toBe('nav.periodThisMonth');
  });

  test('going back in time meets every period once, in their order', () => {
    const present = momentOf(at(now));
    const order = TIME_PERIODS.map((entry) => entry.label);

    const ranks = Array.from({ length: 24 * 70 }, (_, hours) =>
      order.indexOf(timePeriod(at(now) - hours * HOUR_MS, present).label)
    );

    expect(ranks).toEqual(ranks.slice().sort((left, right) => left - right));
    expect([...new Set(ranks)]).toEqual(order.map((_, rank) => rank));
  });
});

describe('the periods announced down a list in the order of recent activity', () => {
  const now = '2026-12-16T15:30:00Z';

  test('each period is announced once, above its first room', () => {
    const rows = [
      active('2026-12-16T15:10:00Z'),
      active('2026-12-16T15:00:00Z'),
      active('2026-12-16T09:00:00Z'),
      active('2026-12-15T20:00:00Z'),
      active('2026-12-15T08:00:00Z'),
      active('2026-12-02T08:00:00Z'),
      active('2026-10-02T08:00:00Z'),
      active('2019-10-02T08:00:00Z'),
    ];

    expect(announced(rows, now)).toEqual([
      'nav.periodLastHour',
      undefined,
      'common.today',
      'common.yesterday',
      undefined,
      'nav.periodThisMonth',
      'nav.periodEarlier',
      undefined,
    ]);
  });

  test('a room without a dated event stays with the rooms around it, and the first row carries the first period', () => {
    const rows = [
      null,
      active('2026-12-16T15:10:00Z'),
      undefined,
      { timestamp: null },
      active('2026-12-16T09:00:00Z'),
      null,
    ];

    expect(announced(rows, now)).toEqual([
      'nav.periodLastHour',
      undefined,
      undefined,
      undefined,
      'common.today',
      undefined,
    ]);
  });

  test('a room whose message is being sent is in the last hour at once', () => {
    const rows = [active('2026-12-16T15:29:58Z', true), active('2026-12-16T09:00:00Z')];

    expect(announced(rows, now)).toEqual(['nav.periodLastHour', 'common.today']);
  });

  test('a room kept first by a message that could not be sent stays under the period of that message', () => {
    const rows = [
      active('2026-12-15T10:00:00Z', true),
      active('2026-12-16T15:10:00Z'),
      active('2026-12-16T09:00:00Z'),
      active('2026-12-15T08:00:00Z'),
    ];

    expect(announced(rows, now)).toEqual([
      'common.yesterday',
      'nav.periodLastHour',
      'common.today',
      'common.yesterday',
    ]);
  });

  test('rooms out of the order of their times each stay under a period that is theirs', () => {
    const rows = [
      active('2026-12-16T15:10:00Z'),
      active('2026-12-15T10:00:00Z'),
      active('2026-12-16T09:00:00Z'),
      active('2026-12-14T09:00:00Z'),
    ];

    expect(announced(rows, now)).toEqual([
      'nav.periodLastHour',
      'common.yesterday',
      'common.today',
      'nav.periodThisWeek',
    ]);
  });

  test('a list without any dated event announces nothing', () => {
    expect(announced([null, undefined, { timestamp: null }], now)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(announced([], now)).toEqual([]);
  });
});
