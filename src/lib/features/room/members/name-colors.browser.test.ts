import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import type {
  MemberView,
  PerMessageProfileView,
  ProfileView,
  TimelineItemView,
} from '#src/generated/protocol';

const room = vi.hoisted(() => ({
  cosmetics: null as import('#lib/rooms/room-cosmetics.svelte.js').RoomCosmetics | null,
}));

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [], byId: () => undefined }),
  roomPathParamFromId: (roomId: string) => roomId,
}));
vi.mock('#lib/personas/personas.svelte.js', () => ({
  usePersonaStore: () => ({ personas: [], load: () => Promise.resolve() }),
}));
vi.mock('#lib/rooms/presence.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/presence.svelte.js')>()),
  usePresenceStore: () => ({ get: () => null, peek: () => null }),
}));
vi.mock('#lib/rooms/room-cosmetics.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-cosmetics.svelte.js')>()),
  useRoomCosmetics: () => room.cosmetics,
}));

import { core } from '#lib/core/__mocks__/context.js';
import PersonaMenu from '#lib/features/composer/PersonaMenu.svelte';
import { testPersona } from '#lib/personas/persona.js';
import { profileOverrides } from '#lib/profile/profile-overrides.svelte.js';
import { RoomCosmetics } from '#lib/rooms/room-cosmetics.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import ProfileCard from '#lib/ui/primitives/ProfileCard.svelte';

import { withRowFields } from '../timeline/row-fixtures.js';
import { senderColor } from '../timeline/timeline-format';
import TimelineItemHarness from '../timeline/TimelineItemHarness.test.svelte';
import MemberIdentityRow from './MemberIdentityRow.svelte';
import MentionProfileCard from './MentionProfileCard.svelte';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateColorScheme: (scheme: 'light' | 'dark') => Promise<void>;
  }
}

type Source =
  | 'the user ID'
  | 'a role'
  | 'their profile'
  | 'your own profile'
  | 'the room'
  | 'a persona'
  | 'a colour the viewer gave them';

const ALICE = '@alice:example.test';
const CHOSEN = { light: '#b0306a', dark: '#f09ac0' };
const ROLE = { name: 'Admin', color: '#c04040', icon: null };

const MEMBER: MemberView = {
  user_id: ALICE,
  display_name: 'Alice',
  real_name: 'Alice',
  real_avatar_url: null,
  avatar_url: null,
  power_level: 100,
  membership: 'join',
  member_ts: null,
  kicked: false,
  service: false,
};

/** Every name here is first shown while names are not coloured. */
beforeEach(() => {
  setPreference('colorNames', false);
});

afterEach(async () => {
  await commands.emulateColorScheme('light');
  setPreference('colorNames', true);
  setPreference('personaGrid', true);
  profileOverrides.entries = new Map();
  room.cosmetics = null;
  core.session = null;
  core.userProfile.mockReset();
  core.userProfile.mockRejectedValue(new Error('profile unavailable'));
  core.profile.mockReset();
  core.profile.mockReturnValue(null);
});

function profile(coloured: boolean): ProfileView {
  return {
    user_id: ALICE,
    display_name: 'Alice',
    avatar_url: null,
    real_name: 'Alice',
    real_avatar_url: null,
    bio: null,
    hero_color: null,
    hero_brightness: null,
    banner_url: null,
    status: null,
    pronouns: [],
    timezone: null,
    name_color_light: coloured ? CHOSEN.light : null,
    name_color_dark: coloured ? CHOSEN.dark : null,
    animal: null,
    extra: [],
    supporter_awards: null,
    legacy_fields: [],
  };
}

function persona(coloured: boolean): PerMessageProfileView {
  return {
    id: 'kris',
    display_name: 'Kris',
    avatar_url: null,
    pronouns: [],
    color_on_light: coloured ? CHOSEN.light : null,
    color_on_dark: coloured ? CHOSEN.dark : null,
    has_fallback: false,
    biography: null,
    banner_url: null,
    is_animal: null,
    has_animal: null,
    animal_need: null,
  };
}

