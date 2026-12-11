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
