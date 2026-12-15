import type { RoomPermissionsView } from '#src/generated/protocol';
// @vitest-environment happy-dom

import { cleanup, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { tick } from 'svelte';
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';

import type {
  LatestEventView,
  NotificationSettingsView,
  RoomListItemView,
  RoomSectionView,
  RoomUnreadView,
} from '#src/generated/protocol';

import { setGroupsFavourites } from '#lib/rooms/favourite-grouping.svelte.js';
import { adoptQuietRooms, setUnreadDot } from '#lib/rooms/quiet-rooms.svelte.js';
import { roomNotifications, roomUnread } from '#lib/rooms/unread.js';
import {
  applyDeploymentDefaults,
  preferences,
  setPreference,
} from '#lib/settings/preferences.svelte.js';
import { bannerChanged } from '#lib/features/room/room-banner.svelte.js';
import { mediaViewerState } from '#lib/ui/media/media-viewer-state.svelte.js';

const roomsFixture = vi.hoisted(() => {
  const fixture = {
    rooms: [] as RoomListItemView[],
    typingUsers: new Map<string, readonly string[]>(),
    byId: (roomId: string | null) => fixture.rooms.find((room) => room.room_id === roomId),
    notificationOverride: () => null,
    unreadFor: (room: RoomListItemView) => roomUnread(room),
    sections: new Map<string, RoomSectionView>(),
    badges: new Map<string, RoomUnreadView>(),
    section: (key: string): RoomSectionView =>
      fixture.sections.get(key) ?? {
        key,
        favourites: [],
        rooms: fixture.rooms.map((room) => room.room_id),
        subspaces: [],
        calendars: [],
        invites: [],
        unread: {
          unread: 0,
          notifying: 0,
          highlight: 0,
          room_mentions: 0,
          marked: false,
        },
        unread_rooms: [],
        descendants: [],
      },
    badgeUnreadFor: (room: RoomListItemView): RoomUnreadView =>
      fixture.badges.get(room.room_id) ?? {
        unread: 0,
        notifying: 0,
        highlight: 0,
        room_mentions: 0,
        marked: false,
      },
    quietRoomIds: new Set<string>(),
    notificationsFor: (room: RoomListItemView) => roomNotifications(room),
  };
  return fixture;
});

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));

import { visit } from '#lib/test-support/app-state.js';
vi.mock('#lib/core/context.js');

import { core } from '#lib/core/__mocks__/context.js';
import { roomView, spaceChild } from '#lib/test-support/room-views.js';
const notificationSettings =
  vi.fn<(params: { room_id: string }) => Promise<NotificationSettingsView>>();
Object.assign(core.rpc.notifications, { settings: notificationSettings });
vi.mock('$app/paths', () => ({
  resolve: (path: string, params: Record<string, string> = {}) => {
    const resolved = (path.startsWith('/') ? path : `/${path}`).replace(
      /\[([^\]]+)\]/g,
      (_, key: string) => params[key] ?? key
    );
    return resolved.startsWith('/(app)') ? resolved.slice('/(app)'.length) : resolved;
  },
}));
vi.mock('#lib/i18n.js', () => import('#lib/test-support/i18n.js'));
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoomList: () => roomsFixture,
}));
const presenceFixture = vi.hoisted(() => ({
  entry: null as { statusMessage: string | null } | null,
}));

vi.mock('#lib/rooms/presence.svelte.js', () => ({
  usePresenceStore: () => ({ get: () => presenceFixture.entry, peek: () => presenceFixture.entry }),
}));

import {
  badgeView,
  sectionView,
  treeCategory,
  treeLink,
  treeRoom,
} from '#lib/test-support/room-sections.js';
import { restoredRoomPath } from '#lib/rooms/last-room.js';
import { SpaceSidebar } from '#lib/spaces/sidebar-layout.svelte.js';
import { sectionClosed, toggleSection } from './closed-sections.svelte.js';
import RoomNavHarness from './RoomNavHarness.test.svelte';
import { visibleRoomSection } from './visible-rooms.svelte.js';

const realObserver = globalThis.IntersectionObserver;

function makeRoom(overrides: Partial<RoomListItemView>): RoomListItemView {
  return roomView({
    supports_knock: true,
    supports_restricted: true,
    supports_knock_restricted: true,
    ...overrides,
  });
}

function listSections(...sections: RoomSectionView[]): void {
  roomsFixture.sections = new Map(sections.map((section) => [section.key, section]));
}

function listBadges(entries: Record<string, Partial<RoomUnreadView>>): void {
  roomsFixture.badges = new Map(
    Object.entries(entries).map(([id, counts]) => {
      const { counts: full } = badgeView(id, counts);
      return [id, full];
    })
  );
}

function roomNames(): string[] {
  return Array.from(document.querySelectorAll('.room-row .room-name')).map(
    (node) => node.textContent
  );
}

async function mountNav(props: Record<string, unknown> = {}) {
  const instance = render(RoomNavHarness, { props });
  await tick();
  return instance;
}

const user = userEvent.setup();
const row = (name: string) => screen.getByRole('treeitem', { name: new RegExp(`^${name}`) });

async function openMenu(name: string): Promise<void> {
  await user.pointer({ keys: '[MouseRight]', target: screen.getByText(name) });
}

beforeEach(() => {
  visit('/home', {});
  core.session = { user_id: '@me:example.org' };
  roomsFixture.rooms = [];
  roomsFixture.sections = new Map();
  roomsFixture.badges = new Map();
  presenceFixture.entry = null;
  core.profile.mockReset();
  core.profile.mockReturnValue(null);
  core.rpc.members.permissions.mockReset();
  core.rpc.members.permissions.mockResolvedValue({
    can_invite: false,
    can_manage_children: false,
  } as RoomPermissionsView);
  core.rpc.room_state.banner.mockReset();
  core.rpc.room_state.banner.mockResolvedValue(null);
  notificationSettings.mockReset();
  notificationSettings.mockResolvedValue({ room: null, default: 'mentions' });
});

afterEach(() => {
  vi.useRealTimers();
  mediaViewerState.close();
  setPreference('showBridgeBadges', true);
  setPreference('showHome', false);
  setPreference('roomSort', 'recent');
  setPreference('directSort', 'recent');
  setPreference('showRoomIcon', 'always');
  setPreference('voiceParticipantPlacement', 'both');
  setPreference('showDmTopics', true);
  setPreference('messagePreviews', 'off');
  globalThis.IntersectionObserver = realObserver;
});

test.each([
  ['room', false],
  ['space', true],
])('enables Invite in a %s context menu when the user can invite', async (_, isSpace) => {
  const leaf = {
    room_id: '!leaf:example.org',
    via: [],
    order: null,
    origin_server_ts: 1,
    suggested: false,
    private: false,
  };
  const target = makeRoom({
    room_id: '!plain:example.org',
    name: 'Plain',
    room_kind: isSpace ? 'space' : 'text',
    space_children: isSpace ? [leaf] : [],
  });
  roomsFixture.rooms = isSpace
    ? [
        makeRoom({
          room_id: '!root:example.org',
          name: 'Root',
          room_kind: 'space',
          space_children: [
            {
              room_id: target.room_id,
              via: [],
              order: null,
              origin_server_ts: 1,
              suggested: false,
              private: false,
            },
          ],
        }),
        target,
        makeRoom({ room_id: leaf.room_id, name: 'Leaf' }),
      ]
    : [target];
  if (isSpace) {
    visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
    listSections(
      sectionView('!root:example.org', {
        subspaces: [treeCategory(target.room_id, 0, [treeRoom(leaf.room_id, 1)])],
      })
    );
  }
  core.rpc.members.permissions.mockResolvedValue({
    can_invite: true,
    can_manage_children: false,
  } as RoomPermissionsView);
  await mountNav();

  await openMenu('Plain');

  await vi.waitFor(() => {
    expect(core.rpc.members.permissions).toHaveBeenCalledWith({ room_id: '!plain:example.org' });
  });
  const invite = await screen.findByRole('menuitem', { name: /room\.menuInvite/ });
  await vi.waitFor(() => {
    expect(invite).not.toHaveAttribute('data-disabled');
  });
});

test('a room that is not a direct chat can be made one from its menu', async () => {
  roomsFixture.rooms = [makeRoom({ room_id: '!plain:example.org', name: 'Plain' })];
  core.rpc.account.setDirect.mockReset().mockResolvedValue(null);
  await mountNav();

  await openMenu('Plain');
  expect(screen.queryByRole('menuitem', { name: /room\.menuConvertToRoom/ })).toBeNull();
  await user.click(await screen.findByRole('menuitem', { name: /room\.menuConvertToDirect/ }));

  expect(core.rpc.account.setDirect).toHaveBeenCalledExactlyOnceWith({
    room_id: '!plain:example.org',
    direct: true,
    user_id: null,
  });
});

test('the space header menu invites to the space when the user may', async () => {
  visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
  roomsFixture.rooms = [
    makeRoom({ room_id: '!root:example.org', name: 'Root', room_kind: 'space' }),
  ];
  listSections(sectionView('!root:example.org', {}));
  core.rpc.members.permissions.mockResolvedValue({ can_invite: true } as RoomPermissionsView);
  await mountNav();

  await user.click(screen.getByRole('button', { name: 'nav.spaceListOptions' }));
  const invite = await screen.findByRole('menuitem', { name: /room\.menuInvite/ });
  expect(core.rpc.members.permissions).toHaveBeenCalledWith({ room_id: '!root:example.org' });
  await vi.waitFor(() => {
    expect(invite).not.toHaveAttribute('data-disabled');
  });
  await user.click(invite);

  expect(await screen.findByRole('dialog', { name: 'room.inviteTitle' })).toBeInTheDocument();
});

test('a subspace context menu opens its lobby', async () => {
  visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!root:example.org',
      name: 'Root',
      room_kind: 'space',
      space_children: [
        {
          room_id: '!nested:example.org',
          via: [],
          order: null,
          origin_server_ts: 1,
          suggested: false,
          private: false,
        },
      ],
    }),
    makeRoom({
      room_id: '!nested:example.org',
      name: 'Nested',
      room_kind: 'space',
      space_children: [
        {
          room_id: '!leaf:example.org',
          via: [],
          order: null,
          origin_server_ts: 1,
          suggested: false,
          private: false,
        },
      ],
    }),
    makeRoom({ room_id: '!leaf:example.org', name: 'Leaf' }),
  ];
  listSections(
    sectionView('!root:example.org', {
      subspaces: [treeCategory('!nested:example.org', 0, [treeRoom('!leaf:example.org', 1)])],
    })
  );
  const onNavigate = vi.fn();
  await mountNav({ onNavigate });

  await openMenu('Nested');
  await user.click(await screen.findByRole('menuitem', { name: /nav\.lobby/ }));

  expect(onNavigate).toHaveBeenCalledWith('/space/!nested%3Aexample.org/lobby');
});

