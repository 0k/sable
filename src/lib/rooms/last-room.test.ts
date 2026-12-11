import { afterEach, expect, test } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';

import { preferences } from '#lib/settings/preferences.svelte.js';
import { roomView } from '#lib/test-support/room-views.js';

import { HOME_SECTION, restoredRoomPath } from './last-room';

afterEach(() => {
  preferences.showHome = false;
  preferences.showUnspaced = true;
  preferences.showDirect = true;
});

function room(roomId: string, overrides: Partial<RoomListItemView> = {}): RoomListItemView {
  return roomView({
    room_id: roomId,
    name: roomId,
    join_rule: 'public',
    supports_knock: true,
    supports_restricted: true,
    supports_knock_restricted: true,
    ...overrides,
  });
}

const space = room('!space:example.org', {
  room_kind: 'space',
  space_children: [
    {
      room_id: '!room:example.org',
      via: [],
      order: null,
      suggested: false,
      origin_server_ts: 0,
      private: false,
    },
  ],
});
const other = room('!other:example.org', { room_kind: 'space' });
const rooms = [space, other, room('!room:example.org')];
const spaceRooms = (spaceId: string) => (spaceId === other.room_id ? [] : ['!room:example.org']);

test('keeps the canonical space when no section was stored', () => {
  expect(restoredRoomPath(rooms, '!room:example.org', null, true, spaceRooms)).toBe(
    '/space/!space%3Aexample.org/!room%3Aexample.org'
  );
});

test('restores the Home tab a room was opened from', () => {
  expect(restoredRoomPath(rooms, '!room:example.org', HOME_SECTION, true, spaceRooms)).toBe(
    '/home/!room%3Aexample.org'
  );
});

test('keeps a direct message in the Home tab it was opened from', () => {
  const dm = room('!dm:example.org', { is_direct: true });
  expect(restoredRoomPath([...rooms, dm], dm.room_id, HOME_SECTION, true, spaceRooms)).toBe(
    '/home/!dm%3Aexample.org'
  );
  expect(restoredRoomPath([...rooms, dm], dm.room_id, HOME_SECTION, false, spaceRooms)).toBe(
    '/direct/!dm%3Aexample.org'
  );
  expect(restoredRoomPath([...rooms, dm], dm.room_id, null, true, spaceRooms)).toBe(
    '/direct/!dm%3Aexample.org'
  );
});

test('keeps a direct message in the space it was filed under', () => {
  const dm = room('!dm:example.org', { is_direct: true });
  const dmSpaceRooms = (spaceId: string) => (spaceId === space.room_id ? [dm.room_id] : []);
  expect(restoredRoomPath([...rooms, dm], dm.room_id, space.room_id, true, dmSpaceRooms)).toBe(
    '/space/!space%3Aexample.org/!dm%3Aexample.org'
  );
  expect(restoredRoomPath([...rooms, dm], dm.room_id, other.room_id, true, dmSpaceRooms)).toBe(
    '/direct/!dm%3Aexample.org'
  );
});

test('falls back when Home is disabled', () => {
  expect(restoredRoomPath(rooms, '!room:example.org', HOME_SECTION, false, spaceRooms)).toBe(
    '/space/!space%3Aexample.org/!room%3Aexample.org'
  );
});

test('restores the space a room was opened from', () => {
  const second = room('!second:example.org', {
    room_kind: 'space',
    space_children: [
      {
        room_id: '!room:example.org',
        via: [],
        order: null,
        suggested: false,
        origin_server_ts: 0,
        private: false,
      },
    ],
  });
  expect(
    restoredRoomPath([second, ...rooms], '!room:example.org', second.room_id, true, spaceRooms)
  ).toBe('/space/!second%3Aexample.org/!room%3Aexample.org');
});

test('falls back when the stored space no longer contains the room', () => {
  expect(restoredRoomPath(rooms, '!room:example.org', other.room_id, true, spaceRooms)).toBe(
    '/space/!space%3Aexample.org/!room%3Aexample.org'
  );
});

test('restores in Home a room whose own rail entry is hidden', () => {
  const dm = room('!dm:example.org', { is_direct: true });
  const plain = room('!plain:example.org');
  const listed = [...rooms, dm, plain];
  preferences.showHome = true;
  preferences.showUnspaced = false;
  preferences.showDirect = false;

  expect(restoredRoomPath(listed, dm.room_id, null, true, spaceRooms)).toBe(
    '/home/!dm%3Aexample.org'
  );
  expect(restoredRoomPath(listed, plain.room_id, null, true, spaceRooms)).toBe(
    '/home/!plain%3Aexample.org'
  );
  expect(restoredRoomPath(listed, '!room:example.org', null, true, spaceRooms)).toBe(
    '/space/!space%3Aexample.org/!room%3Aexample.org'
  );
});