function message(id: string, patch: Partial<TimelineItemView> = {}): TimelineItemView {
  return {
    ...withRowFields({
      id,
      event_id: `$${id}:example.test`,
      transaction_id: null,
      send_state: null,
      sender: ALICE,
      sender_name: 'Alice',
      sender_avatar: null,
      timestamp: 0,
      content: {
        kind: 'message',
        body: 'Hello',
        html: 'Hello',
        msgtype: 'text',
        edited: false,
        jumbo: null,
      },
      in_reply_to: null,
      thread_root: null,
      thread_summary: null,
      reactions: [],
      is_own: false,
      read_by: [],
      read_timestamps: {},
      per_message_profile: null,
      bundled_link_previews: [],
      link_previews_removed: null,
      shared_by: null,
      redacted_on_ban: null,
      mention: 'none',
      forwarded: null,
      forum_title: null,
      shield: null,
    }),
    ...patch,
  };
}

/** Gives Alice a name colour from one source, as the stores behind the components hold it. */
async function colourFrom(source: Source): Promise<void> {
  const coloured = source === 'their profile' || source === 'your own profile';
  core.userProfile.mockImplementation(() => Promise.resolve(profile(coloured)));
  core.profile.mockImplementation(() => profile(coloured));
  if (source === 'a colour the viewer gave them') {
    profileOverrides.entries = new Map([
      [
        ALICE,
        {
          user_id: ALICE,
          display_name: { kind: 'unset' },
          avatar: { kind: 'unset' },
          color: { kind: 'set', ...CHOSEN },
        },
      ],
    ]);
  }
  if (source === 'the room') {
    const cosmetics = new RoomCosmetics({
      rpc: {
        rooms: {
          cosmetics: () =>
            Promise.resolve({
              space_id: null,
              users: [
                {
                  user_id: ALICE,
                  color_on_light: CHOSEN.light,
                  color_on_dark: CHOSEN.dark,
                  pronouns: [],
                  space_display_name: null,
                  space_avatar_url: null,
                },
              ],
            }),
        },
      },
      subscribeEvents: () => () => {},
    });
    await cosmetics.load('!room:example.test', null);
    room.cosmetics = cosmetics;
  }
}

function shown(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`${selector} is not rendered`);
  return element;
}

const colourOf = (selector: string): string => getComputedStyle(shown(selector)).color;

