// @vitest-environment happy-dom
import { expect, test } from 'vitest';

import type { TimelineItemView } from '#src/generated/protocol';

import { withRowFields } from './row-fixtures.js';
import { timelineItem } from './test-items.js';
import { TimelineRows } from './timeline-rows.svelte.js';

function fixture() {
  const state = $state({ items: [timelineItem('a'), timelineItem('b'), timelineItem('c')] });
  const timeline = {
    get items() {
      return state.items;
    },
    aggregations: [],
    backwardPagination: 'end' as const,
    forwardPagination: 'end' as const,
    mode: { kind: 'live' as const },
  };
  const rows = new TimelineRows({
    timeline: () => timeline,
    readOnly: () => false,
    threadRootId: () => null,
    readMarkerBefore: () => null,
    followingRead: () => false,
  });
  return { state, rows };
}

test('unchanged items keep their entry objects across recomputation', () => {
  const { state, rows } = fixture();
  const before = rows.entries;
  state.items = [...state.items];
  const after = rows.entries;
  expect(after).not.toBe(before);
  expect(after.every((entry, index) => entry === before[index])).toBe(true);
});

test('changing one item produces exactly one new entry', () => {
  const { state, rows } = fixture();
  const before = rows.entries;
  state.items = [state.items[0], timelineItem('b', 'edited'), state.items[2]];
  const after = rows.entries;
  const created = after.filter((entry) => !before.includes(entry));
  expect(after).toHaveLength(before.length);
  expect(created).toHaveLength(1);
  expect(created[0].value.item.id).toBe('b');
});

test('a local echo that fails to send gets a new entry', () => {
  const { state, rows } = fixture();
  const echo = { ...timelineItem('echo'), event_id: null, transaction_id: 'txn' };
  state.items = [...state.items, { ...echo, send_state: { status: 'sending', progress: null } }];
  const before = rows.entries;
  state.items = [
    ...state.items.slice(0, -1),
    {
      ...echo,
      send_state: { status: 'failed', error: 'Refused', recoverable: false, blocked: null },
    },
  ];
  expect(rows.entries.at(-1)).not.toBe(before.at(-1));
  expect(rows.entries.at(-1)?.value.item.send_state?.status).toBe('failed');
});

const TWO_DAYS = 172_800_000;

function reply(id: string, root: string, timestamp = 0): TimelineItemView {
  return { ...timelineItem(id, id, { timestamp }), thread_root: root };
}

function readMarker(): TimelineItemView {
  return withRowFields({
    ...timelineItem('marker'),
    event_id: null,
    content: { kind: 'read_marker' },
  });
}

function nameChange(id: string): TimelineItemView {
  return withRowFields({
    ...timelineItem(id),
    content: {
      kind: 'profile_change',
      user_id: '@alice:example.org',
      display_name: { old: 'Alice', new: id },
      avatar: null,
    },
  });
}

function sentBeforeJoining(id: string): TimelineItemView {
  return withRowFields({
    ...timelineItem(id),
    content: { kind: 'unable_to_decrypt', reason: 'sent_before_we_joined', session_id: null },
  });
}

/** The replies of threads whose line comes with a line quoting the first message of their thread. */
function quoted(items: TimelineItemView[]): string[] {
  const { state, rows } = fixture();
  state.items = items;
  return rows.entries.filter(({ value }) => value.threadRunStart).map(({ value }) => value.item.id);
}

test('replies right under the first message of their thread come without a line quoting it', () => {
  expect(quoted([timelineItem('root'), reply('a', '$root'), reply('b', '$root')])).toEqual([]);
});

test('an event the timeline hides does not part a first message from its replies', () => {
  expect(quoted([timelineItem('root'), nameChange('renamed'), reply('a', '$root')])).toEqual([]);
});

test('replies further down come with a line quoting the first message of their thread', () => {
  expect(
    quoted([
      timelineItem('root'),
      reply('a', '$root'),
      reply('elsewhere', '$other'),
      reply('b', '$root'),
      timelineItem('message'),
      reply('c', '$root'),
      reply('d', '$root'),
    ])
  ).toEqual(['elsewhere', 'b', 'c']);
});

test('a new day brings the quoting line back, under the first message as between two replies', () => {
  expect(quoted([timelineItem('root'), reply('a', '$root', TWO_DAYS)])).toEqual(['a']);
  expect(
    quoted([timelineItem('root'), reply('a', '$root'), reply('b', '$root', TWO_DAYS)])
  ).toEqual(['b']);
});

test('replies under the "new messages" line keep the quoting line, their first message may be out of view', () => {
  expect(quoted([timelineItem('root'), readMarker(), reply('a', '$root')])).toEqual(['a']);
});

test('a first message folded with others into one row does not stand for the quoting line', () => {
  expect(
    quoted([sentBeforeJoining('earlier'), sentBeforeJoining('root'), reply('a', '$root')])
  ).toEqual(['a']);
});
