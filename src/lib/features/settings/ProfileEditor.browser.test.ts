import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import type { ProfileView } from '#src/generated/protocol';

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('#lib/features/room/members/MentionProfileCard.svelte', () => ({ default: () => {} }));
vi.mock('#lib/features/room/timeline/TimelineItem.svelte', () => ({ default: () => {} }));
vi.mock('#lib/rooms/room-list.svelte.js', () => ({
  useRoomList: () => ({ rooms: [], byId: () => undefined }),
}));

import { parseRuntimeConfig } from '#lib/config/runtime-config.js';
import { applySettingsLevels } from '#lib/settings/levels.svelte.js';

import ProfileEditor from './ProfileEditor.svelte';

const profile: ProfileView = {
  user_id: '@me:example.org',
  display_name: 'Me',
  avatar_url: null,
  real_name: 'Me',
  real_avatar_url: null,
  bio: null,
  hero_color: null,
  hero_brightness: null,
  banner_url: null,
  status: null,
  pronouns: [],
  timezone: 'Europe/Paris',
  name_color_light: null,
  name_color_dark: null,
  animal: null,
  extra: [],
  supporter_awards: null,
  legacy_fields: [],
};

function deploy(parts: Record<string, string>): void {
  applySettingsLevels(parseRuntimeConfig({ settingsLevels: { parts } }).settingsLevels);
}

function one(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`the editor draws no ${selector}`);
  return found;
}

/** The room between the user ID of the card and the buttons under it. */
function roomAboveButtons(): number {
  return (
    one('.profile-card-actions').getBoundingClientRect().top -
    one('.profile-card-user-id').getBoundingClientRect().bottom
  );
}

afterEach(async () => {
  deploy({});
  await page.viewport(414, 800);
});

test('a timezone the deployment leaves out gives all its room back to the card', async () => {
  await page.viewport(1280, 900);
  const screen = await render(ProfileEditor, {
    profile,
    userId: profile.user_id,
    onSaved: () => {},
  });
  const timezone = screen.getByText('Timezone', { exact: true });
  await expect.element(timezone).toBeVisible();
  const row = one('.profile-card-meta');
  const taken = row.getBoundingClientRect().height + parseFloat(getComputedStyle(row).marginTop);
  const before = roomAboveButtons();

  deploy({ 'profile.timezone': 'hidden' });

  await expect.element(timezone).not.toBeInTheDocument();
  expect(taken).toBeGreaterThan(30);
  expect(before - roomAboveButtons()).toBeCloseTo(taken, 0);
});
