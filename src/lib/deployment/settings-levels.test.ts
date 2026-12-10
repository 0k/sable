// @vitest-environment happy-dom

import { expect, test, vi } from 'vitest';

vi.mock('#lib/config/runtime-config.js', async (original) => {
  const actual = await original<typeof import('#lib/config/runtime-config.js')>();
  return {
    ...actual,
    runtimeConfig: () =>
      Promise.resolve(
        actual.parseRuntimeConfig({
          settingsDefaults: { highContrast: true },
          settingsLevels: { settings: { highContrast: 'hidden', underlineLinks: 'advanced' } },
        })
      ),
  };
});
vi.mock('./theme.svelte.js', () => ({ loadDeploymentTheme: vi.fn() }));

import { showsSetting } from '#lib/settings/levels.svelte.js';
import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';

import { loadDeployment } from './deployment.js';

test('the levels of config.json apply once the deployment is loaded, next to its defaults', async () => {
  expect(showsSetting('highContrast')).toBe(true);
  expect(showsSetting('underlineLinks')).toBe(true);

  await loadDeployment();

  expect(showsSetting('highContrast')).toBe(false);
  expect(showsSetting('underlineLinks')).toBe(false);
  expect(showsSetting('theme')).toBe(true);
  expect(preferences.highContrast).toBe(true);

  setPreference('advancedSettings', true);

  expect(showsSetting('highContrast')).toBe(false);
  expect(showsSetting('underlineLinks')).toBe(true);
});