test.each([
  ['an unpinned subspace offers pinning', false, /nav\.pinToSidebar/],
  ['a pinned subspace offers unpinning', true, /nav\.unpinFromSidebar/],
])('%s from its context menu', async (_, pinned, item) => {
  visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!root:example.org',
      name: 'Root',
      room_kind: 'space',
      space_children: [
        {
          room_id: '!nested:example.org',
          via: [],
          order: null,
          origin_server_ts: 1,
          suggested: false,
          private: false,
        },
      ],
    }),
    makeRoom({ room_id: '!nested:example.org', name: 'Nested', room_kind: 'space' }),
  ];
  listSections(
    sectionView('!root:example.org', {
      subspaces: [treeCategory('!nested:example.org', 0, [])],
    })
  );
  const onTogglePin = vi.fn();
  await mountNav({
    pinnedSpaceIds: new Set(pinned ? ['!nested:example.org'] : []),
    onTogglePin,
  });

  await openMenu('Nested');
  await user.click(await screen.findByRole('menuitem', { name: item }));

  expect(onTogglePin).toHaveBeenCalledWith('!nested:example.org');
});

test('nests subspaces with thread lines and links past the depth limit to the lobby', async () => {
  visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
  const edge = (roomId: string) => ({
    room_id: roomId,
    via: [],
    order: null,
    origin_server_ts: 1,
    suggested: false,
    private: false,
  });
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!root:example.org',
      name: 'Root',
      room_kind: 'space',
      space_children: [edge('!one:example.org')],
    }),
    makeRoom({
      room_id: '!one:example.org',
      name: 'One',
      room_kind: 'space',
      space_children: [edge('!two:example.org')],
    }),
    makeRoom({
      room_id: '!two:example.org',
      name: 'Two',
      room_kind: 'space',
      space_children: [edge('!deep:example.org'), edge('!three:example.org')],
    }),
    makeRoom({
      room_id: '!three:example.org',
      name: 'Three',
      room_kind: 'space',
      space_children: [edge('!deepest:example.org')],
    }),
    makeRoom({ room_id: '!deep:example.org', name: 'Deep' }),
    makeRoom({ room_id: '!deepest:example.org', name: 'Deepest' }),
  ];

  listSections(
    sectionView('!root:example.org', {
      subspaces: [
        treeCategory('!one:example.org', 0, [
          treeCategory('!two:example.org', 0, [
            treeRoom('!deep:example.org', 1),
            treeLink('!three:example.org', 1),
          ]),
        ]),
      ],
    })
  );
  await mountNav();
  const deep = row('Deep');
  expect(deep.style.getPropertyValue('--room-depth')).toBe('1');
  expect(deep.parentElement?.querySelectorAll('.thread-line, .thread-elbow')).toHaveLength(2);

  const link = row('Three');
  expect(link).toHaveAttribute('href', '/space/!three%3Aexample.org/lobby');
  expect(link.parentElement?.querySelectorAll('.thread-line')).toHaveLength(0);
  expect(link.parentElement?.querySelectorAll('.thread-elbow')).toHaveLength(1);
  expect(roomNames()).not.toContain('Deepest');
});

test('each page renders its section in the order the core lists it', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!a:example.org', name: 'A' }),
    makeRoom({ room_id: '!b:example.org', name: 'B' }),
    makeRoom({ room_id: '!c:example.org', name: 'C', is_direct: true }),
    makeRoom({ room_id: '!d:example.org', name: 'D', is_direct: true }),
  ];
  listSections(
    sectionView('home', { rooms: ['!d:example.org', '!b:example.org', '!c:example.org'] }),
    sectionView('unspaced', { rooms: ['!b:example.org', '!a:example.org'] }),
    sectionView('direct', { rooms: ['!d:example.org', '!c:example.org'] })
  );

  const home = await mountNav();
  expect(roomNames()).toEqual(['D', 'B', 'C']);
  home.unmount();

  visit('/rooms');
  const unspaced = await mountNav();
  expect(roomNames()).toEqual(['B', 'A']);
  unspaced.unmount();

  visit('/direct');
  await mountNav();
  expect(roomNames()).toEqual(['D', 'C']);
});

test('favourites sit in their own section above the rest of the list', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!busy:example.org', name: 'Busy' }),
    makeRoom({
      room_id: '!starred:example.org',
      name: 'Starred',
      tags: ['favourite'],
    }),
    makeRoom({ room_id: '!quiet:example.org', name: 'Quiet' }),
  ];
  listSections(
    sectionView('home', {
      favourites: ['!starred:example.org'],
      rooms: ['!busy:example.org', '!quiet:example.org'],
    })
  );

  await mountNav();
  const favourites = Array.from(
    document.querySelectorAll('.room-list.favourites .room-row .room-name')
  ).map((node) => node.textContent);

  expect(favourites).toEqual(['Starred']);
  expect(roomNames()).toEqual(['Starred', 'Busy', 'Quiet']);
  expect(
    Array.from(document.querySelectorAll('.rooms-heading-label')).map((node) => node.textContent)
  ).toEqual(['nav.favourites', 'nav.rooms']);
});

test('a space lists the favourite the core lifted out of its subspace', async () => {
  visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
  roomsFixture.rooms = [
    makeRoom({ room_id: '!root:example.org', name: 'Root', room_kind: 'space' }),
    makeRoom({ room_id: '!top:example.org', name: 'Top' }),
    makeRoom({ room_id: '!deep:example.org', name: 'Deep', tags: ['favourite'] }),
  ];
  listSections(
    sectionView('!root:example.org', {
      favourites: ['!deep:example.org'],
      rooms: ['!top:example.org'],
    })
  );

  await mountNav();
  expect(roomNames()).toEqual(['Deep', 'Top']);
  expect(row('Deep')).toHaveAttribute('href', '/space/!root%3Aexample.org/!deep%3Aexample.org');
});

test('home links a room to its own section when enabled', async () => {
  setPreference('showHome', true);
  roomsFixture.rooms = [makeRoom({ room_id: '!plain:example.org', name: 'Plain' })];

  await mountNav();
  expect(row('Plain')).toHaveAttribute('href', '/home/!plain%3Aexample.org');
});

test('room switching keys land where the shown rows link, even off a room page', async () => {
  const child = makeRoom({ room_id: '!child:example.org', name: 'Child' });
  const dm = makeRoom({ room_id: '!dm:example.org', name: 'Chat', is_direct: true });
  const edge = (roomId: string) => ({
    room_id: roomId,
    via: [],
    order: null,
    origin_server_ts: 1,
    suggested: false,
    private: false,
  });
  const space = makeRoom({
    room_id: '!space:example.org',
    name: 'Space',
    room_kind: 'space',
    space_children: [edge(child.room_id), { ...edge(dm.room_id), private: true }],
  });
  roomsFixture.rooms = [space, child, dm];
  const rooms = [child.room_id, dm.room_id];
  listSections(sectionView('home', { rooms }), sectionView(space.room_id, { rooms }));
  const jumpPath = (roomId: string) =>
    restoredRoomPath(roomsFixture.rooms, roomId, visibleRoomSection(), true, () => rooms);

  setPreference('showHome', true);
  visit('/inbox');
  const home = await mountNav();
  expect(row('Child')).toHaveAttribute('href', '/home/!child%3Aexample.org');
  expect(row('Chat')).toHaveAttribute('href', '/home/!dm%3Aexample.org');
  expect(jumpPath(child.room_id)).toBe(row('Child').getAttribute('href'));
  expect(jumpPath(dm.room_id)).toBe(row('Chat').getAttribute('href'));
  home.unmount();

  visit('/space/!space%3Aexample.org', { spaceId: space.room_id });
  await mountNav();
  expect(row('Chat')).toHaveAttribute('href', '/space/!space%3Aexample.org/!dm%3Aexample.org');
  expect(jumpPath(child.room_id)).toBe(row('Child').getAttribute('href'));
  expect(jumpPath(dm.room_id)).toBe(row('Chat').getAttribute('href'));
});

test('explore links rooms to their sections when Home is disabled', async () => {
  visit('/explore');
  setPreference('showHome', false);
  roomsFixture.rooms = [
    makeRoom({ room_id: '!plain:example.org', name: 'Plain' }),
    makeRoom({ room_id: '!dm:example.org', name: 'Chat', is_direct: true }),
    makeRoom({ room_id: '!child:example.org', name: 'Child' }),
    makeRoom({
      room_id: '!space:example.org',
      name: 'Space',
      room_kind: 'space',
      space_children: [
        {
          room_id: '!child:example.org',
          via: [],
          order: null,
          origin_server_ts: 1,
          suggested: false,
          private: false,
        },
      ],
    }),
  ];
  listSections(
    sectionView('home', {
      rooms: ['!plain:example.org', '!dm:example.org', '!child:example.org'],
    })
  );

  await mountNav();

  expect(row('Plain')).toHaveAttribute('href', '/rooms/!plain%3Aexample.org');
  expect(row('Chat')).toHaveAttribute('href', '/direct/!dm%3Aexample.org');
  expect(row('Child')).toHaveAttribute('href', '/space/!space%3Aexample.org/!child%3Aexample.org');
});

test('a room listed by a space section links through that space', async () => {
  visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
  roomsFixture.rooms = [
    makeRoom({ room_id: '!root:example.org', name: 'Root', room_kind: 'space' }),
    makeRoom({ room_id: '!old:example.org', name: 'Old room', is_tombstoned: true }),
  ];
  listSections(sectionView('!root:example.org', { rooms: ['!old:example.org'] }));

  await mountNav();

  expect(roomNames()).toEqual(['Old room']);
  expect(row('Old room')).toHaveAttribute('href', '/space/!root%3Aexample.org/!old%3Aexample.org');
});

function makeSpace(roomId: string, name: string, children: string[]): RoomListItemView {
  return makeRoom({
    room_id: roomId,
    name,
    room_kind: 'space',
    space_children: children.map((child) => spaceChild({ room_id: child, via: ['example.org'] })),
  });
}

function shownSpaces(): string[] {
  return Array.from(document.querySelectorAll('.room-row .room-name .room-space')).map(
    (node) => node.textContent
  );
}

test('rooms of one list that share a name show their space after it, the others their name alone', async () => {
  roomsFixture.rooms = [
    makeSpace('!work:example.org', 'Work', ['!ai-work:example.org', '!general:example.org']),
    makeSpace('!play:example.org', 'Play', ['!ai-play:example.org']),
    makeRoom({ room_id: '!ai-work:example.org', name: 'AI' }),
    makeRoom({ room_id: '!ai-play:example.org', name: 'AI' }),
    makeRoom({ room_id: '!general:example.org', name: 'General' }),
  ];
  listSections(
    sectionView('home', {
      rooms: ['!ai-work:example.org', '!ai-play:example.org', '!general:example.org'],
    })
  );

  await mountNav();

  expect(roomNames()).toEqual(['AI\u00a0Work', 'AI\u00a0Play', 'General']);
  expect(shownSpaces()).toEqual(['Work', 'Play']);
});

