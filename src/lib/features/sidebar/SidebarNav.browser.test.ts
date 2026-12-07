import CircleIcon from 'phosphor-svelte/lib/CircleIcon';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));
vi.mock('#lib/core/context.js', () => import('#lib/core/__mocks__/context.js'));
vi.mock('#lib/features/call/call-session.svelte.js', () => ({
  useCallSession: () => ({ active: false, roomId: null }),
}));
vi.mock('#lib/spaces/sidebar-layout.svelte.js', () => ({
  useSpaceSidebar: () => ({ items: [], openFolders: new Set() }),
}));
vi.mock('#lib/rooms/presence.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/presence.svelte.js')>()),
  usePresenceStore: () => ({ get: () => null, peek: () => null }),
}));

import { core } from '#lib/core/__mocks__/context.js';
import { visit } from '#lib/test-support/app-state.js';
import Harness from './SidebarNavHarness.test.svelte';

beforeEach(async () => {
  Object.assign(core, { accounts: [], deviceList: [], verification: null });
  visit('/inbox');
  localStorage.clear();
  await page.viewport(1280, 800);
});

function quickToolsPlace(): 'bottom bar' | 'rail' | 'none' {
  if (document.querySelector('.desktop-tools')) return 'bottom bar';
  if (document.querySelector('.compact-tools')) return 'rail';
  return 'none';
}

test('the quick tools move to the rail while the bottom bar does not fit', async () => {
  const pendingAlert = {
    priority: { level: 'update' as const, icon: CircleIcon },
    progress: undefined,
    dismiss: () => {},
  };
  // A theme with larger tools: the compact default bar fits down to the collapse width.
  const theme = document.head.appendChild(document.createElement('style'));
  theme.textContent =
    '.sidebar .desktop-tools .desktop-tool { width: 2.625rem; height: 2.625rem; }';
  onTestFinished(() => {
    theme.remove();
  });
  const screen = await render(Harness, {
    core,
    alerts: [pendingAlert],
  });
  const handle = screen.getByRole('slider', { name: 'Resize rooms' });
  await expect.element(handle).toHaveAttribute('aria-valuenow', '18');
  expect(quickToolsPlace()).toBe('bottom bar');

  handle.element().focus();
  await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');

  await expect.element(handle).toHaveAttribute('aria-valuenow', '9.5');
  await expect.poll(quickToolsPlace).toBe('rail');
  await expect.element(screen.getByRole('link', { name: 'Inbox' })).toBeVisible();

  await userEvent.keyboard('{ArrowRight}{ArrowRight}');

  await expect.element(handle).toHaveAttribute('aria-valuenow', '19.5');
  await expect.poll(quickToolsPlace).toBe('bottom bar');
});

test('the bottom bar is a compact row of unoutlined buttons', async () => {
  const screen = await render(Harness, { core });
  await expect.element(screen.getByRole('link', { name: 'Inbox' })).toBeVisible();
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const bar = document.querySelector('.desktop-tools') as HTMLElement;

  expect(bar.getBoundingClientRect().height).toBe(2.5 * rem);
  const tools = [...bar.querySelectorAll<HTMLElement>('.desktop-tool')];
  expect(tools.length).toBeGreaterThanOrEqual(4);
  for (const tool of tools) {
    const box = tool.getBoundingClientRect();
    expect([box.width, box.height]).toEqual([2 * rem, 2 * rem]);
    expect(getComputedStyle(tool).borderTopColor).toBe('rgba(0, 0, 0, 0)');
  }
});

test('a bottom bar button only changes its background on hover, without moving', async () => {
  const screen = await render(Harness, { core });
  const inbox = screen.getByRole('link', { name: 'Inbox' });
  await expect.element(inbox).toBeVisible();
  const resting = getComputedStyle(inbox.element()).backgroundColor;

  await userEvent.hover(inbox);

  await expect.poll(() => getComputedStyle(inbox.element()).backgroundColor).not.toBe(resting);
  expect(getComputedStyle(inbox.element()).transform).toBe('none');
});

test('the bottom bar spaces its buttons like the room header', async () => {
  const screen = await render(Harness, { core });
  await expect.element(screen.getByRole('link', { name: 'Inbox' })).toBeVisible();

  expect(
    getComputedStyle(document.querySelector('.desktop-tool-actions') as HTMLElement).columnGap
  ).toBe('6px');
});

test('the account menu opens right above the account button', async () => {
  const screen = await render(Harness, { core });
  const account = screen.getByRole('button', { name: 'Switch account' });
  await account.click();
  const menu = screen.getByRole('menu');
  await expect.element(menu).toBeVisible();

  const gap =
    account.element().getBoundingClientRect().top - menu.element().getBoundingClientRect().bottom;
  expect(gap).toBeLessThanOrEqual(4);
});
