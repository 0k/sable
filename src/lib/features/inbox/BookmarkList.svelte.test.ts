// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { expect, onTestFinished, test, vi } from 'vitest';

import type { BookmarkView, RoomListItemView, TimelineItemView } from '#src/generated/protocol';

const roomsFixture = vi.hoisted(() => ({ rooms: [] as RoomListItemView[] }));

vi.mock('#lib/core/context.js');
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoomList: () => ({
    get rooms() {
      return roomsFixture.rooms;
    },
    byId: (roomId: string) => roomsFixture.rooms.find((room) => room.room_id === roomId),
  }),
}));
vi.mock('#lib/personas/personas.svelte.js', () => ({
  usePersonaStore: () => ({ personas: [], load: () => Promise.resolve() }),
}));
vi.mock('#lib/rooms/presence.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePresenceStore: () => ({ get: () => null }),
}));

import { core } from '#lib/core/__mocks__/context.js';
import { roomView, spaceChild } from '#lib/test-support/room-views.js';
import { item } from '../room/timeline/timeline-item-fixtures';
import BookmarkListHarness from './BookmarkListHarness.test.svelte';

function bookmark(roomId: string, roomName: string): BookmarkView {
  return {
    bookmark_id: `saved in ${roomId}`,
    room_id: roomId,
    room_name: roomName,
    event_id: `$item-${roomId}`,
    sender: '@alice:example.org',
    body_preview: 'Fallback body',
    event_ts: 0,
    bookmarked_ts: 0,
  };
}

function space(roomId: string, name: string, children: string[]): RoomListItemView {
  return roomView({
    room_id: roomId,
    name,
    room_kind: 'space',
    space_children: children.map((child) => spaceChild({ room_id: child, via: ['example.org'] })),
  });
}

test('bookmarks in rooms that share a name show the space of each after it, the others the name alone', async () => {
  roomsFixture.rooms = [
    space('!work:example.org', 'Work', ['!ai-work:example.org', '!general:example.org']),
    space('!play:example.org', 'Play', ['!ai-play:example.org']),
    roomView({ room_id: '!ai-work:example.org', name: 'AI' }),
    roomView({ room_id: '!ai-play:example.org', name: 'AI' }),
    roomView({ room_id: '!general:example.org', name: 'General' }),
  ];
  onTestFinished(() => {
    roomsFixture.rooms = [];
  });
  core.rpc.account.bookmarks.mockResolvedValue([
    bookmark('!ai-work:example.org', 'AI'),
    bookmark('!ai-play:example.org', 'AI'),
    bookmark('!general:example.org', 'General'),
    bookmark('!left:example.org', 'AI'),
  ]);
  render(BookmarkListHarness);

  await screen.findByText('General');
  const names = Array.from(document.querySelectorAll('.feed .name')).map(
    (node) => node.textContent
  );
  expect(names).toEqual(['AI\u00a0Work', 'AI\u00a0Play', 'General', 'AI']);
});

test('a cold bookmark preview keeps its room sender and loads global colors without revisiting', async () => {
  const event = Promise.withResolvers<TimelineItemView[]>();
  let profile = $state.raw<Record<string, unknown> | null>(null);
  core.rpc.account.bookmarks.mockResolvedValue([
    {
      bookmark_id: 'saved',
      room_id: '!left:example.org',
      room_name: 'Former room',
      event_id: '$item',
      sender: '@alice:example.org',
      body_preview: 'Fallback body',
      event_ts: 0,
      bookmarked_ts: 0,
    } satisfies BookmarkView,
  ]);
  core.rpc.timeline.eventItems.mockReturnValue(event.promise);
  core.profile.mockImplementation(() => profile);
  core.rpc.rooms.cosmetics.mockResolvedValue({ users: [], space_id: null });
  render(BookmarkListHarness);

  await screen.findByText('Former room');
  await vi.waitFor(() => {
    expect(core.rpc.timeline.eventItems).toHaveBeenCalled();
  });
  event.resolve([{ ...item(false), sender_name: 'Room Alice' }]);
  await screen.findByText('waves');
  await screen.findByText('Room Alice', { ignore: '[hidden]' });
  profile = { display_name: 'Alice on the bridge', name_color_light: '#2244aa' };

  await vi.waitFor(() => {
    const name = document.querySelector<HTMLElement>('.message .sender-identity-name');
    expect(name?.style.getPropertyValue('--name-color-on-light')).toBe('#2244aa');
    expect(name?.textContent).toBe('Room Alice');
  });
});
