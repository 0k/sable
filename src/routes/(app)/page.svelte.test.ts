// @vitest-environment happy-dom

import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, expect, test, vi } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';

const listed = vi.hoisted((): RoomListItemView[] => []);
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));
vi.mock('#lib/core/context.js', () => ({
  useCoreClient: () => ({
    status: 'ready',
    session: { user_id: '@me:example.org', device_id: 'DEVICE', account_id: 'me' },
  }),
}));
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({
    rooms: listed,
    ready: true,
    settled: true,
    byId: (roomId: string | null) => listed.find((room) => room.room_id === roomId),
  }),
}));

import { goto, resetNavigation } from '#lib/test-support/app-navigation.js';
import { roomView } from '#lib/test-support/room-views.js';
import { rememberLastRoom } from '#lib/rooms/last-room.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import { trackNotificationOpening } from '#lib/features/notifications/notification-opening.svelte.js';
import Page from './+page.svelte';

afterEach(() => {
  setPreference('showHome', false);
  setPreference('showDirect', true);
  listed.length = 0;
  localStorage.clear();
  resetNavigation();
});

test('starts on rooms by default', async () => {
  render(Page);
  await tick();

  expect(goto).toHaveBeenCalledWith('/rooms', { replace: true });
});

test('starts on Home when it is enabled', async () => {
  setPreference('showHome', true);
  render(Page);
  await tick();

  expect(goto).toHaveBeenCalledWith('/home', { replace: true });
});

test.each([
  { showDirect: true, path: '/direct/!dm%3Aexample.org' },
  { showDirect: false, path: '/home/!dm%3Aexample.org' },
])(
  'returns to the last direct message at $path with its rail entry shown: $showDirect',
  async ({ showDirect, path }) => {
    listed.push(roomView({ room_id: '!dm:example.org', is_direct: true }));
    rememberLastRoom('me', '!dm:example.org', null);
    setPreference('showHome', true);
    setPreference('showDirect', showDirect);
    render(Page);
    await tick();

    expect(goto).toHaveBeenCalledWith(path, { replace: true, state: { restoredRoom: true } });
  }
);

test('waits for a notification being opened before restoring a room', async () => {
  const opened = Promise.withResolvers<undefined>();
  const opening = trackNotificationOpening(opened.promise);
  render(Page);
  await tick();

  expect(goto).not.toHaveBeenCalled();

  opened.resolve(undefined);
  await opening;
  await tick();

  expect(goto).toHaveBeenCalledWith('/rooms', { replace: true });
});