test('the favourites, the rooms and the subspaces of a space are one list of names', async () => {
  visit('/space/!work%3Aexample.org', { spaceId: '!work:example.org' });
  roomsFixture.rooms = [
    makeSpace('!work:example.org', 'Work', [
      '!ai-work:example.org',
      '!research:example.org',
      '!lab:example.org',
    ]),
    makeSpace('!research:example.org', 'Research', ['!ai-research:example.org']),
    makeSpace('!lab:example.org', 'Lab', ['!ai-lab:example.org']),
    makeRoom({ room_id: '!ai-work:example.org', name: 'AI' }),
    makeRoom({ room_id: '!ai-research:example.org', name: 'AI', tags: ['favourite'] }),
    makeRoom({ room_id: '!ai-lab:example.org', name: 'AI' }),
  ];
  listSections(
    sectionView('!work:example.org', {
      favourites: ['!ai-research:example.org'],
      rooms: ['!ai-work:example.org'],
      subspaces: [treeCategory('!lab:example.org', 0, [treeRoom('!ai-lab:example.org', 1)])],
    })
  );

  await mountNav();

  expect(roomNames()).toEqual(['AI\u00a0Research', 'AI\u00a0Work', 'AI\u00a0Lab']);
});

test('a room in several spaces shows the first of them on the rail, and follows the rail', async () => {
  const onRail = (...spaceIds: string[]) =>
    spaceIds.map((room_id) => ({ kind: 'space' as const, room_id }));
  const rail = new SpaceSidebar();
  rail.items = onRail('!club:example.org', '!work:example.org');
  roomsFixture.rooms = [
    makeSpace('!work:example.org', 'Work', ['!ai-work:example.org']),
    makeSpace('!club:example.org', 'Club', ['!ai-work:example.org']),
    makeSpace('!play:example.org', 'Play', ['!ai-play:example.org']),
    makeRoom({ room_id: '!ai-work:example.org', name: 'AI' }),
    makeRoom({ room_id: '!ai-play:example.org', name: 'AI' }),
  ];
  listSections(sectionView('home', { rooms: ['!ai-work:example.org', '!ai-play:example.org'] }));

  await mountNav({ rail });
  expect(roomNames()).toEqual(['AI\u00a0Club', 'AI\u00a0Play']);

  rail.items = onRail('!work:example.org', '!club:example.org');
  await tick();
  expect(roomNames()).toEqual(['AI\u00a0Work', 'AI\u00a0Play']);
});

test('expanded room disclosures do not use the active-route surface', async () => {
  visit('/space/!root%3Aexample.org/!room%3Aexample.org', { spaceId: '!root:example.org' });
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!root:example.org',
      name: 'Root',
      room_kind: 'space',
      space_children: [
        {
          room_id: '!nested:example.org',
          via: [],
          order: null,
          origin_server_ts: 1,
          suggested: false,
          private: false,
        },
      ],
    }),
    makeRoom({
      room_id: '!nested:example.org',
      name: 'Nested',
      room_kind: 'space',
      space_children: [
        {
          room_id: '!room:example.org',
          via: [],
          order: null,
          origin_server_ts: 1,
          suggested: false,
          private: false,
        },
      ],
    }),
    makeRoom({ room_id: '!room:example.org', name: 'Current room' }),
  ];
  listSections(
    sectionView('!root:example.org', {
      subspaces: [treeCategory('!nested:example.org', 0, [treeRoom('!room:example.org', 1)])],
    })
  );

  await mountNav();
  const current = screen.getAllByRole('treeitem', { current: 'page' });
  const expandedDisclosures = screen.getAllByRole('treeitem', { expanded: true });

  expect(current).toHaveLength(1);
  expect(current[0]).toHaveClass('room-row', 'selection-current');
  expect(expandedDisclosures).toHaveLength(2);
  expect(
    Array.from(expandedDisclosures).every((node) => !node.classList.contains('selection-open'))
  ).toBe(true);
});

test('direct page offers starting a chat and searching instead of creating or browsing rooms', async () => {
  visit('/direct');

  await mountNav();
  expect(screen.getByRole('link', { name: 'nav.messageSearch' })).toHaveAttribute(
    'href',
    '/search'
  );
  await user.click(screen.getByRole('button', { name: 'nav.newMenu' }));
  expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent.trim())).toEqual([
    'nav.newChat',
  ]);
  expect(document.querySelector('.rooms-heading-label')?.textContent).toBe('nav.chats');
  expect(document.querySelector('.empty-rooms p')?.textContent).toBe('nav.chatsEmpty');
});

test('a row shows the badge the core gives it and none otherwise', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!silent:example.org', name: 'Silent', unread: 3 }),
    makeRoom({ room_id: '!quiet:example.org', name: 'Quiet', unread: 6 }),
    makeRoom({ room_id: '!pinged:example.org', name: 'Pinged', unread: 6, highlight: 2 }),
  ];
  listBadges({
    '!quiet:example.org': { unread: 6 },
    '!pinged:example.org': { unread: 2, highlight: 2 },
  });

  await mountNav();
  expect(row('Silent').querySelector('.unread-badge')).not.toBeInTheDocument();
  expect(row('Quiet').querySelector('.unread-badge-count')).toBeInTheDocument();
  expect(within(row('Pinged')).getByText('2')).toHaveClass('unread-badge-count');
});

test('a row marks an unread dot hidden by its own override only', async () => {
  onTestFinished(() => {
    adoptQuietRooms([]);
  });
  roomsFixture.rooms = [
    makeRoom({ room_id: '!hidden:example.org', name: 'Hidden' }),
    makeRoom({ room_id: '!shown:example.org', name: 'Shown' }),
    makeRoom({ room_id: '!plain:example.org', name: 'Plain' }),
  ];
  setUnreadDot('!hidden:example.org', 'hide');
  setUnreadDot('!shown:example.org', 'show');

  await mountNav();

  expect(within(row('Hidden')).getByRole('img', { name: 'room.unreadDotHidden' })).toBeVisible();
  expect(within(row('Shown')).queryByRole('img', { name: 'room.unreadDotHidden' })).toBeNull();
  expect(within(row('Plain')).queryByRole('img', { name: 'room.unreadDotHidden' })).toBeNull();
});

test('message search from a space is scoped to that space', async () => {
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!space:example.org',
      canonical_alias: '#design:example.org',
      name: 'Design',
      room_kind: 'space',
    }),
  ];
  visit('/space/!space:example.org', { spaceId: '!space:example.org' });

  await mountNav();
  const search = screen.getByRole('link', { name: 'nav.messageSearch' });
  expect(search.getAttribute('href')).toBe(
    `/search?q=${encodeURIComponent('space:#design:example.org ')}&space=!space%3Aexample.org`
  );
});

test('a space with rules offers them in its new menu', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!space:example.org', name: 'Design', room_kind: 'space' }),
  ];
  visit('/space/!space:example.org', { spaceId: '!space:example.org' });
  core.rpc.room_state.rules.mockResolvedValueOnce({
    source_room_id: '!space:example.org',
    html: '<p>Be kind</p>',
    version: 1,
    require_acceptance: false,
    accepted: false,
    updated_at: null,
  });

  const onNavigate = vi.fn();
  await mountNav({ onNavigate });
  await vi.waitFor(() => {
    expect(screen.getByRole('button', { name: 'nav.newMenu' })).toBeInTheDocument();
  });

  await user.click(screen.getByRole('button', { name: 'nav.newMenu' }));
  await user.click(await screen.findByRole('menuitem', { name: 'room.rulesTitle' }));
  expect(onNavigate).toHaveBeenLastCalledWith('/space/!space%3Aexample.org/rules');
});

test('a space opened before shows its rules at once', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!ruled:example.org', name: 'Ruled', room_kind: 'space' }),
  ];
  visit('/space/!ruled:example.org', { spaceId: '!ruled:example.org' });
  core.rpc.room_state.rules.mockResolvedValueOnce({
    source_room_id: '!ruled:example.org',
    html: '<p>Be kind</p>',
    version: 1,
    require_acceptance: false,
    accepted: false,
    updated_at: null,
  });
  await mountNav();
  await vi.waitFor(() => {
    expect(screen.getByRole('button', { name: 'nav.newMenu' })).toBeInTheDocument();
  });

  cleanup();
  core.rpc.room_state.rules.mockReturnValueOnce(new Promise(() => {}));
  await mountNav();
  await user.click(screen.getByRole('button', { name: 'nav.newMenu' }));
  expect(await screen.findByRole('menuitem', { name: 'room.rulesTitle' })).toBeInTheDocument();
});

test('a space you cannot add rooms to does not show a create action', async () => {
  core.rpc.room_state.rules.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
  roomsFixture.rooms = [
    makeRoom({ room_id: '!space:example.org', name: 'Design', room_kind: 'space' }),
  ];
  visit('/space/!space:example.org', { spaceId: '!space:example.org' });

  await mountNav();
  expect(screen.queryByRole('button', { name: 'nav.newMenu' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'nav.findOrJoin' })).not.toBeInTheDocument();

  roomsFixture.rooms = [
    makeRoom({
      room_id: '!space:example.org',
      name: 'Design',
      room_kind: 'space',
      can_manage_children: true,
    }),
  ];
  cleanup();
  await mountNav();
  expect(screen.getByRole('button', { name: 'nav.newMenu' })).toBeInTheDocument();
});

test('a space list header shows the space banner above it', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!space:example.org', name: 'Design', room_kind: 'space' }),
  ];
  visit('/space/!space:example.org', { spaceId: '!space:example.org' });
  core.rpc.room_state.banner.mockResolvedValue('mxc://example.org/banner');

  await mountNav();
  await tick();
  await tick();

  expect(core.rpc.room_state.banner).toHaveBeenCalledWith({ room_id: '!space:example.org' });
  expect(document.querySelector('.room-banner')).not.toBeNull();
  expect(document.querySelector('.room-nav-header')).toHaveClass('on-banner');
});

test('a space banner is 16:9 until its height is dragged', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!space:example.org', name: 'Design', room_kind: 'space' }),
  ];
  visit('/space/!space:example.org', { spaceId: '!space:example.org' });
  core.rpc.room_state.banner.mockResolvedValue('mxc://example.org/banner');

  await mountNav();
  await tick();
  await tick();

  const banner = document.querySelector<HTMLElement>('.room-banner');
  expect(banner).toHaveClass('wide');
  expect(banner?.style.height).toBe('');

  setPreference('roomBannerHeight', 240);
  await tick();
  expect(banner).not.toHaveClass('wide');
  expect(banner?.style.height).toBe('240px');
});

