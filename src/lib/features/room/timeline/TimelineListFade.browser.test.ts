import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import type { CoreClient } from '#lib/core/client.svelte.js';
import { timelineItem as item } from '#lib/features/room/timeline/test-items.js';
import { RoomTimeline } from '#lib/rooms/timeline.svelte.js';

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

test('a conversation opened at its latest message fades its top edge', async () => {
  const roomTimeline = new RoomTimeline({} as CoreClient);
  roomTimeline.hasSnapshot = true;
  roomTimeline.items = Array.from({ length: 30 }, (_, index) => item(`recent-${index}`));
  const screen = await render(TimelineListHarness, {
    list: {
      timeline: roomTimeline,
      onRequestHistory: () => Promise.resolve(false),
      onRequestFuture: () => Promise.resolve(true),
      onRead: () => Promise.resolve(),
    },
  });

  // Like the room page, the conversation gets a bounded height to scroll in.
  Object.assign(screen.container.style, {
    display: 'flex',
    flexDirection: 'column',
    height: '400px',
  });
  await expect.element(page.getByRole('feed')).toBeVisible();
  const viewport = document.querySelector('.timeline-viewport .viewport');
  await expect.poll(() => viewport?.getAttribute('data-scroll-more')).toBe('top');
});
