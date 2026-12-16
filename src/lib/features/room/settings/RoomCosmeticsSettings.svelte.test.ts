// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type {
  MemberLookView,
  RoomListItemView,
  RoomPermissionsView,
  RoomPowerLevelsView,
} from '#src/generated/protocol';

vi.mock('#lib/core/context.js');
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [], labelFor: (id: string) => id, byId: () => undefined }),
}));
vi.mock('#lib/i18n.js', () => import('#lib/test-support/i18n.js'));

import { core as baseCore } from '#lib/core/__mocks__/context.js';

import { parseRuntimeConfig } from '#lib/config/runtime-config.js';
import { MAX_DISPLAY_NAME_LENGTH } from '#lib/profile/fields.js';
import { MAX_PRONOUN_INPUT } from '#lib/profile/pronouns.js';
import { applySettingsLevels } from '#lib/settings/levels.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';

import RoomCosmeticsSettings from './RoomCosmeticsSettings.svelte';

const core = baseCore;
Object.assign(core.rpc.members, {
  look: vi.fn<(...args: never[]) => Promise<MemberLookView>>(() => Promise.resolve(look())),
  setLook: vi.fn<(...args: never[]) => Promise<null>>(() => Promise.resolve(null)),
  setPronouns: vi.fn<(...args: never[]) => Promise<null>>(() => Promise.resolve(null)),
});

function look(overrides: Partial<MemberLookView> = {}): MemberLookView {
  return {
    display_name: null,
    avatar_url: null,
    color_on_light: null,
    color_on_dark: null,
    pronouns: [],
    ...overrides,
  };
}

const room = {
  room_id: '!room:example.org',
  space_children: [],
} as unknown as RoomListItemView;

beforeEach(() => {
  core.session = { user_id: '@me:example.org' };
});

afterEach(() => {
  vi.clearAllMocks();
  core.session = null;
  deploy({});
});

test('reset writes the live profile when the room profile only matches a stale one', async () => {
  core.userProfile.mockResolvedValue({
    display_name: 'Stale',
    avatar_url: 'mxc://example.org/stale',
  });
  core.refreshUserProfile.mockResolvedValue({
    display_name: 'Live',
    avatar_url: 'mxc://example.org/live',
  });
  core.rpc.members.look.mockResolvedValue(
    look({ display_name: 'Stale', avatar_url: 'mxc://example.org/stale' })
  );
  const user = userEvent.setup();
  render(RoomCosmeticsSettings, { room, permissions: null, levels: null });

  const reset = await screen.findByRole('button', { name: 'common.reset' });
  expect(reset).toBeEnabled();
  await user.click(reset);

  await vi.waitFor(() => {
    expect(core.rpc.members.setLook).toHaveBeenCalledWith({
      room_id: '!room:example.org',
      in_parent_space: false,
      display_name: { kind: 'set', value: 'Live' },
      avatar_url: { kind: 'set', value: 'mxc://example.org/live' },
      color_on_light: { kind: 'keep' },
      color_on_dark: { kind: 'keep' },
    });
  });
});

test('reset is enabled when the profile cannot be fetched', async () => {
  core.refreshUserProfile.mockRejectedValue(new Error('offline'));
  render(RoomCosmeticsSettings, { room, permissions: null, levels: null });

  expect(await screen.findByRole('button', { name: 'common.reset' })).toBeEnabled();
});

test('reset writes the member event once and drops the colours with it', async () => {
  core.refreshUserProfile.mockResolvedValue({
    display_name: 'Live',
    avatar_url: 'mxc://example.org/live',
  });
  core.rpc.members.look.mockResolvedValue(
    look({
      display_name: 'Custom',
      avatar_url: 'mxc://example.org/custom',
      color_on_light: '#112233',
    })
  );
  const user = userEvent.setup();
  render(RoomCosmeticsSettings, { room, permissions: null, levels: null });

  await user.click(await screen.findByRole('button', { name: 'common.reset' }));

  await vi.waitFor(() => {
    expect(core.rpc.members.setLook).toHaveBeenCalledTimes(1);
  });
  expect(core.rpc.members.setLook).toHaveBeenCalledWith({
    room_id: '!room:example.org',
    in_parent_space: false,
    display_name: { kind: 'set', value: 'Live' },
    avatar_url: { kind: 'set', value: 'mxc://example.org/live' },
    color_on_light: { kind: 'clear' },
    color_on_dark: { kind: 'clear' },
  });
});

test('the room nickname and pronouns share the profile editor limits', async () => {
  core.userProfile.mockResolvedValue({ display_name: 'Me', avatar_url: null });
  render(RoomCosmeticsSettings, { room, permissions: null, levels: null });

  expect(await screen.findByRole('textbox', { name: 'room.cosmeticsName' })).toHaveAttribute(
    'maxlength',
    String(MAX_DISPLAY_NAME_LENGTH)
  );
  expect(screen.getByRole('textbox', { name: 'room.cosmeticsPronouns' })).toHaveAttribute(
    'maxlength',
    String(MAX_PRONOUN_INPUT)
  );
});