async function expectBanner(source: string, name: string): Promise<void> {
  await user.click(await screen.findByRole('button', { name: `common.viewBanner:${name}` }));
  expect(mediaViewerState.standaloneItem).toMatchObject({ source, filename: name });
  mediaViewerState.close();
}

test.each([
  ['prefers the room banner', 'room', 'space', 'room', 'General'],
  ['falls back to the space banner', null, 'space', 'space', 'Design'],
  ['shows a room banner when the space has none', 'room', null, 'room', 'General'],
  ['hides the banner when neither room nor space has one', null, null, null, null],
])('%s', async (_, roomBanner, spaceBanner, expected, name) => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!space:example.org', name: 'Design', room_kind: 'space' }),
    makeRoom({
      room_id: '!room:example.org',
      name: 'General',
      canonical_alias: '#general:example.org',
    }),
  ];
  visit('/space/!space:example.org/%23general:example.org', {
    spaceId: '!space:example.org',
    roomId: '#general:example.org',
  });
  core.rpc.room_state.banner.mockImplementation(({ room_id }) => {
    const banner = room_id === '!space:example.org' ? spaceBanner : roomBanner;
    return Promise.resolve(banner === null ? null : `mxc://example.org/${banner}`);
  });

  await mountNav();
  await tick();
  await tick();

  expect(core.rpc.room_state.banner).toHaveBeenCalledWith({ room_id: '!room:example.org' });
  if (expected !== null) {
    await expectBanner(`mxc://example.org/${expected}`, name);
  } else {
    expect(document.querySelector('.room-banner')).toBeNull();
    expect(document.querySelector('.room-nav-header')).not.toHaveClass('on-banner');
  }
});

test('room switches ignore late banner responses and reuse the space fallback', async () => {
  const first = Promise.withResolvers<string | null>();
  const revisit = Promise.withResolvers<string | null>();
  roomsFixture.rooms = [
    makeRoom({ room_id: '!space:example.org', name: 'Design', room_kind: 'space' }),
    makeRoom({ room_id: '!first:example.org', name: 'First' }),
    makeRoom({ room_id: '!second:example.org', name: 'Second' }),
  ];
  visit('/space/!space:example.org', { spaceId: '!space:example.org' });
  core.rpc.room_state.banner.mockImplementation(({ room_id }) => {
    if (room_id === '!space:example.org') return Promise.resolve('mxc://example.org/space');
    return room_id === '!first:example.org' ? first.promise : Promise.resolve(null);
  });

  const view = await mountNav({ roomId: '!first:example.org' });
  await expectBanner('mxc://example.org/space', 'Design');
  await view.rerender({ roomId: '!second:example.org' });
  first.resolve('mxc://example.org/stale');
  await tick();
  await tick();
  await expectBanner('mxc://example.org/space', 'Design');

  core.rpc.room_state.banner.mockImplementation(() => revisit.promise);
  await view.rerender({ roomId: '!first:example.org' });
  await expectBanner('mxc://example.org/space', 'Design');
  revisit.resolve('mxc://example.org/current');
  await expectBanner('mxc://example.org/current', 'First');
  expect(
    core.rpc.room_state.banner.mock.calls.filter(
      ([params]) => params.room_id === '!space:example.org'
    )
  ).toHaveLength(1);

  core.rpc.room_state.banner.mockResolvedValue(null);
  await view.rerender({ roomId: '!second:example.org' });
  await expectBanner('mxc://example.org/space', 'Design');

  await view.rerender({ roomId: undefined });
  await expectBanner('mxc://example.org/space', 'Design');
});

test('refreshes a changed room banner and restores the space banner when it is removed', async () => {
  let roomBanner: string | null = 'mxc://example.org/original';
  roomsFixture.rooms = [
    makeRoom({ room_id: '!space:example.org', name: 'Design', room_kind: 'space' }),
    makeRoom({ room_id: '!room:example.org', name: 'General' }),
  ];
  visit('/space/!space:example.org/!room:example.org', {
    spaceId: '!space:example.org',
    roomId: '!room:example.org',
  });
  core.rpc.room_state.banner.mockImplementation(({ room_id }) =>
    Promise.resolve(room_id === '!space:example.org' ? 'mxc://example.org/space' : roomBanner)
  );

  await mountNav();
  await expectBanner('mxc://example.org/original', 'General');

  roomBanner = 'mxc://example.org/replacement';
  bannerChanged();
  await tick();
  await tick();
  await expectBanner(roomBanner, 'General');

  roomBanner = null;
  bannerChanged();
  await expectBanner('mxc://example.org/space', 'Design');
});

test('a space list header wears the space avatar when collapsed', async () => {
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!space:example.org',
      name: 'Design',
      room_kind: 'space',
      join_rule: 'invite',
    }),
  ];
  visit('/space/!space:example.org', { spaceId: '!space:example.org' });

  await mountNav({ collapsed: true });
  const badge = document.querySelector('.room-nav-badge');
  expect(badge?.querySelector('.avatar-root')?.textContent.trim()).toBe('D');
});

test('a voice room shows a speaker icon and the live count', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!voice:example.org', name: 'Voice', room_kind: 'voice' }),
    makeRoom({
      room_id: '!busy:example.org',
      name: 'Busy voice',
      room_kind: 'voice',
      call_participants: ['@a:example.org', '@b:example.org'],
    }),
  ];

  await mountNav();
  const icons = Array.from(document.querySelectorAll('.room-list .room-avatar-icon'));
  expect(icons).toHaveLength(2);
  expect(icons.every((icon) => icon.classList.contains('voice'))).toBe(true);
  expect(icons.every((icon) => icon.querySelector('svg') !== null)).toBe(true);
  expect(
    Array.from(document.querySelectorAll('.voice-live .status-badge')).map(
      (node) => node.textContent
    )
  ).toEqual(['2']);
});

test('the collapsed icon mode uses generic glyphs until the sidebar is collapsed', async () => {
  setPreference('showRoomIcon', 'collapsed');
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!with-avatar:example.org',
      name: 'With avatar',
      avatar_url: 'mxc://avatar',
    }),
    makeRoom({ room_id: '!without-avatar:example.org', name: 'Without avatar' }),
  ];

  const expanded = await mountNav();
  expect(document.querySelectorAll('.room-row .room-icon')).toHaveLength(2);
  expect(document.querySelectorAll('.room-row .room-avatar-icon')).toHaveLength(0);
  expanded.unmount();

  await mountNav({ collapsed: true });
  expect(document.querySelectorAll('.room-row .room-avatar-icon')).toHaveLength(2);
  expect(document.querySelectorAll('.room-row .room-icon')).toHaveLength(0);
});

test('a collapsed row carries the unread badge of its room', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!unread:example.org', name: 'Unread', unread: 4 }),
    makeRoom({ room_id: '!read:example.org', name: 'Read' }),
  ];
  listBadges({ '!unread:example.org': { unread: 4 } });

  await mountNav({ collapsed: true });
  const rows = Array.from(document.querySelectorAll('.room-row'));
  expect(rows).toHaveLength(2);
  expect(rows.map((row) => row.querySelectorAll('.room-collapsed-badge').length)).toEqual([1, 0]);
});

test('a collapsed row is named after its room and says what is unread', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!unread:example.org', name: 'Garden', unread: 4 }),
    makeRoom({ room_id: '!read:example.org', name: 'Kitchen' }),
  ];
  listBadges({ '!unread:example.org': { unread: 4 } });

  await mountNav({ collapsed: true });
  expect(screen.getByRole('treeitem', { name: /Garden.*nav\.unreadMessages:4/ })).toBeVisible();
  expect(screen.getByRole('treeitem', { name: 'Kitchen' })).toBeVisible();
});

test('the sometimes icon mode keeps existing avatars in an expanded sidebar', async () => {
  setPreference('showRoomIcon', 'sometimes');
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!with-avatar:example.org',
      name: 'With avatar',
      avatar_url: 'mxc://avatar',
    }),
    makeRoom({ room_id: '!without-avatar:example.org', name: 'Without avatar' }),
  ];

  await mountNav();
  expect(document.querySelectorAll('.room-row .room-avatar-icon')).toHaveLength(1);
  expect(document.querySelectorAll('.room-row .room-icon')).toHaveLength(1);
});

test('direct messages and unspaced rooms without an avatar show their initial', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!dm:example.org', name: 'alice', is_direct: true }),
    makeRoom({ room_id: '!room:example.org', name: 'Garden' }),
  ];
  listSections(sectionView('unspaced', { rooms: ['!room:example.org'] }));

  const home = await mountNav({ collapsed: true });
  const homeIcons = Array.from(document.querySelectorAll('.room-row .room-avatar-icon'));
  expect(homeIcons.map((icon) => icon.textContent.trim())).toEqual(['A', '']);
  expect(homeIcons[1]?.querySelector('svg')).not.toBeNull();
  home.unmount();

  visit('/rooms');
  await mountNav({ collapsed: true });
  const icon = document.querySelector('.room-row .room-avatar-icon');
  expect(icon?.textContent.trim()).toBe('G');
  expect(icon?.querySelector('svg')).toBeNull();
});

test('a group chat without an avatar shows its people in place of one', async () => {
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!group:example.org',
      name: 'Trip',
      is_direct: true,
      group_members: [
        { user_id: '@alice:example.org', name: 'Alice', avatar_url: null },
        { user_id: '@bob:example.org', name: null, avatar_url: null },
      ],
    }),
  ];

  await mountNav();
  const people = Array.from(document.querySelectorAll('.room-row .group-avatar .avatar-root'));
  expect(people.map((person) => person.textContent.trim())).toEqual(['A', 'B']);
  expect(document.querySelector('.room-row .room-avatar-icon')).toBeNull();
});

test('an active call in a text room shows its participants and count in the room row', async () => {
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!plain:example.org',
      name: 'Plain',
      call_participants: ['@a:example.org'],
    }),
  ];

  await mountNav();
  expect(document.querySelector('.room-list .room-avatar-icon')?.classList.contains('voice')).toBe(
    false
  );
  expect(row('Plain').querySelectorAll('.voice-face')).toHaveLength(1);
  expect(document.querySelector('.voice-live .status-badge')?.textContent).toBe('1');
});