/** How the browser reports `colour` once it is the text colour next to `selector`. */
function rendered(colour: string, selector: string): string {
  const probe = document.createElement('span');
  probe.style.color = colour;
  shown(selector).after(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  return computed;
}

const textColour = (selector: string): string => rendered('var(--surface-on-container)', selector);

/** What `source` gives Alice's name while names are coloured. */
function colourGivenBy(source: Source, scheme: 'light' | 'dark'): string {
  if (source === 'the user ID') return senderColor(ALICE);
  if (source === 'a role') return scheme === 'light' ? '#b8383a' : '#ee6a65';
  return CHOSEN[scheme];
}

/**
 * Shown while names are not coloured, the name takes `coloured` once they are, which proves its
 * source is in place, and the reference colour again once they are not.
 */
async function expectColourFollowsTheSwitch(
  name: string,
  coloured: string,
  reference: () => string
): Promise<void> {
  setPreference('colorNames', true);

  await expect.poll(() => colourOf(name)).toBe(rendered(coloured, name));
  expect(colourOf(name)).not.toBe(reference());

  setPreference('colorNames', false);

  await expect.poll(() => colourOf(name)).toBe(reference());
}

test.each<Source>([
  'the user ID',
  'a role',
  'their profile',
  'your own profile',
  'the room',
  'a persona',
  'a colour the viewer gave them',
])('the sender of a message takes no colour from %s unless names are coloured', async (source) => {
  await colourFrom(source);
  await render(TimelineItemHarness, {
    core,
    roles: source === 'a role' ? { [ALICE]: ROLE } : undefined,
    item: {
      item: message('sent', {
        is_own: source === 'your own profile',
        per_message_profile: source === 'a persona' ? persona(true) : null,
      }),
      collapsed: false,
    },
  });
  const name = '.message header .sender-identity-name';

  await expectColourFollowsTheSwitch(name, colourGivenBy(source, 'light'), () => textColour(name));
});

test.each<Source>([
  'the user ID',
  'a role',
  'their profile',
  'the room',
  'a colour the viewer gave them',
])('a member row takes no colour from %s unless names are coloured', async (source) => {
  await colourFrom(source);
  await render(MemberIdentityRow, {
    userId: ALICE,
    members: [MEMBER],
    powerTag: source === 'a role' ? ROLE : null,
  });
  const name = '.member-identity-row .sender-identity-name';

  await expectColourFollowsTheSwitch(name, colourGivenBy(source, 'light'), () => textColour(name));
});

test.each<Source>([
  'a role',
  'their profile',
  'the room',
  'a persona',
  'a colour the viewer gave them',
])('a profile card takes no name colour from %s unless names are coloured', async (source) => {
  await commands.emulateColorScheme('dark');
  await colourFrom(source);
  Object.assign(core, {
    session: { user_id: '@me:example.test' },
    userRelations: vi.fn().mockResolvedValue({ mutual_rooms: [], ignored: false }),
  });
  Object.assign(core.rpc.members, { list: vi.fn().mockResolvedValue([]) });
  await render(MentionProfileCard, {
    userId: ALICE,
    roomId: '!room:example.test',
    member: source === 'a role' ? MEMBER : null,
    powerTags: source === 'a role' ? { [MEMBER.power_level]: ROLE } : null,
    profile: profile(source === 'their profile'),
    pmp: source === 'a persona' ? persona(true) : null,
  });

  await expectColourFollowsTheSwitch('.profile-card-name', colourGivenBy(source, 'dark'), () =>
    colourOf('.profile-card')
  );
});

test('a profile card with its own background takes no name colour unless names are coloured', async () => {
  await render(ProfileCard, {
    displayName: 'Alice',
    userId: ALICE,
    color: '#dec1e3',
    heroColor: '#dec1e3',
    nameColorLight: CHOSEN.light,
    nameColorDark: CHOSEN.dark,
  });

  await expectColourFollowsTheSwitch('.profile-card-name', '#a01f5d', () =>
    colourOf('.profile-card')
  );
});

test('the persona menu lists a persona with a name colour like the others unless names are coloured', async () => {
  setPreference('personaGrid', false);
  await render(PersonaMenu, {
    personas: [
      {
        ...testPersona,
        id: 'tinted',
        display_name: 'Tinted',
        color_on_light: CHOSEN.light,
        color_on_dark: CHOSEN.dark,
      },
      { ...testPersona, id: 'plain', display_name: 'Plain' },
    ],
    selected: null,
    scope: 'account',
    onScope: vi.fn(),
    onChoose: vi.fn(),
    onAlternateAvatarChoose: vi.fn(),
  });
  const option = (position: number) =>
    `.persona-options li:nth-child(${String(position)}) .persona-option-name`;
  expect(shown(option(2)).textContent).toBe('Tinted');
  expect(shown(option(3)).textContent).toBe('Plain');

  await expectColourFollowsTheSwitch(option(2), CHOSEN.light, () => colourOf(option(3)));
});

test('a persona with a name colour gets the avatar of one without unless names are coloured', async () => {
  await colourFrom('a persona');
  for (const coloured of [true, false]) {
    await render(TimelineItemHarness, {
      core,
      item: {
        item: message(coloured ? 'tinted' : 'plain', { per_message_profile: persona(coloured) }),
        collapsed: false,
      },
    });
  }
  const avatars = (): { ink: string; plate: string }[] =>
    [...document.querySelectorAll('.message .avatar-fallback')].map((fallback) => ({
      ink: getComputedStyle(fallback).color,
      plate: getComputedStyle(fallback).backgroundColor,
    }));
  await expect.poll(() => avatars().length).toBe(2);
  expect(avatars()[0]).toEqual(avatars()[1]);

  setPreference('colorNames', true);
  await expect.poll(() => avatars()[0]).not.toEqual(avatars()[1]);

  setPreference('colorNames', false);
  await expect.poll(() => avatars()[0]).toEqual(avatars()[1]);
});
