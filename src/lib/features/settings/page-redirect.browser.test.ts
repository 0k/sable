import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { page as screen, userEvent } from 'vitest/browser';

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});

import { core } from '#lib/core/__mocks__/context.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';

import { startApp, visit } from './page-redirect-app.test.svelte.js';

const runner = `${location.pathname}${location.search}`;
const viewport = { width: window.innerWidth, height: window.innerHeight };

beforeAll(async () => {
  Object.assign(core, { session: { user_id: '@me:example.org' }, encryption: null });
  core.commands = core;
  // Wide enough for the layout in which the settings open over the page.
  await screen.viewport(1280, 900);
  await startApp();
});

afterEach(async () => {
  // Off the lists first: their layouts redirect as these settings change.
  await visit('/inbox');
  setPreference('showHome', false);
  setPreference('showUnspaced', true);
  setPreference('showDirect', true);
  localStorage.removeItem('sable-preferences');
});

afterAll(async () => {
  await visit(runner, true);
  await screen.viewport(viewport.width, viewport.height);
});

// The open settings hide the page behind them from assistive technology.
const listBehind = (name: string) =>
  screen.getByRole('heading', { level: 1, name, includeHidden: true });
const reportedAddress = () =>
  screen.getByRole('status', { name: 'Address', includeHidden: true }).element().textContent;
const browserAddress = () => `${location.pathname}${location.search}`;

/** Opens the settings from the page at `path`, itself reached from the inbox. */
async function openSettingsOver(path: string): Promise<Element> {
  await visit('/inbox');
  await visit(path);
  await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
  await expect.element(screen.getByRole('region', { name: 'Sidebar' })).toBeVisible();
  return screen.getByRole('dialog').element();
}

/** The part of the settings that scrolls the rows. */
function scrollerOf(row: Element): HTMLElement {
  let node = row.parentElement;
  while (node !== null && !/auto|scroll/.test(getComputedStyle(node).overflowY)) {
    node = node.parentElement;
  }
  if (node === null) throw new Error('nothing scrolls the settings');
  return node;
}

async function flip(name: string): Promise<Element> {
  const toggle = screen.getByRole('switch', { name });
  const element = toggle.element();
  await userEvent.click(toggle);
  return element;
}

/** The settings are the ones opened, as they were, and the list behind them is `name` at `path`. */
async function expectSettingsKeptOver(
  settings: Element,
  toggle: Element,
  name: string,
  path: string
): Promise<Element> {
  await expect.element(listBehind(name)).toBeVisible();
  await expect.poll(reportedAddress).toBe(path);
  expect(screen.getByRole('dialog').element()).toBe(settings);
  await expect.poll(browserAddress).toBe('/settings/sidebar');
  await expect.element(screen.getByRole('region', { name: 'Sidebar' })).toBeVisible();
  expect(document.activeElement).toBe(toggle);
  return listBehind(name).element();
}

/** One closing shows `list`, the page seen behind the settings, at `path`. */
async function expectClosedOnto(list: Element, path: string): Promise<void> {
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  await expect.poll(browserAddress).toBe(path);
  await expect.poll(reportedAddress).toBe(path);
  // Not left and come back to: the page is the one that was behind the settings.
  expect(screen.getByRole('heading', { level: 1 }).element()).toBe(list);
}

async function expectBackToInbox(): Promise<void> {
  history.back();
  await expect.element(screen.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
  expect(browserAddress()).toBe('/inbox');
}

test('turning Home on leaves the settings open over the rooms outside spaces, which become Home', async () => {
  setPreference('showUnspaced', false);
  const settings = await openSettingsOver('/rooms');
  const entries = history.length;

  const toggle = await flip('Show Home with all rooms');

  const home = await expectSettingsKeptOver(settings, toggle, 'Home', '/home');
  expect(history.length).toBe(entries);

  await userEvent.keyboard('{Escape}');

  await expectClosedOnto(home, '/home');
  await expectBackToInbox();
});

test('hiding the rooms outside spaces leaves the settings open over a room of theirs, which moves to Home', async () => {
  setPreference('showHome', true);
  const settings = await openSettingsOver('/rooms/!general%3Aexample.org?event=%24first');

  const toggle = await flip('Show Rooms outside spaces');

  const inHome = '/home/!general%3Aexample.org?event=%24first';
  const home = await expectSettingsKeptOver(settings, toggle, 'Home', inHome);
  await expect
    .element(
      screen.getByRole('heading', { level: 2, name: '!general:example.org', includeHidden: true })
    )
    .toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: 'Close', exact: true }));

  await expectClosedOnto(home, inHome);
  await expectBackToInbox();
});

test('settings left for another page and come back to still close onto Home, at its address', async () => {
  setPreference('showHome', true);
  const settings = await openSettingsOver('/direct');
  const toggle = await flip('Show Direct messages');
  await expectSettingsKeptOver(settings, toggle, 'Home', '/home');

  await visit('/rooms');
  history.back();
  await expect.element(screen.getByRole('region', { name: 'Sidebar' })).toBeVisible();
  await expect.element(listBehind('Home')).toBeVisible();
  const home = listBehind('Home').element();
  history.back();

  await expectClosedOnto(home, '/home');
  await expectBackToInbox();
});

test('hiding the direct messages leaves the settings open over their list, which becomes Home', async () => {
  setPreference('showHome', true);
  const settings = await openSettingsOver('/direct');
  const scrolled = scrollerOf(
    screen.getByRole('switch', { name: 'Show Direct messages' }).element()
  );
  scrolled.scrollTop = 16;
  expect(scrolled.scrollTop).toBe(16);

  const toggle = await flip('Show Direct messages');

  const home = await expectSettingsKeptOver(settings, toggle, 'Home', '/home');
  expect(scrolled.scrollTop).toBe(16);

  history.back();

  await expectClosedOnto(home, '/home');
  await expectBackToInbox();

  // Each of the two entries is still there: the page, then the settings over it.
  history.forward();
  await expect.element(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  expect(browserAddress()).toBe('/home');
  history.forward();
  await expect.element(screen.getByRole('region', { name: 'Sidebar' })).toBeVisible();
  await expect.element(listBehind('Home')).toBeVisible();
  expect(browserAddress()).toBe('/settings/sidebar');
});

test('turning Home off leaves the settings open over Home, which becomes the rooms outside spaces', async () => {
  setPreference('showHome', true);
  const settings = await openSettingsOver('/home');
  const entries = history.length;

  const toggle = await flip('Show Home with all rooms');

  const rooms = await expectSettingsKeptOver(settings, toggle, 'Rooms outside spaces', '/rooms');
  expect(history.length).toBe(entries);

  await userEvent.click(screen.getByRole('button', { name: 'Close', exact: true }));

  await expectClosedOnto(rooms, '/rooms');
  await expectBackToInbox();
});

test('turning Home off then on leaves the settings open over each list in turn', async () => {
  setPreference('showHome', true);
  setPreference('showUnspaced', false);
  const settings = await openSettingsOver('/home');

  const toggle = await flip('Show Home with all rooms');
  await expectSettingsKeptOver(settings, toggle, 'Rooms outside spaces', '/rooms');
  await flip('Show Home with all rooms');
  const home = await expectSettingsKeptOver(settings, toggle, 'Home', '/home');

  await userEvent.keyboard('{Escape}');

  await expectClosedOnto(home, '/home');
  await expectBackToInbox();
});