test('a live voice room shows each participant avatar once in the list beneath it', async () => {
  setPreference('voiceParticipantPlacement', 'below');
  observeImmediately();
  core.profile.mockImplementation((userId: string) => ({
    user_id: userId,
    display_name: userId === '@alice:example.org' ? 'Alice' : 'Bob',
    avatar_url: `blob:avatar-${userId}`,
  }));
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!voice:example.org',
      name: 'Voice',
      room_kind: 'voice',
      call_participants: ['@alice:example.org', '@bob:example.org'],
    }),
  ];

  await mountNav();
  await vi.waitFor(() => {
    expect(document.querySelector('.call-participant-list')?.textContent).toContain('Alice');
  });

  const list = screen.getByRole('list', { name: 'nav.voiceLive:2' });
  for (const name of ['Alice', 'Bob']) {
    const avatarUrl = `blob:avatar-@${name.toLowerCase()}:example.org`;
    const avatar = within(list).getByRole('button', { name }).querySelector('img');
    expect(avatar).toHaveAttribute('src', avatarUrl);
    expect(document.querySelectorAll(`img[src="${avatarUrl}"]`)).toHaveLength(1);
  }
});

test('switching the voice participant layout moves the avatars and keeps the full count', async () => {
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!voice:example.org',
      name: 'Voice',
      room_kind: 'voice',
      call_participants: [
        '@alice:example.org',
        '@bob:example.org',
        '@cam:example.org',
        '@dee:example.org',
      ],
    }),
  ];
  await mountNav();

  const defaultList = screen.getByRole('list', { name: 'nav.voiceLive:4' });
  expect(within(defaultList).getAllByRole('button')).toHaveLength(4);
  const defaultSummary = within(row('Voice')).getByRole('img', { name: 'nav.voiceLive:4' });
  expect(defaultSummary.querySelectorAll('.voice-face')).toHaveLength(3);
  expect(defaultSummary.querySelector('.status-badge')).toHaveTextContent('4');

  setPreference('voiceParticipantPlacement', 'inline');
  await tick();
  expect(screen.queryByRole('list', { name: 'nav.voiceLive:4' })).toBeNull();
  const summary = within(row('Voice')).getByRole('img', { name: 'nav.voiceLive:4' });
  expect(summary.querySelectorAll('.voice-face')).toHaveLength(3);
  expect(summary.querySelector('.status-badge')).toHaveTextContent('4');

  setPreference('voiceParticipantPlacement', 'below');
  await tick();
  const list = screen.getByRole('list', { name: 'nav.voiceLive:4' });
  expect(within(list).getAllByRole('button')).toHaveLength(4);
  expect(row('Voice').querySelector('.voice-face')).toBeNull();
});

test('a participant sharing their screen is tagged live to people outside the call', async () => {
  observeImmediately();
  core.profile.mockImplementation((userId: string) => ({
    display_name: userId === '@bob:example.org' ? 'Bob' : 'Alice',
    avatar_url: null,
  }));
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!voice:example.org',
      name: 'Voice',
      room_kind: 'voice',
      call_participants: ['@alice:example.org', '@bob:example.org'],
      screen_sharers: ['@bob:example.org'],
    }),
  ];

  await mountNav();
  await vi.waitFor(() => {
    expect(document.querySelectorAll('.call-participant-list li')).toHaveLength(2);
  });

  const tagged = document.querySelectorAll('.call-participant-list .voice-stream');
  expect(tagged).toHaveLength(1);
  await vi.waitFor(() => {
    expect(tagged[0]?.closest('li')?.textContent).toContain('Bob');
  });
});

test('a collapsed live voice room keeps participants visible in all layouts', async () => {
  observeImmediately();
  core.profile.mockReturnValue({ display_name: 'Alice', avatar_url: null });
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!voice:example.org',
      name: 'Voice',
      room_kind: 'voice',
      call_participants: ['@alice:example.org'],
    }),
  ];

  await mountNav({ collapsed: true });
  await vi.waitFor(() => {
    expect(
      document.querySelector('.call-participant-list .avatar-root')?.getAttribute('aria-label')
    ).toBe('Alice');
  });
  expect(screen.getByRole('treeitem', { name: 'Voice' }).querySelector('.voice-face')).toBeNull();

  setPreference('voiceParticipantPlacement', 'inline');
  await tick();
  expect(screen.queryByRole('list', { name: 'nav.voiceLive:1' })).toBeNull();
  const roomLink = screen.getByRole('treeitem', { name: 'Voice, nav.voiceLive:1' });
  expect(roomLink.querySelector('.voice-face')).toBeInTheDocument();

  setPreference('voiceParticipantPlacement', 'below');
  await tick();
  expect(screen.getByRole('list', { name: 'nav.voiceLive:1' })).toBeInTheDocument();
  expect(screen.getByRole('treeitem', { name: 'Voice' }).querySelector('.voice-face')).toBeNull();
});

test('a user in a voice room on two devices is listed once per device', async () => {
  observeImmediately();
  core.profile.mockReturnValue({ display_name: 'Alice', avatar_url: null });
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!voice:example.org',
      name: 'Voice',
      room_kind: 'voice',
      call_participants: ['@alice:example.org', '@alice:example.org'],
    }),
  ];

  await mountNav();
  await vi.waitFor(() => {
    expect(document.querySelectorAll('.call-participant-list li')).toHaveLength(2);
  });
});

function observeImmediately(): void {
  globalThis.IntersectionObserver = class {
    #callback: IntersectionObserverCallback;
    disconnect = () => {};
    unobserve = () => {};
    takeRecords = () => [];
    root = null;
    rootMargin = '';
    thresholds = [];
    constructor(callback: IntersectionObserverCallback) {
      this.#callback = callback;
    }
    observe() {
      this.#callback([{ isIntersecting: true }] as IntersectionObserverEntry[], this as never);
    }
  } as unknown as typeof IntersectionObserver;
}

function roomTopics(): (string | null)[] {
  return Array.from(document.querySelectorAll('.room-row .room-topic')).map(
    (node) => node.textContent
  );
}

test('a DM row shows the peer status once its profile arrives', async () => {
  visit('/direct');
  observeImmediately();
  core.profile.mockReturnValue({ status: { text: 'Shipping', emoji: '\u{1F680}' } });
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!dm:example.org',
      name: 'Bob',
      is_direct: true,
      direct_targets: ['@bob:example.org'],
    }),
  ];
  await mountNav();
  await tick();
  await tick();

  expect(core.profile).toHaveBeenCalledWith('@bob:example.org');
  expect(roomTopics()).toEqual(['\u{1F680}Shipping']);
});

test('does not show our own or an arbitrary target status on a DM row', async () => {
  visit('/direct');
  presenceFixture.entry = { statusMessage: 'My status' };
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!self:example.org',
      name: 'Self',
      is_direct: true,
      direct_targets: ['@me:example.org'],
    }),
    makeRoom({
      room_id: '!group:example.org',
      name: 'Group',
      is_direct: true,
      direct_targets: ['@alice:example.org', '@bob:example.org'],
    }),
  ];
  await mountNav();
  expect(roomTopics()).toEqual([]);
});

test('does not show a target status before the session is known', async () => {
  visit('/direct');
  core.session = null;
  presenceFixture.entry = { statusMessage: 'My status' };
  roomsFixture.rooms = [
    makeRoom({ name: 'Chat', is_direct: true, direct_targets: ['@me:example.org'] }),
  ];
  await mountNav();
  expect(roomTopics()).toEqual([]);
});

test('a DM row falls back to the peer presence message, and a topic still wins', async () => {
  visit('/direct');
  presenceFixture.entry = { statusMessage: 'In a meeting' };
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!dm:example.org',
      name: 'Bob',
      is_direct: true,
      direct_targets: ['@bob:example.org'],
    }),
  ];
  const instance = await mountNav();
  await tick();
  expect(roomTopics()).toEqual(['In a meeting']);
  instance.unmount();
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!dm:example.org',
      name: 'Bob',
      topic: 'Ship logs',
      topic_preview: 'Ship logs',
      is_direct: true,
      direct_targets: ['@bob:example.org'],
    }),
  ];
  await mountNav();
  await tick();
  expect(roomTopics()).toEqual(['Ship logs']);
});

test('a DM topic is hidden in favour of the peer status when topics are turned off', async () => {
  visit('/direct');
  setPreference('showDmTopics', false);
  presenceFixture.entry = { statusMessage: 'In a meeting' };
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!dm:example.org',
      name: 'Bob',
      topic: 'Ship logs',
      topic_preview: 'Ship logs',
      is_direct: true,
      direct_targets: ['@bob:example.org'],
    }),
  ];
  await mountNav();
  await tick();

  expect(roomTopics()).toEqual(['In a meeting']);
});

test.each([
  ['off', []],
  ['direct', ['See you at noon']],
  ['rooms', ['Deploy is green']],
  ['all', ['See you at noon', 'Deploy is green']],
] as const)(
  'message previews set to %s show the latest message under the name',
  async (mode, expected) => {
    visit('/home');
    setPreference('showHome', true);
    setPreference('messagePreviews', mode);
    roomsFixture.rooms = [
      makeRoom({
        room_id: '!dm:example.org',
        name: 'Bob',
        is_direct: true,
        direct_targets: ['@bob:example.org'],
        latest_event: latest('See you at noon', 2),
      }),
      makeRoom({
        room_id: '!ops:example.org',
        name: 'Ops',
        latest_event: latest('Deploy is green', 1),
      }),
    ];
    await mountNav();
    await tick();

    expect(roomTopics()).toEqual(expected);
  }
);

test('a message preview replaces the DM topic', async () => {
  visit('/direct');
  setPreference('messagePreviews', 'direct');
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!dm:example.org',
      name: 'Bob',
      topic: 'Ship logs',
      topic_preview: 'Ship logs',
      is_direct: true,
      direct_targets: ['@bob:example.org'],
      latest_event: latest('See you at noon', 1),
    }),
  ];
  await mountNav();
  await tick();

  expect(roomTopics()).toEqual(['See you at noon']);
});

function latest(
  body: string,
  timestamp: number,
  overrides: Partial<LatestEventView> = {}
): LatestEventView {
  return {
    sender: '@bob:example.org',
    own: false,
    sender_label: null,
    kind: 'text',
    body,
    emotes: [],
    timestamp,
    sending: false,
    event_id: `$${timestamp}`,
    ...overrides,
  };
}

