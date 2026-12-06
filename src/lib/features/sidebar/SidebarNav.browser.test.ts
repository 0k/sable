import CircleIcon from 'phosphor-svelte/lib/CircleIcon';
import { beforeEach, expect, test, vi } from 'vitest';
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
