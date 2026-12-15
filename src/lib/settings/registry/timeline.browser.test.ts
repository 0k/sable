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
  setPreference('showThreadLatestReply', true);
  localStorage.removeItem('sable-preferences');
});

test('the latest reply of thread summaries has a switch, on until someone turns it off', async () => {
  const name = 'Show the latest reply under a thread’s first message';
  const category = settingsCategories.find((entry) => entry.id === 'timeline');
  if (!category) throw new Error('the timeline category is missing');
  const screen = await render(SettingsCategorySections, { category });
  const row = screen.getByRole('listitem').filter({ hasText: name });
  const toggle = screen.getByRole('switch', { name });

  await expect.element(toggle).toBeChecked();
  await expect
    .element(
      row.getByText('Its sender, text and time. The Threads list of a room always shows them.')
    )
    .toBeVisible();

  await userEvent.click(toggle);

  await expect.element(toggle).not.toBeChecked();
  expect(preferences.showThreadLatestReply).toBe(false);
});