test.each([
  ['a one-to-one DM does not name the other party', true, { sender_label: null }, 'See you'],
  ['a group names the sender', false, { sender_label: 'Bob' }, 'nav.previewSender:BobSee you'],
  [
    'own messages are prefixed in a DM',
    true,
    { own: true },
    'nav.previewSender:nav.previewYouSee you',
  ],
  [
    'own messages are prefixed in a group',
    false,
    { own: true },
    'nav.previewSender:nav.previewYouSee you',
  ],
  ['an image shows its label', false, { kind: 'image', body: '' }, 'nav.previewImage'],
  [
    'a captioned image shows label and caption',
    false,
    { kind: 'image', body: 'Sunset', sender_label: 'Bob' },
    'nav.previewSender:Bobnav.previewCaption:nav.previewImage,Sunset',
  ],
  ['a voice message is not an audio file', true, { kind: 'voice', body: '' }, 'nav.previewVoice'],
  [
    'an own sticker',
    true,
    { kind: 'sticker', body: '', own: true },
    'nav.previewSender:nav.previewYounav.previewSticker',
  ],
  [
    'a poll shows its question',
    false,
    { kind: 'poll', body: 'Lunch?' },
    'nav.previewCaption:nav.previewPoll,Lunch?',
  ],
] as const)('%s', async (_name, direct, overrides, expected) => {
  visit('/home');
  setPreference('showHome', true);
  setPreference('messagePreviews', 'all');
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!r:example.org',
      name: 'Room',
      is_direct: direct,
      direct_targets: direct ? ['@bob:example.org'] : [],
      latest_event: latest('See you', 1, overrides),
    }),
  ];
  await mountNav();
  await tick();

  expect(roomTopics()).toEqual([expected]);
});

test('a custom emote in a message preview shows as its image', async () => {
  visit('/home');
  setPreference('showHome', true);
  setPreference('messagePreviews', 'all');
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!r:example.org',
      name: 'Room',
      latest_event: latest('hi :blob:', 1, {
        emotes: [{ alt: ':blob:', source: 'mxc://example.org/blob', offset: 3 }],
      }),
    }),
  ];
  await mountNav();
  await tick();

  expect(roomTopics().map((topic) => topic?.trim())).toEqual(['hi']);
  expect(document.querySelector('.room-row .room-topic .preview-emote')).toBeInTheDocument();
});

test.each([
  ['off', null, 'invite'],
  ['private', null, 'public'],
  ['on', 'off', 'invite'],
] as const)(
  "a custom emote in a message preview stays text when media previews are %s and the room's own %s in a %s room",
  async (level, roomLevel, joinRule) => {
    visit('/home');
    setPreference('showHome', true);
    setPreference('messagePreviews', 'all');
    setPreference('mediaAutoLoad', level);
    onTestFinished(() => {
      setPreference('mediaAutoLoad', 'on');
    });
    roomsFixture.rooms = [
      makeRoom({
        room_id: '!r:example.org',
        name: 'Room',
        join_rule: joinRule,
        media_previews: roomLevel,
        latest_event: latest('hi :blob:', 1, {
          emotes: [{ alt: ':blob:', source: 'mxc://example.org/blob', offset: 3 }],
        }),
      }),
    ];
    await mountNav();
    await tick();

    expect(roomTopics()).toEqual(['hi :blob:']);
    expect(document.querySelector('.room-row .room-topic .preview-emote')).toBeNull();
  }
);

test('the preview sender is set apart from the message', async () => {
  visit('/home');
  setPreference('showHome', true);
  setPreference('messagePreviews', 'all');
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!r:example.org',
      name: 'Room',
      latest_event: latest('See you', 1, { sender_label: 'Bob' }),
    }),
  ];
  await mountNav();
  await tick();

  const sender = document.querySelector('.room-row .room-topic strong');
  expect(sender?.textContent).toBe('nav.previewSender:Bob');
  expect(sender?.querySelector('bdi')?.textContent).toBe('Bob');
});

test('hovering a collapsed room row shows its full name in a tooltip', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!long:example.org', name: 'A very long room name that truncates' }),
  ];
  await mountNav({ collapsed: true });
  await tick();

  const longRow = row('A very long room name');
  vi.useFakeTimers();
  const hover = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  await hover.hover(longRow);
  await vi.advanceTimersByTimeAsync(400);
  await tick();

  expect(document.querySelector('.tooltip')?.textContent.trim()).toBe(
    'A very long room name that truncates'
  );
});

test('hovering a room row with a published address shows the address in a tooltip', async () => {
  visit('/rooms');
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!lobby:example.org',
      name: 'Lobby',
      canonical_alias: '#lobby:example.org',
    }),
  ];
  await mountNav();
  await tick();

  vi.useFakeTimers();
  const hover = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  await hover.hover(row('Lobby'));
  await vi.advanceTimersByTimeAsync(400);
  await tick();

  expect(document.querySelector('.tooltip')?.textContent.trim()).toBe('#lobby:example.org');
});

test('a muted room marked unread by hand keeps its dot and no count', async () => {
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!muted:example.org',
      name: 'Muted',
      unread: 9,
      marked_unread: true,
      notification: { room: 'mute', default: 'all' },
    }),
  ];
  listBadges({ '!muted:example.org': { marked: true } });

  await mountNav();
  expect(row('Muted').querySelector('.unread-badge-dot')).toBeInTheDocument();
  expect(row('Muted').querySelector('.unread-badge-count')).not.toBeInTheDocument();
});

test('ordinary unread messages have neutral badges even if they notified', async () => {
  setPreference('showUnreadCounts', true);
  onTestFinished(() => {
    setPreference('showUnreadCounts', true);
  });
  roomsFixture.rooms = [
    makeRoom({ room_id: '!loud:example.org', name: 'Loud', unread: 6, notifying: 6 }),
    makeRoom({ room_id: '!quiet:example.org', name: 'Quiet', unread: 6 }),
  ];
  listBadges({
    '!loud:example.org': { unread: 6, notifying: 6 },
    '!quiet:example.org': { unread: 6 },
  });

  await mountNav();
  expect(within(row('Loud')).getByText('6')).toHaveClass(
    'unread-badge-count',
    'unread-badge-neutral'
  );
  expect(within(row('Quiet')).getByText('6')).toHaveClass('unread-badge-count');
  expect(row('Quiet').querySelector('.unread-badge-highlight')).not.toBeInTheDocument();
});

test('a room whose parent space we are not in offers to join it', async () => {
  roomsFixture.rooms = [makeRoom({ room_id: '!plain:example.org', name: 'Plain' })];
  const unjoinedSpaceParents = vi.fn(() =>
    Promise.resolve([{ room_id: '!parent:example.org', via: ['example.org'] }])
  );
  const roomPreview = vi.fn(() => Promise.resolve({ name: 'Parent' }));
  const joinRoom = vi.fn(() => Promise.resolve('!parent:example.org'));
  Object.assign(core.rpc.rooms, { preview: roomPreview, join: joinRoom });
  Object.assign(core.rpc.spaces, { unjoinedSpaceParents });
  await mountNav();

  await openMenu('Plain');
  const joinSpace = await screen.findByRole('menuitem', { name: 'room.menuJoinSpace' });
  await vi.waitFor(() => {
    expect(joinSpace).not.toHaveAttribute('data-disabled');
  });
  await user.click(joinSpace);
  const join = await screen.findByRole('menuitem', {
    name: 'room.menuJoinParentSpace:Parent',
  });
  await user.click(join);

  expect(unjoinedSpaceParents).toHaveBeenCalledWith({ room_id: '!plain:example.org' });
  expect(roomPreview).toHaveBeenCalledWith({
    address: '!parent:example.org',
    via: ['example.org'],
  });
  await vi.waitFor(() => {
    expect(joinRoom).toHaveBeenCalledWith({ address: '!parent:example.org', via: ['example.org'] });
  });
});

test('a row options button opens the shared room menu and closes it again', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!first:example.org', name: 'First' }),
    makeRoom({ room_id: '!second:example.org', name: 'Second' }),
  ];
  await mountNav();

  const triggers = screen.getAllByLabelText('room.menuLabel');
  expect(triggers).toHaveLength(2);
  expect(screen.queryByRole('menu')).toBeNull();

  const [, second] = triggers;
  await user.click(second);

  const menu = await screen.findByRole('menu');
  expect(second).toHaveAttribute('aria-expanded', 'true');
  await vi.waitFor(() => {
    expect(core.rpc.members.permissions).toHaveBeenCalledWith({ room_id: '!second:example.org' });
  });
  expect(within(menu).getByRole('menuitem', { name: /room\.menuSettings/ })).toBeInTheDocument();

  await user.click(second);

  await vi.waitFor(() => {
    expect(screen.queryByRole('menu')).toBeNull();
  });
  expect(second).toHaveAttribute('aria-expanded', 'false');
});

test('closing the rooms section hides read rows without unmounting them', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!read:example.org', name: 'Read' }),
    makeRoom({
      room_id: '!unread:example.org',
      name: 'Unread',
      unread: 3,
    }),
  ];
  listBadges({ '!unread:example.org': { unread: 3 } });
  await mountNav();
  const readRow = row('Read');
  const heading = screen.getByRole('treeitem', { name: 'nav.rooms' });

  await user.click(heading);

  expect(heading).toHaveAttribute('aria-expanded', 'false');
  expect(readRow.closest('.room-row-wrap')).toHaveClass('closed-row');
  expect(row('Unread').closest('.room-row-wrap')).not.toHaveClass('closed-row');
  expect(localStorage.getItem('sable-closed-room-sections')).toBe('["rooms"]');

  await user.click(heading);

  expect(row('Read')).toBe(readRow);
  expect(readRow.closest('.room-row-wrap')).not.toHaveClass('closed-row');
});

test('the replaced rooms section collapses and stays collapsed', async () => {
  visit('/rooms');
  roomsFixture.rooms = [
    makeRoom({ room_id: '!old:example.org', name: 'Old room', is_tombstoned: true }),
  ];

  const nav = await mountNav();
  const heading = screen.getByRole('button', { name: 'room.replacedTitle 1' });
  expect(heading).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Old room', { selector: '.replaced-name' })).toBeInTheDocument();

  await user.click(heading);
  expect(heading).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('Old room', { selector: '.replaced-name' })).toBeNull();
  nav.unmount();

  await mountNav();
  expect(screen.getByRole('button', { name: 'room.replacedTitle 1' })).toHaveAttribute(
    'aria-expanded',
    'false'
  );
  await user.click(screen.getByRole('button', { name: 'room.replacedTitle 1' }));
});

test('the room list is one tree with a single tab stop and the row actions out of the tab order', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!a:example.org', name: 'Alpha' }),
    makeRoom({ room_id: '!b:example.org', name: 'Beta' }),
  ];
  await mountNav();

  const tree = screen.getByRole('tree', { name: 'nav.rooms' });
  expect(
    within(tree)
      .getAllByRole('treeitem')
      .filter((item) => item.tabIndex === 0)
  ).toHaveLength(1);
  expect(row('Alpha')).toHaveAttribute('aria-level', '2');
  for (const trigger of screen.getAllByLabelText('room.menuLabel')) {
    expect(trigger).toHaveAttribute('tabindex', '-1');
  }

  screen.getByRole('treeitem', { name: 'nav.rooms' }).focus();
  await user.keyboard('{ArrowDown}');
  expect(row('Alpha')).toHaveFocus();
  await user.keyboard('{ArrowLeft}');
  expect(screen.getByRole('treeitem', { name: 'nav.rooms' })).toHaveFocus();
  await user.keyboard('{ArrowLeft}');
  expect(screen.getByRole('treeitem', { name: 'nav.rooms' })).toHaveAttribute(
    'aria-expanded',
    'false'
  );
});

