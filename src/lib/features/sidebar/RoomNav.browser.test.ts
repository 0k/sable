import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import type {
  NotificationModeView,
  RoomListItemView,
  RoomSectionView,
} from '#src/generated/protocol';

import { roomNotifications, roomUnread } from '#lib/rooms/unread.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import { expectNoA11yViolations, ICONS_HIDDEN_BY_LAYOUT } from '#lib/test-support/a11y.js';
import { visit } from '#lib/test-support/app-state.js';
import { roomView, spaceChild } from '#lib/test-support/room-views.js';

import type { SidebarThread, ThreadSidebar } from './thread-sidebar.svelte.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateColorScheme: (scheme: 'light' | 'dark') => Promise<void>;
  }
}

const threadsFixture = vi.hoisted(() => ({
  sidebar: undefined as Pick<ThreadSidebar, 'rows' | 'discover'> | undefined,
}));

const roomsFixture = vi.hoisted(() => {
  const fixture = {
    rooms: [] as RoomListItemView[],
    typingUsers: new Map<string, readonly string[]>(),
    warm: () => {},
    byId: (roomId: string | null) => fixture.rooms.find((room) => room.room_id === roomId),
    notificationOverride: () => null,
    notificationMode: (): NotificationModeView => 'all',
    mutedRoomIds: new Set<string>(),
    section: (key: string): RoomSectionView => ({
      key,
      favourites: [],
      rooms: fixture.rooms.map((room) => room.room_id),
      subspaces: [],
      calendars: [],
      invites: [],
      unread: { unread: 0, notifying: 0, highlight: 0, room_mentions: 0, marked: false },
      unread_rooms: [],
      descendants: [],
    }),
    quietRoomIds: new Set<string>(),
    unreadFor: (room: RoomListItemView) => roomUnread(room),
    badgeUnreadFor: (room: RoomListItemView) => roomUnread(room),
    notificationsFor: (room: RoomListItemView) => roomNotifications(room),
  };
  return fixture;
});

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => roomsFixture,
}));
vi.mock('#lib/rooms/presence.svelte.js', async () => {
  const actual = await vi.importActual<typeof import('#lib/rooms/presence.svelte.js')>(
    '#lib/rooms/presence.svelte.js'
  );
  return { ...actual, usePresenceStore: () => ({ get: () => null, peek: () => null }) };
});
vi.mock('./thread-sidebar.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./thread-sidebar.svelte.js')>()),
  useThreadSidebar: () => threadsFixture.sidebar,
}));

import { core } from '#lib/core/__mocks__/context.js';

import RoomNavHarness from './RoomNavHarness.test.svelte';

afterEach(async () => {
  visit('/');
  roomsFixture.rooms = [];
  threadsFixture.sidebar = undefined;
  await commands.emulateColorScheme('light');
  await page.viewport(414, 800);
});

function room(overrides: Partial<RoomListItemView>): RoomListItemView {
  return roomView({
    supports_knock: true,
    supports_restricted: true,
    supports_knock_restricted: true,
    latest_event: {
      sender: null,
      own: false,
      sender_label: null,
      kind: 'text',
      body: 'hi',
      emotes: [],
      timestamp: 1,
      sending: false,
      event_id: null,
    },
    ...overrides,
  });
}

async function mountNav(props: { collapsed?: boolean; width?: number; height?: number } = {}) {
  Object.assign(core.rpc.notifications, {
    settings: vi.fn().mockResolvedValue({ mode: 'all', default: 'all' }),
  });
  await page.viewport(1280, 900);
  return render(RoomNavHarness, props);
}

test('collapsed room rows keep their unread badges inside the row', async () => {
  roomsFixture.rooms = [
    room({ room_id: '!a:example.org', name: 'General', unread: 4, notifying: 4, highlight: 1 }),
    room({ room_id: '!b:example.org', name: 'Random', unread: 12, notifying: 12 }),
    room({ room_id: '!c:example.org', name: 'Elsewhere', unread: 120, notifying: 120 }),
  ];
  await mountNav({ collapsed: true, width: 3.125 });

  await expect
    .poll(() => document.querySelectorAll('.room-list.collapsed .room-row .unread-badge').length)
    .toBeGreaterThan(0);
  const outside = [
    ...document.querySelectorAll('.room-list.collapsed .room-row .unread-badge'),
  ].filter((badge) => {
    const wrap = badge.closest('.room-row-wrap')?.getBoundingClientRect();
    const box = badge.getBoundingClientRect();
    return !wrap || box.left < wrap.left || box.right > wrap.right || box.top < wrap.top;
  });
  expect(outside).toHaveLength(0);
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });
});

test('an empty room list has no accessibility violations', async () => {
  roomsFixture.rooms = [];
  await mountNav();

  await expect.poll(() => document.querySelector('.empty-rooms')).not.toBeNull();
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });
});