test('a picture chosen for the room is saved as its chat background', async () => {
  const uploadMedia = vi.fn(() => Promise.resolve('mxc://example.org/wall'));
  Object.assign(baseCore, { uploadMedia });
  core.rpc.room_state.accountData.mockResolvedValue(null);
  core.rpc.room_state.setAccountData.mockResolvedValue(null);
  const user = userEvent.setup();
  render(RoomCosmeticsSettings, { room, permissions: null, levels: null });

  await user.upload(
    await screen.findByLabelText('settings.chatBackgroundChoose'),
    new File(['picture'], 'wall.png', { type: 'image/png' })
  );

  await vi.waitFor(() => {
    expect(core.rpc.room_state.setAccountData).toHaveBeenCalledWith({
      room_id: room.room_id,
      event_type: 'moe.sable.chat_background',
      content: { image: 'mxc://example.org/wall', color: '' },
    });
  });
  expect(
    await screen.findByRole('button', { name: 'settings.chatBackgroundRemove' })
  ).toBeVisible();
});

const PRONOUN_EVENT = 'moe.sable.room.cosmetics.pronouns';
/** Someone who may set their pronouns here, and say whether the others may. */
const admin = { own_power_level: 100, can_change_power_levels: true } as RoomPermissionsView;
const levels: RoomPowerLevelsView = {
  ban: 50,
  kick: 50,
  redact: 50,
  invite: 0,
  events_default: 0,
  state_default: 50,
  users_default: 0,
  events: { [PRONOUN_EVENT]: 0 },
  users: {},
  notifications_room: 50,
};

/** The level a deployment gives to the pronouns of a room, and the "Advanced settings" switch. */
function deploy(parts: Record<string, string>, advanced = false): void {
  applySettingsLevels(parseRuntimeConfig({ settingsLevels: { parts } }).settingsLevels);
  setPreference('advancedSettings', advanced);
}

/** The settings of a room where pronouns are set, opened by someone who manages it. */
async function openWithPronouns() {
  core.refreshUserProfile.mockResolvedValue({ display_name: 'Me', avatar_url: null });
  core.rpc.members.look.mockResolvedValue(
    look({ display_name: 'Nick', pronouns: [{ summary: 'they/them', language: null }] })
  );
  render(RoomCosmeticsSettings, { room, permissions: admin, levels });
  await vi.waitFor(() => {
    expect(screen.getByRole('textbox', { name: 'room.cosmeticsName' })).toHaveValue('Nick');
  });
  return {
    pronouns: () => screen.queryByRole('textbox', { name: 'room.cosmeticsPronouns' }),
    membersMaySet: () => screen.queryByRole('switch', { name: 'room.cosmeticsMembersPronouns' }),
    membersSection: () => screen.queryByRole('heading', { name: 'room.cosmeticsMembersTitle' }),
  };
}

test('the pronouns of a room, and who may set them, show while the deployment does not file them', async () => {
  const found = await openWithPronouns();

  expect(found.pronouns()).toHaveValue('they/them');
  expect(found.membersSection()).toBeInTheDocument();
  expect(found.membersMaySet()).toBeChecked();
  expect(screen.getByText('room.cosmeticsResetHint')).toBeInTheDocument();
});

test.each([
  { level: 'shown', advanced: false, visible: true },
  { level: 'shown', advanced: true, visible: true },
  { level: 'advanced', advanced: false, visible: false },
  { level: 'advanced', advanced: true, visible: true },
  { level: 'hidden', advanced: false, visible: false },
  { level: 'hidden', advanced: true, visible: false },
])(
  'the pronouns of a room filed as $level, advanced settings on: $advanced, show: $visible',
  async ({ level, advanced, visible }) => {
    deploy({ 'room-cosmetics.pronouns': level }, advanced);
    const found = await openWithPronouns();

    if (visible) {
      expect(found.pronouns()).toBeInTheDocument();
      expect(found.membersSection()).toBeInTheDocument();
      expect(found.membersMaySet()).toBeInTheDocument();
      expect(screen.getByText('room.cosmeticsResetHint')).toBeInTheDocument();
    } else {
      expect(found.pronouns()).not.toBeInTheDocument();
      expect(found.membersSection()).not.toBeInTheDocument();
      expect(found.membersMaySet()).not.toBeInTheDocument();
      // The reset no longer says it clears what nobody can see or set here.
      expect(screen.queryByText('room.cosmeticsResetHint')).not.toBeInTheDocument();
      expect(screen.getByText('room.cosmeticsResetHintLook')).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'common.reset' })).toBeEnabled();
  }
);

test('reset clears the pronouns of the room with the rest', async () => {
  const user = userEvent.setup();
  await openWithPronouns();

  await user.click(screen.getByRole('button', { name: 'common.reset' }));

  await vi.waitFor(() => {
    expect(core.rpc.members.setPronouns).toHaveBeenCalledWith({
      room_id: '!room:example.org',
      pronouns: [],
      in_parent_space: false,
    });
  });
});

test('reset leaves the pronouns of the room as they are while the deployment hides them', async () => {
  deploy({ 'room-cosmetics.pronouns': 'hidden' });
  const user = userEvent.setup();
  await openWithPronouns();

  await user.click(screen.getByRole('button', { name: 'common.reset' }));

  await vi.waitFor(() => {
    expect(core.rpc.members.setLook).toHaveBeenCalledWith(
      expect.objectContaining({ display_name: { kind: 'set', value: 'Me' } })
    );
    expect(screen.getByRole('button', { name: 'common.reset' })).toBeEnabled();
  });
  expect(core.rpc.members.setPronouns).not.toHaveBeenCalled();
});
