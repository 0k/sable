import { expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import type { RoomListItemView } from '#src/generated/protocol';

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({
    rooms: [],
    quietRoomIds: new Set(),
    section: () => undefined,
    byId: () => undefined,
  }),
}));

import { core } from '#lib/core/__mocks__/context.js';
import { roomUnread } from '#lib/rooms/unread.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import { roomView } from '#lib/test-support/room-views.js';
import TooltipProvider from '#lib/ui/primitives/TooltipProvider.svelte';

import NavigationRail from './NavigationRail.svelte';

function space(roomId: string, name: string): RoomListItemView {
  return roomView({ room_id: roomId, name, room_kind: 'space' });
}

/** The settings of the rail entries above the spaces, put back once the test is over. */
function railShows(entries: { home: boolean; unspaced: boolean; direct: boolean }): void {
  setPreference('showHome', entries.home);
  setPreference('showUnspaced', entries.unspaced);
  setPreference('showDirect', entries.direct);
  onTestFinished(() => {
    setPreference('showHome', false);
    setPreference('showUnspaced', true);
    setPreference('showDirect', true);
  });
}

test('a closed folder shows its icon', async () => {
  const canvas = new OffscreenCanvas(96, 96);
  canvas.getContext('2d')?.fillRect(0, 0, 96, 96);
  const png = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
  vi.spyOn(core.media, 'fetchMedia').mockResolvedValue(png);

  await render(
    NavigationRail,
    {
      spaces: [space('!a:example.org', 'Alpha'), space('!b:example.org', 'Beta')],
      unreadFor: roomUnread,
      layout: [
        {
          kind: 'folder',
          id: 'f',
          name: 'Work',
          icon: 'mxc://example.org/folder',
          content: ['!a:example.org', '!b:example.org'],
        },
      ],
    },
    { wrapper: TooltipProvider }
  );

  const folder = page.getByRole('treeitem', { name: 'Folder Work' });
  await expect.element(folder).toBeInTheDocument();
  await expect
    .poll(() => folder.element().querySelector('img')?.getBoundingClientRect().height ?? 0)
    .toBeGreaterThan(0);
});

test('the rail is 3.125rem wide, its icons 0.375rem apart, the current mark clear of its icon', async () => {
  await page.viewport(1280, 800);
  await render(
    NavigationRail,
    {
      pathname: '/space/!a%3Aexample.org',
      spaces: [space('!a:example.org', 'Alpha'), space('!b:example.org', 'Beta')],
      unreadFor: roomUnread,
    },
    { wrapper: TooltipProvider }
  );
  const alpha = page.getByRole('treeitem', { name: 'Alpha' });
  await expect.element(alpha).toHaveAttribute('aria-current', 'page');
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const rail = (document.querySelector('.rail') as HTMLElement).getBoundingClientRect();
  const [first, second] = [alpha, page.getByRole('treeitem', { name: 'Beta' })].map((item) =>
    item.element().getBoundingClientRect()
  );

  expect(rail.width).toBe(3.125 * rem);
  expect(second.top - first.bottom).toBe(0.375 * rem);

  // The mark sits at the rail edge; as current it widens, and must still clear the icon.
  const mark = getComputedStyle(alpha.element(), '::before');
  const left = first.left + Number.parseFloat(mark.left);
  const right = left + Number.parseFloat(mark.width) * new DOMMatrix(mark.transform).a;
  expect(left).toBeGreaterThanOrEqual(rail.left - 1);
  expect(right).toBeLessThan(first.left);
});

test('the Home tab shows its unread badge where the tab below shows its own', async () => {
  railShows({ home: true, unspaced: true, direct: true });
  await page.viewport(1280, 800);
  await render(
    NavigationRail,
    {
      spaces: [],
      unreadFor: roomUnread,
      homeUnread: { unread: 3, highlight: 0 },
      unspacedUnread: { unread: 3, highlight: 0 },
    },
    { wrapper: TooltipProvider }
  );
  const home = page.getByRole('treeitem', { name: 'Home', exact: true });
  const unspaced = page.getByRole('treeitem', { name: 'Rooms outside spaces', exact: true });
  await expect.element(home).toBeInTheDocument();
  await Promise.all(document.getAnimations().map((animation) => animation.finished));

  /** Where the badge of a tab sits in it, and how it is drawn. */
  const badgeOf = (tab: typeof home) => {
    const badge = tab.element().querySelector('.unread-badge');
    if (badge === null) return null;
    const [own, box] = [badge.getBoundingClientRect(), tab.element().getBoundingClientRect()];
    const { backgroundColor, color, fontSize } = getComputedStyle(badge);
    return {
      count: badge.querySelector('[aria-hidden="true"]')?.textContent,
      left: own.left - box.left,
      top: own.top - box.top,
      width: own.width,
      height: own.height,
      backgroundColor,
      color,
      fontSize,
    };
  };

  expect(badgeOf(home)).toEqual(badgeOf(unspaced));
  expect(badgeOf(home)).toMatchObject({ count: '3' });
  expect(badgeOf(home)?.width).toBeGreaterThan(0);
});

test('Home is the only tab above the separator once the two other entries are off', async () => {
  railShows({ home: true, unspaced: false, direct: false });
  await page.viewport(1280, 800);
  await render(
    NavigationRail,
    {
      pathname: '/home',
      spaces: [space('!a:example.org', 'Alpha'), space('!b:example.org', 'Beta')],
      unreadFor: roomUnread,
      homeUnread: { unread: 3, highlight: 0 },
    },
    { wrapper: TooltipProvider }
  );
  const home = page.getByRole('treeitem', { name: 'Home', exact: true });
  await expect.element(home).toHaveAttribute('aria-current', 'page');
  const separator = (
    document.querySelector('.rail-separator') as HTMLElement
  ).getBoundingClientRect();
  const above = page
    .getByRole('treeitem')
    .elements()
    .filter((tab) => tab.getBoundingClientRect().bottom <= separator.top);

  expect(above.map((tab) => tab.getAttribute('aria-label'))).toEqual(['Home']);
  expect(separator.height).toBeGreaterThan(0);
  expect(
    page.getByRole('treeitem', { name: 'Alpha' }).element().getBoundingClientRect().top
  ).toBeGreaterThanOrEqual(separator.bottom);
});