test('hovering a collapsed room keeps its avatar inside the row', async () => {
  roomsFixture.rooms = [room({ room_id: '!a:example.org', name: 'General' })];
  await mountNav({ collapsed: true, width: 3.125 });

  await expect
    .poll(() => document.querySelector('.room-list.collapsed .room-row .avatar-root'))
    .not.toBeNull();
  const row = document.querySelector<HTMLElement>('.room-list.collapsed .room-row');
  const avatar = row?.querySelector('.avatar-root');
  if (!row || !avatar) throw new Error('the collapsed room row is not rendered');
  const before = avatar.getBoundingClientRect();

  await userEvent.hover(row);
  const after = avatar.getBoundingClientRect();
  const box = row.getBoundingClientRect();
  expect(after.left).toBe(before.left);
  expect(after.left).toBeGreaterThanOrEqual(box.left);
  expect(after.right).toBeLessThanOrEqual(box.right);
});

test('hovering a live voice room gives its name the space beside the row buttons (#2408)', async () => {
  roomsFixture.rooms = [
    room({
      room_id: '!voice:example.org',
      name: 'A voice room with a name long enough to be cut',
      room_kind: 'voice',
      call_participants: ['@a:example.org', '@b:example.org', '@c:example.org'],
    }),
  ];
  await mountNav();
  await expect.poll(() => document.querySelector('.voice-live')).not.toBeNull();
  const wrap = document.querySelector<HTMLElement>('.room-row-wrap');
  const name = wrap?.querySelector('.room-name');
  const slot = wrap?.querySelector('.room-options-slot');
  if (!wrap || !name || !slot) throw new Error('the voice row is not rendered');

  await userEvent.hover(wrap);
  await expect
    .poll(() => slot.getBoundingClientRect().left - name.getBoundingClientRect().right)
    .toBeLessThan(16);
});

test('the row options button toggles the shared menu and returns focus', async () => {
  roomsFixture.rooms = [room({ room_id: '!a:example.org', name: 'General' })];
  const screen = await mountNav();
  const wrap = () => {
    const node = [...document.querySelectorAll<HTMLElement>('.room-row-wrap')].find((candidate) =>
      candidate.textContent.includes('General')
    );
    if (!node) throw new Error('the General row is not rendered');
    return node;
  };
  await expect.poll(() => document.querySelector('.room-row-wrap')).not.toBeNull();
  await userEvent.hover(wrap());
  const trigger = screen.getByRole('button', { name: 'Room options', includeHidden: true });

  await userEvent.click(trigger);
  await expect.element(screen.getByRole('menu')).toBeVisible();
  await expect.element(trigger).toHaveAttribute('aria-expanded', 'true');
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });

  await userEvent.click(trigger);
  await expect.poll(() => screen.getByRole('menu').elements().length).toBe(0);
  for (let frame = 0; frame < 20; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  expect(screen.getByRole('menu').elements()).toHaveLength(0);

  trigger.element().focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(screen.getByRole('menu')).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.poll(() => screen.getByRole('menu').elements().length).toBe(0);
  await expect.element(trigger).toHaveFocus();

  await userEvent.click(screen.getByText('General'), { button: 'right' });
  await expect.element(screen.getByRole('menu')).toBeVisible();
  await userEvent.keyboard('{Escape}');
});

test('the list options menu renders its checkable items (#1341)', async () => {
  roomsFixture.rooms = [room({ room_id: '!a:example.org', name: 'General' })];
  const screen = await mountNav();
  await userEvent.click(screen.getByRole('button', { name: 'List options' }));
  await expect
    .element(screen.getByRole('menuitemcheckbox', { name: 'Group favourites' }))
    .toBeVisible();
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });
});

test('the room sort menu offers unread first and persists the choice', async () => {
  roomsFixture.rooms = [room({ room_id: '!a:example.org', name: 'General' })];
  const screen = await mountNav();
  await userEvent.click(screen.getByRole('button', { name: 'Sort rooms: Recent activity' }));
  await expect.element(screen.getByRole('menuitemradio', { name: 'Unread first' })).toBeVisible();
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Unread first' }));
  await expect
    .element(screen.getByRole('button', { name: 'Sort rooms: Unread first' }))
    .toBeVisible();
});

