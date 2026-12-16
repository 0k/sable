import { afterEach, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));

import SettingsCategorySections from '#lib/features/settings/SettingsCategorySections.svelte';
import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';
import { settingsCategories } from '#lib/settings/registry.js';

afterEach(() => {
  setPreference('showHome', false);
  setPreference('showUnspaced', true);
  setPreference('showDirect', true);
  setPreference('groupFavouritesInHome', true);
  setPreference('showHomeRoomsHeading', true);
  setPreference('showHomeSort', true);
  setPreference('showHomeTimeSeparators', false);
  setPreference('leaveLoweredRoomsOutOfHome', false);
  setPreference('foldHidesAllRooms', false);
  localStorage.removeItem('sable-preferences');
});

test.each([
  ['Show Rooms outside spaces', 'showUnspaced'],
  ['Show Direct messages', 'showDirect'],
] as const)('"%s" is offered once Home is shown, and says so until then', async (name, key) => {
  const category = settingsCategories.find((entry) => entry.id === 'sidebar');
  if (!category) throw new Error('the sidebar category is missing');
  const screen = await render(SettingsCategorySections, { category });
  const row = screen.getByRole('listitem').filter({ hasText: name });
  const toggle = screen.getByRole('switch', { name });

  await expect.element(toggle).toBeDisabled();
  await expect.element(row.getByText('Needs “Show Home with all rooms”')).toBeVisible();

  await userEvent.click(screen.getByRole('switch', { name: 'Show Home with all rooms' }));

  await expect.element(toggle).toBeEnabled();
  await expect.element(toggle).toBeChecked();
  await expect.element(row.getByText('Needs “Show Home with all rooms”')).not.toBeInTheDocument();

  await userEvent.click(toggle);

  await expect.element(toggle).not.toBeChecked();
  expect(preferences[key]).toBe(false);
});

test.each([
  [
    'Group favourites in Home',
    'groupFavouritesInHome',
    true,
    'Shows the favourite rooms of Home in a group above the others. “Group favourites” in the menu of its list is the same choice.',
  ],
  [
    'Show the “Rooms” heading in Home',
    'showHomeRoomsHeading',
    true,
    'When off, a Home without a Favourites group is one list, with nothing to fold.',
  ],
  [
    'Show the sort choice in Home',
    'showHomeSort',
    true,
    'When off, Home keeps the order it has, which it shares with the rooms outside spaces.',
  ],
  [
    'Time separators in Home',
    'showHomeTimeSeparators',
    false,
    'Under “Recent activity”, marks where the last hour, today, yesterday and earlier periods begin.',
  ],
  [
    'Leave rooms with lowered notifications out of Home',
    'leaveLoweredRoomsOutOfHome',
    false,
    'Muted rooms, and rooms notifying for mentions only until they hold an unread mention, whether that level is their own, their space’s or your default. They leave Home only when another list shown still holds them.',
  ],
  [
    'Folding a group hides all its rooms',
    'foldHidesAllRooms',
    false,
    'The open room and those with unread messages too, which a folded group otherwise keeps. Its heading then shows their unread badge.',
  ],
] as const)(
  '"%s" is a switch of its own, whether Home is shown or not',
  async (name, key, initial, hint) => {
    const category = settingsCategories.find((entry) => entry.id === 'sidebar');
    if (!category) throw new Error('the sidebar category is missing');
    const screen = await render(SettingsCategorySections, { category });
    const row = screen.getByRole('listitem').filter({ hasText: name });
    const toggle = screen.getByRole('switch', { name });

    await expect.element(toggle).toBeEnabled();
    await (initial
      ? expect.element(toggle).toBeChecked()
      : expect.element(toggle).not.toBeChecked());
    await expect.element(row.getByText(hint)).toBeVisible();

    await userEvent.click(toggle);

    await (initial
      ? expect.element(toggle).not.toBeChecked()
      : expect.element(toggle).toBeChecked());
    expect(preferences[key]).toBe(!initial);
  }
);
