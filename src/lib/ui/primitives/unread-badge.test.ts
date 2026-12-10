import { expect, test } from 'vitest';

import { formatUnreadCount, hideQuietDot, resolveUnreadBadge } from './unread-badge.js';

const off = { showUnreadCounts: false, badgeCountDMsOnly: false, showPingCounts: false };

test('room badges count every unread message and use the strongest mention tone', () => {
  const settings = { showUnreadCounts: true, badgeCountDMsOnly: true, showPingCounts: true };
  const unread = { unread: 6, notifying: 2 };
  for (const [highlight, room_mentions, tone] of [
    [0, 0, 'neutral'],
    [1, 1, 'room'],
    [2, 1, 'personal'],
  ] as const) {
    const counts = { ...unread, highlight, room_mentions };
    expect(resolveUnreadBadge(counts, settings)).toMatchObject({ mode: 'count', count: 6, tone });
  }
});

test('nothing to badge yields nothing', () => {
  expect(resolveUnreadBadge(undefined, off)).toBeNull();
  expect(resolveUnreadBadge({ unread: 0, highlight: 0 }, off)).toBeNull();
});

test('a hand-marked room dots with no count', () => {
  expect(resolveUnreadBadge({ unread: 0, highlight: 0, marked: true }, off)).toEqual({
    mode: 'dot',
    count: 0,
    highlight: false,
    tone: 'neutral',
  });
  expect(
    resolveUnreadBadge(
      { unread: 0, highlight: 0, marked: true },
      {
        ...off,
        showUnreadCounts: true,
      }
    )?.mode
  ).toBe('dot');
});

test('room counts number a room whatever its messages notified', () => {
  const counts = { unread: 4, highlight: 0, notifying: 0 };

  expect(resolveUnreadBadge(counts, { ...off, showUnreadCounts: true })).toEqual({
    mode: 'count',
    count: 4,
    highlight: false,
    tone: 'neutral',
  });
  expect(resolveUnreadBadge(counts, { ...off, badgeCountDMsOnly: true }, true)).toEqual({
    mode: 'count',
    count: 4,
    highlight: false,
    tone: 'neutral',
  });
});

test('a direct chat mention follows the mention count setting', () => {
  const counts = { unread: 4, highlight: 1 };

  expect(resolveUnreadBadge(counts, { ...off, badgeCountDMsOnly: true }, true)?.mode).toBe('count');
  expect(resolveUnreadBadge(counts, { ...off, showPingCounts: true }, true)?.mode).toBe('count');
});

test('a mention counts mentions, not messages', () => {
  const counts = { unread: 9, highlight: 2 };

  expect(resolveUnreadBadge(counts, { ...off, showPingCounts: true })).toEqual({
    mode: 'count',
    count: 2,
    highlight: true,
    tone: 'personal',
  });
  expect(resolveUnreadBadge(counts, off)).toEqual({
    mode: 'dot',
    count: 2,
    highlight: true,
    tone: 'personal',
  });
});

test('counts stop spelling themselves out past a thousand', () => {
  expect(formatUnreadCount(1)).toBe('1');
  expect(formatUnreadCount(999)).toBe('999');
  expect(formatUnreadCount(1000)).toBe('1k');
  expect(formatUnreadCount(1001)).toBe('1k+');
  expect(formatUnreadCount(1001, true)).toBe(':3');
  expect(formatUnreadCount(1000, true)).toBe('1k');
});

test('a room whose ordinary messages notify is always counted in a neutral tone', () => {
  const counts = { unread: 6, highlight: 0, notifying: 6 };

  expect(resolveUnreadBadge(counts, off)).toEqual({
    mode: 'count',
    count: 6,
    highlight: false,
    tone: 'neutral',
  });
  expect(resolveUnreadBadge(counts, off, true)).toEqual({
    mode: 'count',
    count: 6,
    highlight: false,
    tone: 'neutral',
  });
});

test('a direct chat that did not notify is numbered by the direct-message setting alone', () => {
  const counts = { unread: 3, highlight: 0, notifying: 0 };

  expect(resolveUnreadBadge(counts, { ...off, showUnreadCounts: true }, true)?.mode).toBe('dot');
  expect(resolveUnreadBadge(counts, { ...off, badgeCountDMsOnly: true }, true)?.mode).toBe('count');
});

test('counting all unread takes priority over showing mentions as a dot', () => {
  const counts = { unread: 5, highlight: 1, notifying: 5 };

  expect(resolveUnreadBadge(counts, { ...off, showUnreadCounts: true })?.mode).toBe('count');
});

test('a notifying room still counts a mention as the mention', () => {
  const counts = { unread: 9, highlight: 2, notifying: 9 };

  expect(resolveUnreadBadge(counts, { ...off, showPingCounts: true })).toEqual({
    mode: 'count',
    count: 2,
    highlight: true,
    tone: 'personal',
  });
});

test('a room that notified nothing keeps its quiet dot', () => {
  expect(resolveUnreadBadge({ unread: 6, highlight: 0, notifying: 0 }, off)).toEqual({
    mode: 'dot',
    count: 6,
    highlight: false,
    tone: 'neutral',
  });
});

test('notifying does not resurrect a room with nothing unread', () => {
  expect(resolveUnreadBadge({ unread: 0, highlight: 0, notifying: 0 }, off)).toBeNull();
});

test('an aggregate counts what notified, not every unread message under it', () => {
  const counts = { unread: 32, highlight: 0, notifying: 2 };

  expect(resolveUnreadBadge(counts, off)).toEqual({
    mode: 'count',
    count: 2,
    highlight: false,
    tone: 'neutral',
  });
});

test('hiding unread dots keeps mentions, counts and hand-marked rooms', () => {
  const quiet = resolveUnreadBadge({ unread: 4, highlight: 0, notifying: 0 }, off);
  const mention = resolveUnreadBadge({ unread: 4, highlight: 1 }, off);
  const counted = resolveUnreadBadge({ unread: 4, highlight: 0, notifying: 2 }, off);
  const marked = resolveUnreadBadge({ unread: 0, highlight: 0, marked: true }, off);

  expect(hideQuietDot(quiet, true)).toEqual(quiet);
  expect(hideQuietDot(quiet, false)).toBeNull();
  expect(hideQuietDot(mention, false)).toEqual(mention);
  expect(hideQuietDot(counted, false)).toEqual(counted);
  expect(hideQuietDot(marked, false)).toEqual(marked);
});