test('a long room list mounts only the rows near the viewport and follows the scroll', async () => {
  roomsFixture.rooms = Array.from({ length: 1000 }, (_, index) =>
    room({ room_id: `!r${index}:example.org`, name: `Room ${index}`, is_direct: true })
  );
  await mountNav({ height: 400 });
  const scroller = document.querySelector<HTMLElement>('.room-nav-content');
  if (!scroller) throw new Error('the room list scroller is not rendered');
  const rows = () => document.querySelectorAll('.room-list .room-row-wrap');

  await expect.poll(() => rows().length).toBeGreaterThan(0);
  expect(rows().length).toBeLessThan(100);
  expect(document.querySelector('[aria-posinset="1"]')?.getAttribute('aria-setsize')).toBe('1000');
  expect(document.body.textContent).not.toContain('Room 900');

  scroller.scrollTop = scroller.scrollHeight;
  await expect.poll(() => document.body.textContent).toContain('Room 999');
  expect(rows().length).toBeLessThan(100);
  expect(document.body.textContent).not.toContain('Room 5 ');
});

test('End moves focus to the last room of a windowed list', async () => {
  roomsFixture.rooms = Array.from({ length: 1000 }, (_, index) =>
    room({ room_id: `!r${index}:example.org`, name: `Room ${index}`, is_direct: true })
  );
  await mountNav({ height: 400 });
  const scroller = document.querySelector<HTMLElement>('.room-nav-content');
  if (!scroller) throw new Error('the room list scroller is not rendered');
  await expect.poll(() => document.querySelector('.room-row')).not.toBeNull();

  document.querySelector<HTMLElement>('.room-row')?.focus();
  await userEvent.keyboard('{End}');

  await expect.poll(() => document.activeElement?.getAttribute('aria-posinset')).toBe('1000');
});

function directRooms(
  count: number,
  overrides: (index: number) => Partial<RoomListItemView> = () => ({})
) {
  roomsFixture.rooms = Array.from({ length: count }, (_, index) =>
    room({
      room_id: `!r${String(index)}:example.org`,
      name: `Room ${String(index)}`,
      is_direct: true,
      ...overrides(index),
    })
  );
}

async function mountShortNav() {
  await mountNav({ height: 400 });
  const scroller = document.querySelector<HTMLElement>('.room-nav-content');
  if (!scroller) throw new Error('the room list scroller is not rendered');
  await expect.poll(() => document.querySelector('.room-row')).not.toBeNull();
  return scroller;
}

const rowTop = (name: string) => {
  const node = [...document.querySelectorAll<HTMLElement>('.room-row-wrap')].find((candidate) =>
    candidate.textContent.includes(name)
  );
  return node?.getBoundingClientRect().top;
};

const settle = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });

test('a tall row leaving the window keeps the scroll height and the rows below in place', async () => {
  directRooms(1000, (index) =>
    index === 3
      ? {
          room_kind: 'voice',
          call_participants: Array.from({ length: 8 }, (_, at) => `@p${String(at)}:example.org`),
        }
      : {}
  );
  const scroller = await mountShortNav();
  await expect
    .poll(() => document.querySelector('.call-participants, [class*="participant"]'))
    .not.toBeNull();
  await settle();
  const height = scroller.scrollHeight;

  scroller.scrollTop = 40 * 36;
  await expect.poll(() => rowTop('Room 3 ')).toBeUndefined();
  scroller.scrollTop = 0;
  await expect.poll(() => rowTop('Room 3 ')).toBeDefined();
  await settle();
  expect(scroller.scrollHeight).toBe(height);

  scroller.scrollTop = 600;
  await settle();
  const before = rowTop('Room 30');
  const total = scroller.scrollHeight;
  scroller.scrollTop = 600 + 40 * 36;
  await settle();
  scroller.scrollTop = 600;
  await settle();
  expect(scroller.scrollHeight).toBe(total);
  expect(rowTop('Room 30')).toBe(before);
});

test('scrolling up through rows taller than the estimate keeps the visible rows still', async () => {
  directRooms(1000, (index) => (index % 3 === 0 ? { topic: `Topic ${String(index)}` } : {}));
  const scroller = await mountShortNav();

  scroller.scrollTop = scroller.scrollHeight;
  await expect.poll(() => rowTop('Room 999')).toBeDefined();
  await settle();
  const topOf = (key: string) =>
    document.querySelector(`[data-row-key="${key}"]`)?.getBoundingClientRect().top;
  for (let step = 0; step < 40; step++) {
    const anchor = [...document.querySelectorAll<HTMLElement>('.room-list [data-row-key]')].find(
      (row) => row.getBoundingClientRect().top >= scroller.getBoundingClientRect().top
    );
    const key = anchor?.dataset.rowKey ?? '';
    const before = topOf(key) ?? 0;
    scroller.scrollTop -= 100;
    await settle();
    expect(Math.abs((topOf(key) ?? 0) - before - 100)).toBeLessThan(1);
  }
});