test('a bridged room carries its network on the avatar, a native one does not', async () => {
  visit('/direct');
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!discord:example.org',
      name: 'Friend',
      is_direct: true,
      bridge: {
        network: 'Discord',
        avatar_url: 'mxc://example.org/discord',
        features_known: false,
        delete_chat: false,
        block_user: false,
        leave_supported: false,
      },
    }),
    makeRoom({ room_id: '!native:example.org', name: 'Native', is_direct: true }),
  ];
  await mountNav();

  const rowOf = (name: string) => screen.getByText(name).closest<HTMLElement>('[role="treeitem"]');
  expect(
    within(rowOf('Friend') as HTMLElement).getByRole('img', { name: 'nav.bridgedFrom:Discord' })
  ).toBeInTheDocument();
  expect(rowOf('Native')?.querySelector('.room-bridge')).toBeNull();
});

test('bridge badges leave the room icons when the preference is off', async () => {
  visit('/direct');
  setPreference('showBridgeBadges', false);
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!discord:example.org',
      name: 'Friend',
      is_direct: true,
      bridge: {
        network: 'Discord',
        avatar_url: null,
        features_known: false,
        delete_chat: false,
        block_user: false,
        leave_supported: false,
      },
    }),
  ];
  await mountNav();

  expect(screen.getByText('Friend')).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'nav.bridgedFrom:Discord' })).toBeNull();
});

test('a space can hide bridge badges on its rooms for every member', async () => {
  visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
  core.rpc.room_state.subscribeBridgeBadges.mockImplementation(({ room_id }) =>
    Promise.resolve({ subscription: 1, hidden: room_id === '!root:example.org' })
  );
  roomsFixture.rooms = [
    makeRoom({
      room_id: '!root:example.org',
      name: 'Root',
      room_kind: 'space',
      space_children: [
        {
          room_id: '!leaf:example.org',
          via: [],
          order: null,
          origin_server_ts: 1,
          suggested: false,
          private: false,
        },
      ],
    }),
    makeRoom({
      room_id: '!leaf:example.org',
      name: 'Leaf',
      bridge: {
        network: 'Discord',
        avatar_url: null,
        features_known: false,
        delete_chat: false,
        block_user: false,
        leave_supported: false,
      },
    }),
  ];
  listSections(sectionView('!root:example.org', { rooms: ['!leaf:example.org'] }));
  await mountNav();
  await tick();

  expect(screen.getByText('Leaf')).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'nav.bridgedFrom:Discord' })).toBeNull();
  core.rpc.room_state.subscribeBridgeBadges.mockImplementation(() => new Promise(() => {}));
});

/** The room names of the list and the periods marked between them, from top to bottom. */
function listedRows(): string[] {
  return Array.from(
    document.querySelectorAll('.room-list .time-separator, .room-list .room-row .room-name')
  ).map((node) => node.textContent.trim());
}

const roomsHeading = () => screen.queryByRole('treeitem', { name: 'nav.rooms' });
const sortButton = () => screen.queryByRole('button', { name: /^nav\.sortRooms/ });

/** Folds the "Rooms" group, as its heading does in any list. */
function foldRooms(): void {
  if (!sectionClosed('rooms')) toggleSection('rooms');
  onTestFinished(() => {
    if (sectionClosed('rooms')) toggleSection('rooms');
  });
}

function withoutHomeSetting(key: 'showHomeRoomsHeading' | 'showHomeSort'): void {
  setPreference(key, false);
  onTestFinished(() => {
    setPreference(key, true);
  });
}

test('Home has its "Rooms" heading, its sort choice and no period mark until its settings say otherwise', async () => {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!a:example.org', name: 'Alpha', latest_event: latest('hi', Date.now()) }),
  ];
  await mountNav();

  expect(roomsHeading()).toBeInTheDocument();
  expect(sortButton()).toBeInTheDocument();
  expect(row('Alpha')).toHaveAttribute('aria-level', '2');
  expect(listedRows()).toEqual(['Alpha']);
});

test('without its "Rooms" heading, Home is one list that nothing folds', async () => {
  withoutHomeSetting('showHomeRoomsHeading');
  foldRooms();
  roomsFixture.rooms = [
    makeRoom({ room_id: '!a:example.org', name: 'Alpha' }),
    makeRoom({ room_id: '!b:example.org', name: 'Beta' }),
  ];
  await mountNav();

  expect(roomsHeading()).toBeNull();
  expect(document.querySelector('.rooms-heading')).toBeNull();
  expect(roomNames()).toEqual(['Alpha', 'Beta']);
  expect(row('Alpha').closest('.room-row-wrap')).not.toHaveClass('closed-row');
  expect(row('Beta').closest('.room-row-wrap')).not.toHaveClass('closed-row');
  expect(row('Alpha')).toHaveAttribute('aria-level', '1');
});

test('the "Rooms" heading of Home stays while a Favourites group shows above it', async () => {
  withoutHomeSetting('showHomeRoomsHeading');
  roomsFixture.rooms = [
    makeRoom({ room_id: '!starred:example.org', name: 'Starred', tags: ['favourite'] }),
    makeRoom({ room_id: '!busy:example.org', name: 'Busy' }),
  ];
  listSections(
    sectionView('home', { favourites: ['!starred:example.org'], rooms: ['!busy:example.org'] })
  );
  await mountNav();

  expect(
    Array.from(document.querySelectorAll('.rooms-heading-label')).map((node) => node.textContent)
  ).toEqual(['nav.favourites', 'nav.rooms']);
  expect(row('Busy')).toHaveAttribute('aria-level', '2');
});

test('without its sort choice, Home offers no way to sort its list and keeps the order it has', async () => {
  withoutHomeSetting('showHomeSort');
  setPreference('roomSort', 'name-asc');
  roomsFixture.rooms = [makeRoom({ room_id: '!a:example.org', name: 'Alpha' })];
  const expanded = await mountNav();

  expect(sortButton()).toBeNull();
  expanded.unmount();

  await mountNav({ collapsed: true });
  await user.click(screen.getByRole('button', { name: 'nav.listOptions' }));

  expect(await screen.findByRole('menuitem', { name: /common\.markAsRead/ })).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: /nav\.sortRooms/ })).toBeNull();
  expect(preferences.roomSort).toBe('name-asc');
});

test.each([
  ['the rooms outside spaces', '/rooms', {}, 'nav.rooms', 'nav.listOptions'],
  ['the direct messages', '/direct', {}, 'nav.chats', 'nav.listOptions'],
  [
    'a space',
    '/space/!root%3Aexample.org',
    { spaceId: '!root:example.org' },
    'nav.rooms',
    'nav.spaceListOptions',
  ],
])(
  'the list of %s keeps its heading and its sort choice without those of Home',
  async (_, path, params, heading, menu) => {
    withoutHomeSetting('showHomeRoomsHeading');
    withoutHomeSetting('showHomeSort');
    visit(path, params);
    roomsFixture.rooms = [
      makeRoom({ room_id: '!root:example.org', name: 'Root', room_kind: 'space' }),
      makeRoom({ room_id: '!a:example.org', name: 'Alpha' }),
    ];
    listSections(
      ...['unspaced', 'direct', '!root:example.org'].map((key) =>
        sectionView(key, { rooms: ['!a:example.org'] })
      )
    );
    const expanded = await mountNav();

    expect(screen.getByRole('treeitem', { name: heading })).toBeInTheDocument();
    expect(sortButton()).toBeInTheDocument();
    expect(row('Alpha')).toHaveAttribute('aria-level', '2');
    expanded.unmount();

    await mountNav({ collapsed: true });
    await user.click(screen.getByRole('button', { name: menu }));

    expect(await screen.findByRole('menuitem', { name: /nav\.sortRooms/ })).toBeInTheDocument();
  }
);

test('the menu of Home’s list groups its favourites, starting from what the deployment decides', async () => {
  applyDeploymentDefaults({ groupFavouritesInHome: false });
  onTestFinished(() => {
    applyDeploymentDefaults({});
    setGroupsFavourites('home', true);
  });
  roomsFixture.rooms = [makeRoom({ room_id: '!a:example.org', name: 'Alpha' })];
  await mountNav();

  await user.click(screen.getByRole('button', { name: 'nav.listOptions' }));
  const group = await screen.findByRole('menuitemcheckbox', { name: 'nav.groupFavourites' });

  expect(group).toHaveAttribute('aria-checked', 'false');

  await user.click(group);

  expect(group).toHaveAttribute('aria-checked', 'true');
  expect(preferences.groupFavouritesInHome).toBe(true);
});

/** Turns the period marks of Home on, at a given time of a calendar in UTC whose weeks begin on Monday. */
function markHomePeriods(now: string): void {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(now));
  setPreference('timeZone', 'UTC');
  setPreference('weekStartDay', 'monday');
  setPreference('showHomeTimeSeparators', true);
  onTestFinished(() => {
    vi.useRealTimers();
    setPreference('timeZone', 'auto');
    setPreference('weekStartDay', 'system');
    setPreference('showHomeTimeSeparators', false);
  });
}

function activeRoom(name: string, time: string | null): RoomListItemView {
  return makeRoom({
    room_id: `!${name.toLowerCase()}:example.org`,
    name,
    latest_event: time === null ? null : latest('hi', Date.parse(time)),
  });
}

test('Home marks where each period begins down its list, when its setting says so', async () => {
  markHomePeriods('2026-12-16T15:30:00Z');
  roomsFixture.rooms = [
    activeRoom('Now', '2026-12-16T15:10:00Z'),
    activeRoom('Lunch', '2026-12-16T12:00:00Z'),
    activeRoom('Morning', '2026-12-16T09:00:00Z'),
    activeRoom('Evening', '2026-12-15T20:00:00Z'),
    activeRoom('Monday', '2026-12-14T10:00:00Z'),
    activeRoom('Old', '2019-05-02T10:00:00Z'),
    activeRoom('Silent', null),
  ];
  await mountNav();

  expect(listedRows()).toEqual([
    'nav.periodLastHour',
    'Now',
    'common.today',
    'Lunch',
    'Morning',
    'common.yesterday',
    'Evening',
    'nav.periodThisWeek',
    'Monday',
    'nav.periodEarlier',
    'Old',
    'Silent',
  ]);
});

