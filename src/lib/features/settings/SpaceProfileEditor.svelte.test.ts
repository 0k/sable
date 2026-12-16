// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { ProfileView } from '#src/generated/protocol';
import { parseRuntimeConfig } from '#lib/config/runtime-config.js';
import { core } from '#lib/core/__mocks__/context.js';
import { applySettingsLevels } from '#lib/settings/levels.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';

import SpaceProfileEditor from './SpaceProfileEditor.svelte';

vi.mock('#lib/core/context.js');
vi.mock('#lib/features/room/members/MentionProfileCard.svelte', () => ({ default: () => {} }));
vi.mock('#lib/features/room/timeline/TimelineItem.svelte', () => ({ default: () => {} }));
vi.mock('#lib/ui/image-crop/crop-request.svelte.js', () => ({
  requestCrop: (file: File) => Promise.resolve(file),
}));
vi.mock('#lib/ui/upright-jpeg.js', () => ({
  uprightImageBytes: () => Promise.resolve({ mime: 'image/png', bytes: new Uint8Array() }),
}));
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [], byId: () => undefined, section: () => undefined }),
}));

const profile: ProfileView = {
  user_id: '@me:example.org',
  display_name: 'Me',
  avatar_url: 'mxc://example.org/global',
  real_name: 'Me',
  real_avatar_url: null,
  bio: null,
  hero_color: null,
  hero_brightness: null,
  banner_url: null,
  status: null,
  pronouns: [],
  timezone: null,
  name_color_light: null,
  name_color_dark: null,
  animal: null,
  extra: [],
  supporter_awards: null,
  legacy_fields: [],
};

const look = vi.fn(() =>
  Promise.resolve({
    display_name: 'Me',
    avatar_url: 'mxc://example.org/global',
    color_on_light: null,
    color_on_dark: null,
    pronouns: [],
  })
);
const setLook = vi.fn(() => Promise.resolve(null));
const setPronouns = vi.fn(() => Promise.resolve(null));
const uploadMedia = vi.fn(() => Promise.resolve('mxc://example.org/space'));

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:space-avatar');
  URL.revokeObjectURL = vi.fn();
  Object.assign(core, { uploadMedia });
  Object.assign(core.rpc.members, {
    look,
    setLook,
    setPronouns,
    permissions: vi.fn(() => Promise.resolve({ own_power_level: 0 })),
    powerLevels: vi.fn(() => Promise.resolve(null)),
  });
});

/** The level a deployment gives to the pronouns of a space, and the "Advanced settings" switch. */
function deploy(parts: Record<string, string>, advanced = false): void {
  applySettingsLevels(parseRuntimeConfig({ settingsLevels: { parts } }).settingsLevels);
  setPreference('advancedSettings', advanced);
}

afterEach(() => {
  deploy({});
});

async function mount() {
  render(SpaceProfileEditor, {
    profile,
    userId: profile.user_id,
    spaceId: '!space:example.org',
    tab: 'edit',
  });
  const name = screen.getByLabelText('Name in this space');
  await vi.waitFor(() => {
    expect(name).toBeEnabled();
  });
  return name;
}

test('a picked picture stays staged and is saved to the space', async () => {
  const user = userEvent.setup();
  render(SpaceProfileEditor, {
    profile,
    userId: profile.user_id,
    spaceId: '!space:example.org',
    tab: 'edit',
  });
  const input = document.querySelector<HTMLInputElement>('.file-button input[type="file"]');
  await vi.waitFor(() => {
    expect(input).toBeEnabled();
  });

  await user.upload(input as HTMLInputElement, new File(['png'], 'me.png', { type: 'image/png' }));

  const save = screen.getByRole('button', { name: 'Save' });
  await vi.waitFor(() => {
    expect(save).toBeEnabled();
  });
  expect(look).toHaveBeenCalledOnce();

  await user.click(save);

  await vi.waitFor(() => {
    expect(setLook).toHaveBeenCalledWith(
      expect.objectContaining({
        room_id: '!space:example.org',
        avatar_url: { kind: 'set', value: 'mxc://example.org/space' },
      })
    );
  });
});

test('the pronouns of a space show while the deployment does not file them', async () => {
  await mount();

  expect(screen.getByLabelText('Pronouns')).toBeInTheDocument();
});

test.each([
  { level: 'shown', advanced: false, visible: true },
  { level: 'shown', advanced: true, visible: true },
  { level: 'advanced', advanced: false, visible: false },
  { level: 'advanced', advanced: true, visible: true },
  { level: 'hidden', advanced: false, visible: false },
  { level: 'hidden', advanced: true, visible: false },
])(
  'the pronouns of a space filed as $level, advanced settings on: $advanced, show: $visible',
  async ({ level, advanced, visible }) => {
    deploy({ 'profile.space-pronouns': level }, advanced);
    await mount();

    if (visible) expect(screen.getByLabelText('Pronouns')).toBeInTheDocument();
    else expect(screen.queryByLabelText('Pronouns')).not.toBeInTheDocument();
  }
);

test('the pronouns of a space the deployment hides are left as they are when the rest is saved', async () => {
  look.mockResolvedValueOnce({
    display_name: 'Me',
    avatar_url: 'mxc://example.org/global',
    color_on_light: null,
    color_on_dark: null,
    pronouns: [{ summary: 'they/them', language: null }] as never[],
  });
  deploy({ 'profile.space-pronouns': 'hidden' });
  const user = userEvent.setup();
  const name = await mount();

  await user.type(name, 'Nick');
  await user.click(screen.getByRole('button', { name: 'Save' }));

  await vi.waitFor(() => {
    expect(setLook).toHaveBeenCalledWith(
      expect.objectContaining({ display_name: { kind: 'set', value: 'Nick' } })
    );
  });
  expect(setPronouns).not.toHaveBeenCalled();
});