test('arrow keys walk past the initial window and back without losing focus', async () => {
  directRooms(1000);
  await mountShortNav();
  const rows = () => [...document.querySelectorAll<HTMLElement>('.room-row')];
  rows()[0].focus();

  for (let step = 0; step < 60; step++) {
    await userEvent.keyboard('{ArrowDown}');
    await expect
      .poll(() => document.activeElement?.getAttribute('aria-posinset'))
      .toBe(String(step + 2));
  }
  expect(document.activeElement?.textContent).toContain('Room 60');

  for (let step = 0; step < 60; step++) await userEvent.keyboard('{ArrowUp}');
  await expect.poll(() => document.activeElement?.getAttribute('aria-posinset')).toBe('1');
});

test('navigating to a room far down the list scrolls it into view', async () => {
  directRooms(1000);
  visit(`/direct/${encodeURIComponent('!r700:example.org')}`);
  const scroller = await mountShortNav();

  await expect.poll(() => document.querySelector('[aria-current="page"]')).not.toBeNull();
  await settle();
  const active = document.querySelector('[aria-current="page"]');
  const box = active?.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  expect(box && box.top >= view.top && box.bottom <= view.bottom).toBe(true);
});

test('a collapsed sidebar sorts from its header menu', async () => {
  const { preferences, setPreference } = await import('#lib/settings/preferences.svelte.js');
  setPreference('roomSort', 'recent');
  onTestFinished(() => {
    setPreference('roomSort', 'recent');
  });
  roomsFixture.rooms = [roomView({ room_id: '!a:example.org', name: 'Alpha' })];
  await mountNav({ collapsed: true, width: 3.125 });
  await expect
    .poll(() => document.querySelector('.room-nav-header.collapsed h2 button'))
    .not.toBeNull();

  const trigger = document.querySelector<HTMLElement>('.room-nav-header.collapsed h2 button');
  if (!trigger) throw new Error('the collapsed header menu is not rendered');
  await userEvent.click(trigger);
  await userEvent.click(page.getByRole('menuitem', { name: 'Sort rooms' }));
  await userEvent.click(page.getByText('A to Z'));

  expect(preferences.roomSort).toBe('name-asc');
});

test('room rows span the list edge to edge with square corners', async () => {
  roomsFixture.rooms = [room({ room_id: '!a:example.org', name: 'General' })];
  await mountNav({ width: 18 });
  await expect.poll(() => document.querySelector('.room-list .room-row')).not.toBeNull();
  const row = document.querySelector('.room-list .room-row') as HTMLElement;
  const list = row.closest('.room-list') as HTMLElement;

  expect(row.getBoundingClientRect().left).toBe(list.getBoundingClientRect().left);
  expect(row.getBoundingClientRect().width).toBe(list.getBoundingClientRect().width);
  expect(getComputedStyle(row).borderTopLeftRadius).toBe('0px');
});

test('a room list longer than its column fades out at the bottom', async () => {
  roomsFixture.rooms = Array.from({ length: 40 }, (_, index) =>
    room({ room_id: `!r${String(index)}:example.org`, name: `Room ${String(index)}` })
  );
  await mountNav({ width: 18, height: 400 });

  await expect
    .poll(() => document.querySelector('.room-nav-content')?.getAttribute('data-scroll-more'))
    .toBe('bottom');
});

test('a scrolling room list draws its scrollbar over the rows, which keep the full width', async () => {
  roomsFixture.rooms = Array.from({ length: 40 }, (_, index) =>
    room({ room_id: `!r${String(index)}:example.org`, name: `Room ${String(index)}` })
  );
  await mountNav({ width: 18, height: 400 });
  await expect
    .poll(() => document.querySelectorAll('.room-list .room-row').length)
    .toBeGreaterThan(5);
  const column = document.querySelector('.room-nav-content') as HTMLElement;
  const row = document.querySelector('.room-list .room-row') as HTMLElement;

  expect(column.scrollHeight).toBeGreaterThan(column.clientHeight);
  expect(row.getBoundingClientRect().width).toBe(column.getBoundingClientRect().width);
  expect(getComputedStyle(column).scrollbarWidth).toBe('none');
  const thumb = document.querySelector<HTMLElement>('.room-nav .overlay-scrollbar-thumb');
  expect(thumb?.hidden).toBe(false);
});

test('the room list scrollbar is drawn over the rows', async () => {
  directRooms(200);
  await mountShortNav();
  await expect.poll(() => document.querySelectorAll('.room-row').length).toBeGreaterThan(5);
  const scroller = document.querySelector('.room-nav-content') as HTMLElement;
  scroller.scrollTop = scroller.scrollHeight / 2;
  const thumb = document.querySelector('.room-nav .overlay-scrollbar-thumb') as HTMLElement;
  await expect
    .poll(() =>
      document
        .elementsFromPoint(
          thumb.getBoundingClientRect().left + 1,
          thumb.getBoundingClientRect().top + 2
        )
        .some((element) => element.classList.contains('room-row'))
    )
    .toBe(true);
  const box = thumb.getBoundingClientRect();
  const stack = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2);

  expect(stack[0]).toBe(thumb);
  expect(stack.some((element) => element.classList.contains('room-row'))).toBe(true);
});

