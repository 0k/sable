import { expect, test } from 'vitest';

import type { RoomListItemView } from '#src/generated/protocol';

import { roomView, spaceChild } from '#lib/test-support/room-views.js';

import { namesakeSpaces } from './namesakes';

function room(
  roomId: string,
  name: string,
  overrides: Partial<RoomListItemView> = {}
): RoomListItemView {
  return roomView({ room_id: roomId, name, ...overrides });
}

function space(
  roomId: string,
  name: string,
  children: readonly string[],
  overrides: Partial<RoomListItemView> = {}
): RoomListItemView {
  return room(roomId, name, {
    room_kind: 'space',
    space_children: children.map((child) => spaceChild({ room_id: child, via: ['example.org'] })),
    ...overrides,
  });
}

const atWork = room('!ai-work', 'AI');
const atPlay = room('!ai-play', 'AI');

test('rooms of one list that share a name each get the name of their space, the others nothing', () => {
  const general = room('!general', 'General');
  const rooms = [
    space('!work', 'Work', ['!ai-work', '!general']),
    space('!play', 'Play', ['!ai-play']),
    atWork,
    atPlay,
    general,
  ];

  expect(namesakeSpaces([atWork, atPlay, general], rooms)).toEqual(
    new Map([
      ['!ai-work', 'Work'],
      ['!ai-play', 'Play'],
    ])
  );
});

test('a namesake the list does not show does not count', () => {
  const rooms = [
    space('!work', 'Work', ['!ai-work']),
    space('!play', 'Play', ['!ai-play']),
    atWork,
    atPlay,
  ];

  expect(namesakeSpaces([atWork], rooms)).toEqual(new Map());
});

test('a room the list shows twice is not its own namesake', () => {
  const rooms = [space('!work', 'Work', ['!ai-work']), atWork];

  expect(namesakeSpaces([atWork, atWork], rooms)).toEqual(new Map());
});

test.each([['ai'], ['AI '], ['A.I.']])('the name %j is not the name "AI"', (other) => {
  const lookalike = room('!ai-play', other);
  const rooms = [
    space('!work', 'Work', ['!ai-work']),
    space('!play', 'Play', ['!ai-play']),
    atWork,
    lookalike,
  ];

  expect(namesakeSpaces([atWork, lookalike], rooms)).toEqual(new Map());
});

test('the names compared are the ones the list shows', () => {
  const rooms = [space('!work', 'Work', ['!ai-work']), atWork];
  const shown = [
    { room_id: '!ai-work', display_name: 'Notes' },
    { room_id: '!gone', display_name: 'Notes' },
  ];

  expect(namesakeSpaces(shown, rooms)).toEqual(new Map([['!ai-work', 'Work']]));
});

test('a room in no space gets nothing, and still makes its namesake show its space', () => {
  const direct = room('!ai-direct', 'AI', { is_direct: true });
  const rooms = [space('!work', 'Work', ['!ai-work']), atWork, direct];

  expect(namesakeSpaces([atWork, direct], rooms)).toEqual(new Map([['!ai-work', 'Work']]));
});

test('a room in a subspace gets the subspace, not the space above it', () => {
  const rooms = [
    space('!work', 'Work', ['!research']),
    space('!research', 'Research', ['!ai-work']),
    space('!play', 'Play', ['!ai-play']),
    atWork,
    atPlay,
  ];

  expect(namesakeSpaces([atWork, atPlay], rooms).get('!ai-work')).toBe('Research');
});

test('a room in several spaces gets the first of them on the rail', () => {
  const rooms = [
    space('!work', 'Work', ['!ai-work']),
    space('!club', 'Club', ['!ai-work']),
    space('!play', 'Play', ['!ai-play']),
    atWork,
    atPlay,
  ];
  const spaceOf = (rail: string[]) => namesakeSpaces([atWork, atPlay], rooms, rail).get('!ai-work');

  expect(spaceOf(['!club', '!play', '!work'])).toBe('Club');
  expect(spaceOf(['!work', '!play', '!club'])).toBe('Work');
});

test('a subspace has the place on the rail of the space above it', () => {
  const rooms = [
    space('!club', 'Club', ['!ai-work']),
    space('!work', 'Work', ['!research']),
    space('!research', 'Research', ['!ai-work']),
    space('!play', 'Play', ['!ai-play']),
    atWork,
    atPlay,
  ];
  const spaceOf = (rail: string[]) => namesakeSpaces([atWork, atPlay], rooms, rail).get('!ai-work');

  expect(spaceOf(['!work', '!club'])).toBe('Research');
  expect(spaceOf(['!club', '!work'])).toBe('Club');
});

test('a space the rail does not place comes after those it places, in the order of the room list', () => {
  const work = space('!work', 'Work', ['!ai-work']);
  const club = space('!club', 'Club', ['!ai-work']);
  const play = space('!play', 'Play', ['!ai-play']);
  const spaceOf = (rooms: RoomListItemView[], rail: string[]) =>
    namesakeSpaces([atWork, atPlay], rooms, rail).get('!ai-work');

  expect(spaceOf([work, club, play, atWork, atPlay], ['!club'])).toBe('Club');
  expect(spaceOf([work, club, play, atWork, atPlay], [])).toBe('Work');
  expect(spaceOf([club, work, play, atWork, atPlay], [])).toBe('Club');
});

test.each([
  ['the account has left', space('!work', 'Work', ['!ai-work'], { state: 'left' })],
  ['was replaced', space('!work', 'Work', ['!ai-work'], { is_tombstoned: true })],
  [
    'no longer lists the room',
    room('!work', 'Work', {
      room_kind: 'space',
      space_children: [spaceChild({ room_id: '!ai-work', via: [] })],
    }),
  ],
])('a space that %s does not name the room', (_, work) => {
  const rooms = [work, space('!play', 'Play', ['!ai-play']), atWork, atPlay];

  expect(namesakeSpaces([atWork, atPlay], rooms)).toEqual(new Map([['!ai-play', 'Play']]));
});

test('spaces that list each other have no place on the rail unless one of them is on it', () => {
  const rooms = [
    space('!club', 'Club', ['!ai-work']),
    space('!work', 'Work', ['!research']),
    space('!research', 'Research', ['!work', '!ai-work']),
    space('!play', 'Play', ['!ai-play']),
    atWork,
    atPlay,
  ];
  const spaceOf = (rail: string[]) => namesakeSpaces([atWork, atPlay], rooms, rail).get('!ai-work');

  expect(spaceOf(['!play'])).toBe('Club');
  expect(spaceOf(['!play', '!work'])).toBe('Research');
});
