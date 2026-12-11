// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));

import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';
import RailDisplayMenu from './RailDisplayMenu.svelte';

const initial = preferences.showUnreadCounts;

afterEach(() => {
  setPreference('showUnreadCounts', initial);
  setPreference('showHome', false);
  setPreference('showUnspaced', true);
  setPreference('showDirect', true);
});

function openMenu(): void {
  render(RailDisplayMenu, { props: { open: true, anchor: null, foldersOpen: false } });
}

test('display options are independent checkbox toggles', async () => {
  const user = userEvent.setup();
  openMenu();

  const toggles = await screen.findAllByRole('menuitemcheckbox');
  expect(toggles).toHaveLength(7);
  expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument();

  const unread = screen.getByRole('menuitemcheckbox', { name: 'Show counts on quiet rooms' });
  expect(unread).toHaveAttribute('aria-checked', String(initial));
  await user.click(unread);

  expect(preferences.showUnreadCounts).toBe(!initial);
  expect(unread).toHaveAttribute('aria-checked', String(!initial));
});

test('the switches of the two other rail entries follow the one of Home', async () => {
  openMenu();

  const toggles = await screen.findAllByRole('menuitemcheckbox');
  expect(toggles.map((toggle) => toggle.textContent.replace('✓', '').trim())).toEqual([
    'Show counts on quiet rooms',
    'Show counts on quiet direct messages',
    'Show counts on mentions',
    'Show Home with all rooms',
    'Show Rooms outside spaces',
    'Show Direct messages',
    'Fill transparent room icons',
  ]);
});

test.each([
  ['Show Rooms outside spaces', 'showUnspaced'],
  ['Show Direct messages', 'showDirect'],
] as const)('"%s" turns %s off while Home is shown', async (name, key) => {
  const user = userEvent.setup();
  setPreference('showHome', true);
  openMenu();

  const toggle = await screen.findByRole('menuitemcheckbox', { name });
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(toggle).not.toHaveAttribute('aria-disabled', 'true');
  await user.click(toggle);

  expect(preferences[key]).toBe(false);
  expect(toggle).toHaveAttribute('aria-checked', 'false');
});

test.each([
  ['Show Rooms outside spaces', 'showUnspaced'],
  ['Show Direct messages', 'showDirect'],
] as const)('"%s" is unavailable while Home is off', async (name, key) => {
  const user = userEvent.setup();
  openMenu();

  const toggle = await screen.findByRole('menuitemcheckbox', { name });
  expect(toggle).toHaveAttribute('aria-disabled', 'true');
  await user.click(toggle);

  expect(preferences[key]).toBe(true);
  expect(
    screen.getByRole('menuitemcheckbox', { name: 'Show Home with all rooms' })
  ).not.toHaveAttribute('aria-disabled', 'true');
});