test('the list header spaces its buttons like the room header', async () => {
  await mountNav({ width: 18 });
  await expect.poll(() => document.querySelector('.room-nav-header-actions')).not.toBeNull();

  expect(
    getComputedStyle(document.querySelector('.room-nav-header-actions') as HTMLElement).gap
  ).toBe('6px');
});

test('the list header offers new and search as icon buttons with tooltips, not as rows', async () => {
  const screen = await mountNav({ width: 18 });
  const header = document.querySelector('.room-nav-header-actions') as HTMLElement;
  await expect.element(screen.getByRole('link', { name: 'Message search' })).toBeVisible();

  expect(document.querySelector('.room-nav-actions')).toBeNull();
  expect(header.contains(screen.getByRole('button', { name: 'New…' }).element())).toBe(true);
  await userEvent.hover(screen.getByRole('link', { name: 'Message search' }));
  await expect.poll(() => document.querySelector('.tooltip')?.textContent).toBe('Message search');
});

test('a space header links its name to the lobby, with a small lock right after it', async () => {
  roomsFixture.rooms = [
    room({ room_id: '!root:example.org', name: 'Root', room_kind: 'space', join_rule: 'invite' }),
  ];
  visit('/space/!root%3Aexample.org', { spaceId: '!root:example.org' });
  const screen = await mountNav({ width: 18 });
  const title = screen.getByRole('link', { name: 'Root' });
  await expect.element(title).toBeVisible();
  const lock = document.querySelector('.room-nav-header .title-lock svg') as SVGElement;
  await expect.element(screen.getByRole('heading', { name: 'Root', exact: true })).toBeVisible();

  expect(title.element().getAttribute('href')).toMatch(/\/lobby$/);
  expect(lock.getBoundingClientRect().left).toBeGreaterThanOrEqual(
    title.element().getBoundingClientRect().right
  );
  expect(lock.getBoundingClientRect().width).toBe(14);
});

test('room rows are 2rem tall, like member rows', async () => {
  roomsFixture.rooms = [room({ room_id: '!a:example.org', name: 'General' })];
  await mountNav({ width: 18 });
  await expect.poll(() => document.querySelector('.room-list .room-row')).not.toBeNull();
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

  expect(
    (document.querySelector('.room-list .room-row') as HTMLElement).getBoundingClientRect().height
  ).toBe(2 * rem);
});

function showThreads(roomId: string, threads: Partial<SidebarThread>[]): void {
  const rows = threads.map((thread, index) => ({
    id: `$thread${String(index)}:example.org`,
    title: '',
    timestamp: 0,
    pinned: false,
    unread: false,
    ...thread,
  }));
  threadsFixture.sidebar = { rows: (id) => (id === roomId ? rows : []), discover: () => {} };
}

/** The colour of a row's name and the opacity of its glyph icon. */
function rowColours(name: string) {
  for (const row of document.querySelectorAll('.room-list .room-row')) {
    const label = row.querySelector('.room-name') ?? row.querySelector(':scope > span');
    const icon = row.querySelector('.room-avatar-icon.glyph') ?? row.querySelector(':scope > svg');
    if (label?.textContent !== name || !icon) continue;
    return {
      nameColour: getComputedStyle(label).color,
      iconOpacity: getComputedStyle(icon).opacity,
    };
  }
  throw new Error(`no row named ${name} with a glyph icon is rendered`);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`thread rows take the name colour and the icon opacity of room rows, read and unread (${scheme})`, async () => {
    await commands.emulateColorScheme(scheme);
    roomsFixture.rooms = [
      room({ room_id: '!read:example.org', name: 'Read room' }),
      room({ room_id: '!unread:example.org', name: 'Unread room', unread: 2 }),
    ];
    showThreads('!read:example.org', [
      { title: 'Read thread' },
      { title: 'Unread thread', unread: true },
    ]);
    await mountNav({ width: 18 });
    await expect.poll(() => document.querySelectorAll('.thread-row').length).toBe(2);

    expect(rowColours('Read thread')).toEqual(rowColours('Read room'));
    expect(rowColours('Unread thread')).toEqual(rowColours('Unread room'));
    expect(rowColours('Read room')).not.toEqual(rowColours('Unread room'));
  });
}

