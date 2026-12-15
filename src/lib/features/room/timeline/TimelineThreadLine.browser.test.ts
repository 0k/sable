import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import type { CoreClient } from '#lib/core/client.svelte.js';
import { timelineItem as item } from '#lib/features/room/timeline/test-items.js';
import { RoomTimeline } from '#lib/rooms/timeline.svelte.js';
import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('#lib/platform/overlay-back.svelte.js', () => ({
  holdOverlayBack: () => {},
  afterOverlayPops: () => Promise.resolve(),
}));
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [], roomSpaces: () => null }),
}));
vi.mock('#lib/personas/personas.svelte.js', () => ({
  usePersonaStore: () => ({
    personas: [],
    load: () => Promise.resolve(),
    associationFor: () => undefined,
    selectionFor: () => null,
  }),
}));
vi.mock('../messages/event-items.svelte.js', () => ({
  useEventItems: () => ({ get: () => undefined }),
}));

import TimelineListHarness from './TimelineListHarness.test.svelte';

const START = 'Lunch on Friday?';
const REPLY = 'Yes, at noon';
const savedLayout = preferences.layout;

afterEach(async () => {
  setPreference('layout', savedLayout);
  document.documentElement.style.removeProperty('--font-scale');
  document.documentElement.style.removeProperty('--text-scale');
  await page.viewport(414, 800);
});

function box(element: Element, selector: string): DOMRect {
  const found = element.querySelector(selector);
  if (found === null) throw new Error(`no ${selector}`);
  return found.getBoundingClientRect();
}

function textStart(element: Element, text: string): number {
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
    if (!node.textContent?.includes(text)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect().left;
  }
  throw new Error(`no text "${text}"`);
}

/**
 * The main timeline of a room showing a message that starts a thread, another
 * message, then a reply to the first: the line that quotes the start of the
 * thread, and the reply's own line under it.
 */
async function threadInTimeline() {
  const timeline = new RoomTimeline({} as CoreClient);
  timeline.hasSnapshot = true;
  timeline.items = [
    item('start', START),
    item('between', 'Anyone for coffee?'),
    { ...item('reply', REPLY), thread_root: '$start' },
  ];
  await render(TimelineListHarness, {
    list: {
      timeline,
      callbacks: { onOpenThread: () => {} },
      onRequestHistory: () => Promise.resolve(false),
      onRequestFuture: () => Promise.resolve(true),
      onRead: () => Promise.resolve(),
    },
  });
  const quote = page.getByRole('button', { name: START });
  const reply = page.getByRole('button', { name: REPLY });
  await expect.element(reply).toBeVisible();
  const message = document.querySelector('[data-event-id="$start"]');
  if (message === null) throw new Error('no message');
  return {
    feed: page.getByRole('feed').element().getBoundingClientRect(),
    message: {
      avatar: box(message, '.message-avatar'),
      // The text of a message, or the bubble around it in the bubble layout.
      body: box(message, '.formatted-body'),
      content: box(message, '.message-content'),
    },
    quote: {
      line: quote.element().getBoundingClientRect(),
      icon: box(quote.element(), 'svg'),
      text: textStart(quote.element(), START),
    },
    reply: {
      line: reply.element().getBoundingClientRect(),
      avatar: box(reply.element(), '.avatar-root'),
      text: textStart(reply.element(), REPLY),
    },
  };
}

const SCREENS = [
  { screen: 'a desktop', width: 1400, scale: 1 },
  { screen: 'a phone', width: 390, scale: 1 },
  { screen: 'a phone with the page and the text enlarged', width: 390, scale: 1.25 },
];

for (const layout of ['modern', 'bubble'] as const) {
  for (const { screen, width, scale } of SCREENS) {
    test(`in the ${layout} layout on ${screen}, the lines of a thread follow the avatar and text columns of messages`, async () => {
      await page.viewport(width, 900);
      setPreference('layout', layout);
      document.documentElement.style.setProperty('--font-scale', String(scale));
      document.documentElement.style.setProperty('--text-scale', String(scale));

      const { message, quote, reply } = await threadInTimeline();

      expect
        .soft(reply.avatar.right, 'end of the reply avatar')
        .toBeCloseTo(message.avatar.right, 0);
      expect.soft(reply.text, 'start of the reply text').toBeCloseTo(message.body.left, 0);
      expect.soft(quote.icon.right, 'end of the thread icon').toBeCloseTo(message.avatar.right, 0);
      expect.soft(quote.text, 'start of the quoted text').toBeCloseTo(message.body.left, 0);
    });
  }
}

test('the highlight of a thread line spans the row, from the avatars to the end of messages', async () => {
  await page.viewport(1400, 900);
  setPreference('layout', 'modern');

  const { message, quote, reply } = await threadInTimeline();

  for (const line of [quote.line, reply.line]) {
    expect(line.left).toBeCloseTo(message.avatar.left, 0);
    expect(line.right).toBeCloseTo(message.content.right, 0);
  }
});

// Compact messages have no avatar column to follow.
test.each([
  { screen: 'a desktop', width: 1400, lead: [80, 96], text: 104 },
  { screen: 'a phone', width: 390, lead: [72, 88], text: 96 },
])(
  'in the compact layout on $screen, the lines of a thread keep their indent',
  async ({ width, lead, text }) => {
    await page.viewport(width, 900);
    setPreference('layout', 'compact');

    const { feed, quote, reply } = await threadInTimeline();

    expect([reply.avatar.left - feed.left, reply.avatar.right - feed.left]).toEqual(lead);
    expect(reply.text - feed.left).toBe(text);
    expect([quote.icon.left - feed.left, quote.icon.right - feed.left]).toEqual(lead);
    expect(quote.text - feed.left).toBe(text);
  }
);