test('a period mark is no row of the list: the rooms keep their place in it and the arrow keys pass it', async () => {
  markHomePeriods('2026-12-16T15:30:00Z');
  roomsFixture.rooms = [
    activeRoom('Now', '2026-12-16T15:10:00Z'),
    activeRoom('Morning', '2026-12-16T09:00:00Z'),
    activeRoom('Evening', '2026-12-15T20:00:00Z'),
  ];
  await mountNav();
  const tree = screen.getByRole('tree', { name: 'nav.rooms' });

  expect(listedRows()).toHaveLength(6);
  expect(within(tree).getAllByRole('treeitem')).toEqual([
    roomsHeading(),
    row('Now'),
    row('Morning'),
    row('Evening'),
  ]);
  expect(row('Morning')).toHaveAttribute('aria-posinset', '2');
  expect(row('Evening')).toHaveAttribute('aria-posinset', '3');
  expect(row('Evening')).toHaveAttribute('aria-setsize', '3');

  row('Now').focus();
  await user.keyboard('{ArrowDown}');
  expect(row('Morning')).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(row('Evening')).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(row('Morning')).toHaveFocus();
});

test('a room leaves the last hour as time passes', async () => {
  markHomePeriods('2026-12-16T15:30:00Z');
  roomsFixture.rooms = [activeRoom('Recent', '2026-12-16T15:00:00Z')];
  await mountNav();

  expect(listedRows()).toEqual(['nav.periodLastHour', 'Recent']);

  vi.advanceTimersByTime(31 * 60_000);
  await tick();

  expect(listedRows()).toEqual(['common.today', 'Recent']);
});

test.each([
  ['Home under another order than recent activity', '/home', 'unread-first', {}],
  ['the rooms outside spaces', '/rooms', 'recent', {}],
  ['the direct messages', '/direct', 'recent', {}],
  ['a collapsed Home', '/home', 'recent', { collapsed: true }],
] as const)('no period is marked in %s', async (_, path, sort, props) => {
  markHomePeriods('2026-12-16T15:30:00Z');
  setPreference('roomSort', sort);
  visit(path);
  roomsFixture.rooms = [
    activeRoom('Now', '2026-12-16T15:10:00Z'),
    activeRoom('Evening', '2026-12-15T20:00:00Z'),
  ];
  await mountNav(props);

  expect(document.querySelectorAll('.room-list .room-row')).toHaveLength(2);
  expect(document.querySelector('.time-separator')).toBeNull();
});

test('a folded "Rooms" group of Home marks no period', async () => {
  markHomePeriods('2026-12-16T15:30:00Z');
  foldRooms();
  roomsFixture.rooms = [
    activeRoom('Now', '2026-12-16T15:10:00Z'),
    activeRoom('Evening', '2026-12-15T20:00:00Z'),
  ];
  await mountNav();

  expect(roomsHeading()).toHaveAttribute('aria-expanded', 'false');
  expect(document.querySelector('.time-separator')).toBeNull();
});

function foldsHideAllRooms(): void {
  setPreference('foldHidesAllRooms', true);
  onTestFinished(() => {
    setPreference('foldHidesAllRooms', false);
  });
}

function unfoldWhenDone(key: string): void {
  onTestFinished(() => {
    if (sectionClosed(key)) toggleSection(key);
  });
}

/** The rooms the list shows: a folded group can keep the rows it hides in the page. */
function shownRoomNames(): string[] {
  return Array.from(
    document.querySelectorAll('.room-list .room-row-wrap:not(.closed-row) .room-row .room-name')
  ).map((node) => node.textContent);
}

/** The unread badge of a group heading, as it is read out. */
function headingUnread(heading: HTMLElement): string | null {
  return within(heading).queryByRole('img')?.getAttribute('aria-label') ?? null;
}

function listFoldableRooms(): void {
  roomsFixture.rooms = [
    makeRoom({ room_id: '!open:example.org', name: 'Open' }),
    makeRoom({ room_id: '!read:example.org', name: 'Read' }),
    makeRoom({ room_id: '!unread:example.org', name: 'Unread' }),
    makeRoom({ room_id: '!pinged:example.org', name: 'Pinged' }),
  ];
  listBadges({
    '!unread:example.org': { unread: 3 },
    '!pinged:example.org': { unread: 2, highlight: 1 },
  });
}

test('a folded "Rooms" group keeps its open and unread rooms, and its heading no badge, until the setting says otherwise', async () => {
  visit('/rooms/!open%3Aexample.org');
  listFoldableRooms();
  unfoldWhenDone('rooms');
  await mountNav();
  const heading = screen.getByRole('treeitem', { name: 'nav.rooms' });

  await user.click(heading);

  expect(heading).toHaveAttribute('aria-expanded', 'false');
  expect(shownRoomNames()).toEqual(['Open', 'Unread', 'Pinged']);
  expect(heading.querySelector('.unread-badge')).toBeNull();
});

test('with its setting on, a folded "Rooms" group shows none of its rooms, and its heading what they hold unread', async () => {
  foldsHideAllRooms();
  visit('/rooms/!open%3Aexample.org');
  listFoldableRooms();
  unfoldWhenDone('rooms');
  await mountNav();
  const heading = screen.getByRole('treeitem', { name: 'nav.rooms' });

  expect(shownRoomNames()).toEqual(['Open', 'Read', 'Unread', 'Pinged']);
  expect(heading.querySelector('.unread-badge')).toBeNull();

  await user.click(heading);

  expect(heading).toHaveAttribute('aria-expanded', 'false');
  expect(shownRoomNames()).toEqual([]);
  expect(headingUnread(heading)).toBe('nav.unreadMessages:5, nav.unreadMentions:1');
  expect(heading.querySelector('.unread-badge')).toHaveClass('unread-badge-personal');

  await user.click(heading);

  expect(shownRoomNames()).toEqual(['Open', 'Read', 'Unread', 'Pinged']);
  expect(heading.querySelector('.unread-badge')).toBeNull();
});

test('with its setting on, a folded "Favourites" group hides its unread rooms too, and only its own heading shows them', async () => {
  foldsHideAllRooms();
  roomsFixture.rooms = [
    makeRoom({ room_id: '!starred:example.org', name: 'Starred', tags: ['favourite'] }),
    makeRoom({ room_id: '!busy:example.org', name: 'Busy' }),
  ];
  listSections(
    sectionView('home', { favourites: ['!starred:example.org'], rooms: ['!busy:example.org'] })
  );
  listBadges({ '!starred:example.org': { unread: 4 }, '!busy:example.org': { unread: 1 } });
  unfoldWhenDone('favourites');
  await mountNav();
  const favourites = screen.getByRole('treeitem', { name: 'nav.favourites' });

  await user.click(favourites);

  expect(shownRoomNames()).toEqual(['Busy']);
  expect(headingUnread(favourites)).toBe('nav.unreadMessages:4');
  expect(favourites.querySelector('.unread-badge')).toHaveClass('unread-badge-neutral');
  expect(screen.getByRole('treeitem', { name: 'nav.rooms' }).querySelector('.unread-badge')).toBe(
    null
  );
});

/** A space with a category that holds the open room, an unread one and a category of its own. */
function listSpaceWithCategory(): void {
  visit('/space/!root%3Aexample.org/!open%3Aexample.org', { spaceId: '!root:example.org' });
  roomsFixture.rooms = [
    makeSpace('!root:example.org', 'Root', ['!team:example.org', '!other:example.org']),
    makeSpace('!team:example.org', 'Team', [
      '!open:example.org',
      '!loud:example.org',
      '!sub:example.org',
    ]),
    makeRoom({ room_id: '!open:example.org', name: 'Open' }),
    makeRoom({ room_id: '!loud:example.org', name: 'Loud' }),
    makeSpace('!sub:example.org', 'Sub', ['!deep:example.org']),
    makeRoom({ room_id: '!deep:example.org', name: 'Deep' }),
    makeSpace('!other:example.org', 'Other', ['!calm:example.org']),
    makeRoom({ room_id: '!calm:example.org', name: 'Calm' }),
  ];
  listSections(
    sectionView('!root:example.org', {
      subspaces: [
        treeCategory('!team:example.org', 0, [
          treeRoom('!open:example.org', 1),
          treeRoom('!loud:example.org', 1),
          treeCategory('!sub:example.org', 1, [treeRoom('!deep:example.org', 2)]),
        ]),
        treeCategory('!other:example.org', 0, [treeRoom('!calm:example.org', 1)]),
      ],
    })
  );
  listBadges({
    '!loud:example.org': { unread: 4 },
    '!deep:example.org': { unread: 2, highlight: 2, room_mentions: 2 },
    '!calm:example.org': { unread: 1 },
  });
  unfoldWhenDone('!team:example.org@0');
}

const categoryNames = () =>
  Array.from(document.querySelectorAll('.room-category .category-name')).map(
    (node) => node.textContent
  );

test('a folded category of a space keeps its open and unread rooms until the setting says otherwise', async () => {
  listSpaceWithCategory();
  await mountNav();
  const team = screen.getByRole('treeitem', { name: 'Team' });

  await user.click(team);

  expect(team).toHaveAttribute('aria-expanded', 'false');
  expect(shownRoomNames()).toEqual(['Open', 'Loud', 'Deep', 'Calm']);
  expect(categoryNames()).toEqual(['Team', 'Sub', 'Other']);
  expect(team.querySelector('.unread-badge')).toBeNull();
});

test('with its setting on, a folded category of a space shows nothing of what it holds, and its heading the unread of it all', async () => {
  foldsHideAllRooms();
  listSpaceWithCategory();
  await mountNav();
  const team = screen.getByRole('treeitem', { name: 'Team' });

  expect(shownRoomNames()).toEqual(['Open', 'Loud', 'Deep', 'Calm']);
  expect(team.querySelector('.unread-badge')).toBeNull();

  await user.click(team);

  expect(team).toHaveAttribute('aria-expanded', 'false');
  expect(shownRoomNames()).toEqual(['Calm']);
  expect(categoryNames()).toEqual(['Team', 'Other']);
  expect(headingUnread(team)).toBe('nav.unreadMessages:6, nav.unreadMentions:2');
  expect(team.querySelector('.unread-badge')).toHaveClass('unread-badge-room');
  expect(screen.getByRole('treeitem', { name: 'Other' }).querySelector('.unread-badge')).toBeNull();

  await user.click(team);

  expect(shownRoomNames()).toEqual(['Open', 'Loud', 'Deep', 'Calm']);
  expect(team.querySelector('.unread-badge')).toBeNull();
});

test('a collapsed sidebar, whose groups have no heading to carry a badge, keeps the open and unread rooms of a folded group', async () => {
  foldsHideAllRooms();
  foldRooms();
  visit('/rooms/!open%3Aexample.org');
  listFoldableRooms();
  await mountNav({ collapsed: true });

  expect(
    Array.from(
      document.querySelectorAll('.room-list .room-row-wrap:not(.closed-row) .room-row')
    ).map((row) => row.getAttribute('aria-label'))
  ).toEqual([
    'Open',
    'Unread, nav.unreadMessages:3',
    'Pinged, nav.unreadMessages:2, nav.unreadMentions:1',
  ]);
});