test('an open thread row keeps the colours of an open room row', async () => {
  const { setPreference } = await import('#lib/settings/preferences.svelte.js');
  setPreference('showHome', true);
  onTestFinished(() => {
    setPreference('showHome', false);
  });
  roomsFixture.rooms = [room({ room_id: '!a:example.org', name: 'General' })];
  showThreads('!a:example.org', [{ id: '$topic:example.org', title: 'Topic' }]);
  const roomPath = `/home/${encodeURIComponent('!a:example.org')}`;

  visit(roomPath);
  const roomOpen = await mountNav({ width: 18 });
  await expect.poll(() => document.querySelector('.room-row[aria-current="page"]')).not.toBeNull();
  const openRoom = rowColours('General');
  await roomOpen.unmount();

  visit(`${roomPath}?thread=${encodeURIComponent('$topic:example.org')}`);
  await mountNav({ width: 18 });
  await expect
    .poll(() => document.querySelector('.thread-row .room-row[aria-current="page"]'))
    .not.toBeNull();
  expect(rowColours('Topic')).toEqual(openRoom);
});

/** Two rooms of one name, each in a space of its own. */
function namesakes(name: string, spaces: [string, string]): RoomListItemView[] {
  return spaces.flatMap((space, index) => {
    const roomId = `!room${String(index)}:example.org`;
    return [
      room({
        room_id: `!space${String(index)}:example.org`,
        name: space,
        room_kind: 'space',
        space_children: [spaceChild({ room_id: roomId, via: ['example.org'] })],
      }),
      room({ room_id: roomId, name }),
    ];
  });
}

/** The name of the first row that shows a space, with its two parts. */
async function namesakeRow() {
  await expect.poll(() => document.querySelector('.room-list .room-space')).not.toBeNull();
  const space = document.querySelector('.room-list .room-space') as HTMLElement;
  const name = space.closest('.room-name') as HTMLElement;
  return { name, label: name.querySelector('bdi') as HTMLElement, space };
}

test('the space of a namesake follows the room name, smaller and dimmer', async () => {
  roomsFixture.rooms = namesakes('AI', ['Work', 'Play']);
  await mountNav({ width: 18 });
  const { name, label, space } = await namesakeRow();

  expect(name.textContent).toBe('AI\u00a0Work');
  expect(space.getBoundingClientRect().left).toBeGreaterThan(label.getBoundingClientRect().right);
  expect(space.getBoundingClientRect().bottom).toBeGreaterThan(label.getBoundingClientRect().top);
  expect(space.getBoundingClientRect().top).toBeLessThan(label.getBoundingClientRect().bottom);
  expect(Number.parseFloat(getComputedStyle(space).fontSize)).toBeLessThan(
    Number.parseFloat(getComputedStyle(label).fontSize)
  );
  expect(Number(getComputedStyle(space).opacity)).toBeLessThan(1);
});

test('a row too narrow cuts the space of a namesake, and the room name only after it', async () => {
  roomsFixture.rooms = namesakes('AI', ['A space with a name long enough to be cut', 'Play']);
  const narrow = await mountNav({ width: 12 });
  const cutSpace = await namesakeRow();

  expect(getComputedStyle(cutSpace.name).textOverflow).toBe('ellipsis');
  expect(cutSpace.label.getBoundingClientRect().right).toBeLessThanOrEqual(
    cutSpace.name.getBoundingClientRect().right
  );
  expect(cutSpace.space.getBoundingClientRect().right).toBeGreaterThan(
    cutSpace.name.getBoundingClientRect().right
  );
  await narrow.unmount();

  roomsFixture.rooms = namesakes('A room with a name long enough to be cut', ['Work', 'Play']);
  await mountNav({ width: 12 });
  const cutName = await namesakeRow();

  expect(cutName.label.getBoundingClientRect().left).toBe(
    cutName.name.getBoundingClientRect().left
  );
  expect(cutName.label.getBoundingClientRect().right).toBeGreaterThan(
    cutName.name.getBoundingClientRect().right
  );
  expect(cutName.space.getBoundingClientRect().left).toBeGreaterThanOrEqual(
    cutName.name.getBoundingClientRect().right
  );
});

const PRESENT = '2026-12-16T15:30:00Z';

/** Home with the periods of its rooms marked, at `PRESENT` on a calendar in UTC whose weeks begin on Monday. */
function markHomePeriods(): void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(PRESENT));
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

/** Rooms from the most recent: one every twenty minutes back from `PRESENT`, then some from years ago. */
function roomsOverTime(count: number): void {
  roomsFixture.rooms = Array.from({ length: count }, (_, index) => {
    const { latest_event: latest, ...summary } = room({
      room_id: `!r${String(index)}:example.org`,
      name: `Room ${String(index)}`,
    });
    const timestamp =
      index < 600
        ? Date.parse(PRESENT) - index * 20 * 60_000
        : Date.parse('2019-01-01T00:00:00Z') - index;
    return { ...summary, latest_event: latest && { ...latest, timestamp } };
  });
}

const periodMarks = () => [...document.querySelectorAll<HTMLElement>('.room-list .time-separator')];
const markNames = () => periodMarks().map((mark) => mark.textContent.trim());

