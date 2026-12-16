// @vitest-environment happy-dom

import { flushSync } from 'svelte';
import { beforeEach, expect, test, vi } from 'vitest';

import * as router from './page-redirect-router.test.svelte.js';

vi.mock('$app/navigation', () => ({ goto: router.goto }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => `/${path}` }));
vi.mock('$app/state', () => ({ page: router.page }));

import { redirectPage } from './page-redirect.svelte.js';

const SIDEBAR = { settings: { section: 'sidebar' } };

beforeEach(() => {
  // Ends the watch a previous test left on its settings.
  router.show('/');
  flushSync();
  router.reset();
});

test('a page with no settings over it is redirected in place of its entry', async () => {
  router.show('/rooms', { overlay: 1 });

  await redirectPage('/home');

  expect(router.goto.mock.calls).toEqual([['/home', { replace: true }]]);
});

test('settings open over a page stay open over the page it is sent to', async () => {
  const state = { overlay: 1, settings: { section: 'sidebar' } };
  router.show('/rooms/!room?event=$first', state);

  await redirectPage('/home/!room?event=$first');

  expect(router.goto.mock.calls).toEqual([
    ['/home/!room?event=$first', { replace: true, reset: false, state }],
    ['/settings/sidebar', { shallow: true, replace: true, state }],
  ]);
});

test('the settings get back the address of the row they were opened on', async () => {
  router.show('/direct', { settings: { section: 'sidebar', focus: 'show direct' } });

  await redirectPage('/home');

  expect(router.goto.mock.calls.at(-1)?.[0]).toBe('/settings/sidebar?focus=show%20direct');
});

test('settings closed while the page was on its way are not opened again', async () => {
  router.show('/rooms', SIDEBAR);
  router.goto.mockImplementationOnce(() => {
    router.returnTo('/rooms');
    return Promise.resolve();
  });

  await redirectPage('/home');

  expect(router.goto).toHaveBeenCalledTimes(1);
});

test('of two redirects under way, the last one puts the settings back', async () => {
  router.show('/home', SIDEBAR);
  const land = router.holdNextNavigation();

  const first = redirectPage('/rooms');
  const second = redirectPage('/home');
  land();
  await Promise.all([first, second]);

  const paths = router.goto.mock.calls.map(([path]) => path);
  expect(paths.filter((path) => path === '/settings/sidebar')).toHaveLength(1);
  expect(paths.indexOf('/settings/sidebar')).toBeGreaterThan(paths.indexOf('/home'));
});

test('closing the settings gives the entry under them the address of the page shown', async () => {
  router.show('/home', SIDEBAR);
  await redirectPage('/rooms');
  router.goto.mockClear();

  router.returnTo('/home');
  flushSync();

  expect(router.goto.mock.calls).toEqual([['/rooms', { replace: true, reset: false, state: {} }]]);
});

test('the entry under the settings keeps its address when it is the one of the page shown', async () => {
  router.show('/home', SIDEBAR);
  await redirectPage('/rooms');
  await redirectPage('/home');
  router.goto.mockClear();

  router.returnTo('/home');
  flushSync();

  expect(router.goto).not.toHaveBeenCalled();
});

test('the entry gets that address after the settings showed another of their pages too', async () => {
  router.show('/home', SIDEBAR);
  await redirectPage('/rooms');
  router.goto.mockClear();

  router.returnTo('/rooms', { settings: { section: 'appearance' } });
  flushSync();
  expect(router.goto).not.toHaveBeenCalled();

  router.returnTo('/home');
  flushSync();
  expect(router.goto.mock.calls).toEqual([['/rooms', { replace: true, reset: false, state: {} }]]);
});

test('a page navigated to from the settings keeps the address it was given', async () => {
  router.show('/home', SIDEBAR);
  await redirectPage('/rooms');
  router.goto.mockClear();

  router.show('/space/!space');
  flushSync();
  router.returnTo('/home');
  flushSync();

  expect(router.goto).not.toHaveBeenCalled();
});

test('settings left for another page and come back to still give the entry that address', async () => {
  router.show('/home', SIDEBAR);
  await redirectPage('/rooms');
  router.show('/space/!space');
  flushSync();
  router.show('/rooms', SIDEBAR);
  flushSync();
  router.goto.mockClear();

  router.returnTo('/home');
  flushSync();

  expect(router.goto.mock.calls).toEqual([['/rooms', { replace: true, reset: false, state: {} }]]);
});

test('settings opened over another page leave the entries of that page alone', async () => {
  router.show('/home', SIDEBAR);
  await redirectPage('/rooms');
  router.show('/space/!space', SIDEBAR);
  flushSync();
  router.goto.mockClear();

  router.returnTo('/space/!space?thread=$first');
  flushSync();

  expect(router.goto).not.toHaveBeenCalled();
});

test('once the settings closed, the page keeps the address it moves to', async () => {
  router.show('/home', SIDEBAR);
  await redirectPage('/rooms');
  router.returnTo('/rooms');
  flushSync();
  router.goto.mockClear();

  router.returnTo('/rooms#top');
  flushSync();

  expect(router.goto).not.toHaveBeenCalled();
});