test('a long list of Home marks its periods between its rooms, and still mounts only the rows near the viewport', async () => {
  markHomePeriods();
  roomsOverTime(1000);
  await mountNav({ height: 400 });
  const scroller = document.querySelector<HTMLElement>('.room-nav-content');
  if (!scroller) throw new Error('the room list scroller is not rendered');
  const rows = () => document.querySelectorAll('.room-list .room-row-wrap');

  await expect.poll(markNames).toEqual(['Last hour', 'Today']);
  expect(rows().length).toBeLessThan(100);
  expect(document.querySelector('[aria-posinset="1"]')?.getAttribute('aria-setsize')).toBe('1000');
  const [, today] = periodMarks();
  const above = today.parentElement?.previousElementSibling as HTMLElement;
  const below = today.nextElementSibling as HTMLElement;
  const list = today.closest('.room-list') as HTMLElement;

  expect(above.textContent).toContain('Room 2');
  expect(below.textContent).toContain('Room 3');
  expect(today.getBoundingClientRect().top).toBeCloseTo(above.getBoundingClientRect().bottom, 0);
  expect(today.getBoundingClientRect().bottom).toBeCloseTo(below.getBoundingClientRect().top, 0);
  expect(today.getBoundingClientRect().left).toBe(list.getBoundingClientRect().left);
  expect(today.getBoundingClientRect().width).toBe(list.getBoundingClientRect().width);
  expect(today.getBoundingClientRect().height).toBeLessThan(below.getBoundingClientRect().height);
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });

  // Yesterday begins at the 48th room.
  scroller.scrollTop = 44 * 32;
  await expect.poll(markNames).toContain('Yesterday');
  const yesterday = periodMarks().find((mark) => mark.textContent.trim() === 'Yesterday');
  expect(yesterday?.nextElementSibling?.textContent).toContain('Room 47');
  expect(rows().length).toBeLessThan(100);

  scroller.scrollTop = scroller.scrollHeight;
  await expect.poll(() => document.body.textContent).toContain('Room 999');
  expect(rows().length).toBeLessThan(100);
  expect(markNames()).toEqual([]);
});

test('the keys that walk the list of Home pass its period marks, down to its last room', async () => {
  markHomePeriods();
  roomsOverTime(1000);
  await mountShortNav();
  await expect.poll(markNames).toEqual(['Last hour', 'Today']);

  document.querySelector<HTMLElement>('.room-row')?.focus();
  for (let step = 0; step < 5; step++) {
    await userEvent.keyboard('{ArrowDown}');
    await expect
      .poll(() => document.activeElement?.getAttribute('aria-posinset'))
      .toBe(String(step + 2));
  }
  expect(document.activeElement?.textContent).toContain('Room 5');

  await userEvent.keyboard('{End}');

  await expect.poll(() => document.activeElement?.getAttribute('aria-posinset')).toBe('1000');
});

test('a period mark reads as a divider: a small dimmed name, then a line up to the edge of the list', async () => {
  markHomePeriods();
  roomsOverTime(3);
  await mountNav({ width: 18 });
  await expect.poll(markNames).toEqual(['Last hour']);
  const [mark] = periodMarks();
  const name = mark.querySelector('span') as HTMLElement;
  const roomName = document.querySelector('.room-list .room-row .room-name') as HTMLElement;
  const avatar = document.querySelector('.room-list .room-row .room-avatar') as HTMLElement;
  const line = getComputedStyle(mark, '::after');

  expect(Number.parseFloat(getComputedStyle(name).fontSize)).toBeLessThan(
    Number.parseFloat(getComputedStyle(roomName).fontSize)
  );
  expect(Number(getComputedStyle(name).opacity)).toBeLessThan(1);
  expect(name.getBoundingClientRect().left).toBe(avatar.getBoundingClientRect().left);
  expect(line.borderTopStyle).toBe('solid');
  expect(Number.parseFloat(line.width)).toBeGreaterThan(mark.getBoundingClientRect().width / 2);
  expect(mark.querySelector('svg, button')).toBeNull();
});

/** Folds hide every room for one test, whose sections list what `sections` gives them. */
function foldsHideAllRooms(sections: Record<string, Partial<RoomSectionView>> = {}): void {
  const listed = roomsFixture.section;
  roomsFixture.section = (key) => ({ ...listed(key), ...sections[key] });
  setPreference('foldHidesAllRooms', true);
  onTestFinished(() => {
    roomsFixture.section = listed;
    setPreference('foldHidesAllRooms', false);
    localStorage.removeItem('sable-closed-room-sections');
  });
}

const unreadRoom = (roomId: string, name: string, unread: number) =>
  room({ room_id: roomId, name, unread, notifying: unread });

const rowWrap = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('.room-list .room-row-wrap')].find((wrap) =>
    wrap.querySelector('.room-name')?.textContent.includes(name)
  );

function box(element: Element | null | undefined): DOMRect {
  if (!element) throw new Error('the element is not rendered');
  return element.getBoundingClientRect();
}

test('a folded "Favourites" group draws none of its rooms, and its heading carries their unread in the column of the room badges', async () => {
  foldsHideAllRooms({
    home: { favourites: ['!starred:example.org'], rooms: ['!busy:example.org'] },
  });
  roomsFixture.rooms = [
    unreadRoom('!starred:example.org', 'Starred', 4),
    unreadRoom('!busy:example.org', 'Busy', 2),
  ];
  const screen = await mountNav({ width: 18 });
  const favourites = screen.getByRole('treeitem', { name: /^Favourites/ });
  await expect.element(screen.getByText('Starred')).toBeVisible();
  expect(favourites.element().querySelector('.unread-badge')).toBeNull();

  await userEvent.click(favourites);

  await expect.element(favourites).toHaveAttribute('aria-expanded', 'false');
  expect(rowWrap('Starred')?.checkVisibility()).toBe(false);
  expect(rowWrap('Busy')?.checkVisibility()).toBe(true);
  const heading = favourites.element();
  const badge = heading.querySelector('.unread-badge');
  const rowBadge = rowWrap('Busy')?.querySelector('.unread-badge');
  expect(badge?.textContent).toBe('4');
  expect(box(badge).right).toBeCloseTo(box(rowBadge).right, 0);
  expect(box(badge).width).toBe(box(rowBadge).width);
  expect((box(badge).top + box(badge).bottom) / 2).toBeCloseTo(
    (box(heading).top + box(heading).bottom) / 2,
    0
  );
  expect(box(heading).height).toBe(
    box(screen.getByRole('treeitem', { name: 'Rooms' }).element()).height
  );
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });

  heading.focus();
  await userEvent.keyboard('{ArrowDown}');
  await expect.element(screen.getByRole('treeitem', { name: 'Rooms' })).toHaveFocus();

  await userEvent.click(favourites);

  await expect.element(screen.getByText('Starred')).toBeVisible();
  expect(heading.querySelector('.unread-badge')).toBeNull();
});

test('a folded category of a space draws nothing of what it holds, and its heading carries the unread of it all', async () => {
  const child = (roomId: string) => spaceChild({ room_id: roomId, via: ['example.org'] });
  const category = (roomId: string, name: string, children: string[]) =>
    room({ room_id: roomId, name, room_kind: 'space', space_children: children.map(child) });
  const node = (roomId: string, depth: number) =>
    ({ kind: 'room', room_id: roomId, key: `${roomId}@${String(depth)}`, depth }) as const;
  foldsHideAllRooms({
    '!root:example.org': {
      rooms: [],
      subspaces: [
        {
          kind: 'category',
          room_id: '!team:example.org',
          key: '!team:example.org@0',
          depth: 0,
          children: [node('!open:example.org', 1), node('!loud:example.org', 1)],
        },
        {
          kind: 'category',
          room_id: '!other:example.org',
          key: '!other:example.org@0',
          depth: 0,
          children: [node('!calm:example.org', 1)],
        },
      ],
    },
  });
  roomsFixture.rooms = [
    category('!root:example.org', 'Root', ['!team:example.org', '!other:example.org']),
    category('!team:example.org', 'Team', ['!open:example.org', '!loud:example.org']),
    room({ room_id: '!open:example.org', name: 'Open' }),
    unreadRoom('!loud:example.org', 'Loud', 4),
    category('!other:example.org', 'Other', ['!calm:example.org']),
    unreadRoom('!calm:example.org', 'Calm', 1),
  ];
  const openPath = `/space/${encodeURIComponent('!root:example.org')}/${encodeURIComponent('!open:example.org')}`;
  visit(openPath, { spaceId: '!root:example.org' });
  const screen = await mountNav({ width: 18 });
  const team = screen.getByRole('treeitem', { name: /^Team/ });
  await expect.poll(() => document.querySelector('.room-row[aria-current="page"]')).not.toBeNull();

  await userEvent.click(team);

  await expect.element(team).toHaveAttribute('aria-expanded', 'false');
  expect(rowWrap('Open')).toBeUndefined();
  expect(rowWrap('Loud')).toBeUndefined();
  const badge = team.element().querySelector('.unread-badge');
  const rowBadge = rowWrap('Calm')?.querySelector('.unread-badge');
  expect(badge?.textContent).toBe('4');
  expect(box(badge).right).toBeCloseTo(box(rowBadge).right, 0);
  expect((box(badge).top + box(badge).bottom) / 2).toBeCloseTo(
    (box(team.element()).top + box(team.element()).bottom) / 2,
    0
  );
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });

  team.element().focus();
  await userEvent.keyboard('{ArrowDown}');
  await expect.element(screen.getByRole('treeitem', { name: 'Other' })).toHaveFocus();
});
