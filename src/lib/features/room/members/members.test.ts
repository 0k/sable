import { afterEach, expect, test } from 'vitest';

import {
  findMember,
  memberAvatar,
  memberIdentity,
  memberName,
  personaWithColor,
  senderDisplayColors,
  stripReplyFallback,
} from './members.js';

import type { MemberView, PerMessageProfileView, ProfileView } from '#src/generated/protocol';
import { profileOverrides } from '#lib/profile/profile-overrides.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import { accessibilityCategory } from '#lib/settings/registry/accessibility.js';
import { nameColorOnDark, nameColorOnLight } from '#lib/ui/primitives/readable-color.js';
import { senderColor } from '../timeline/timeline-format';

afterEach(() => {
  setPreference('colorNames', true);
  profileOverrides.entries = new Map();
});

const members = [
  { user_id: '@kris:example.org', display_name: 'Kris', avatar_url: 'mxc://a' },
  { user_id: '@bob:example.org', display_name: null, avatar_url: null },
] as unknown as MemberView[];

const persona = (overrides: Partial<PerMessageProfileView>): PerMessageProfileView =>
  ({
    display_name: null,
    avatar_url: null,
    color_on_light: null,
    color_on_dark: null,
    has_fallback: false,
    ...overrides,
  }) as PerMessageProfileView;

test('a missing or absent member falls back to the user id', () => {
  expect(memberNameOf('@kris:example.org')).toBe('Kris');
  expect(memberNameOf('@bob:example.org')).toBe('@bob:example.org');
  expect(memberNameOf('@nobody:example.org')).toBe('@nobody:example.org');
});

function memberNameOf(userId: string): string {
  return memberName(members, userId);
}

test('findMember treats a null user id as no member rather than searching', () => {
  expect(findMember(members, null)).toBeUndefined();
  expect(findMember(members, undefined)).toBeUndefined();
  expect(findMember(members, '@kris:example.org')?.display_name).toBe('Kris');
});

test('memberAvatar returns null rather than the id when there is no avatar', () => {
  expect(memberAvatar(members, '@kris:example.org')).toBe('mxc://a');
  expect(memberAvatar(members, '@bob:example.org')).toBeNull();
});

test('memberIdentity projects the id, name and avatar with the same fallbacks', () => {
  expect(memberIdentity(members, '@kris:example.org')).toEqual({
    userId: '@kris:example.org',
    name: 'Kris',
    avatar: 'mxc://a',
  });
  expect(memberIdentity(members, '@nobody:example.org')).toEqual({
    userId: '@nobody:example.org',
    name: '@nobody:example.org',
    avatar: null,
  });
});

test('a persona counts as tinted only when it carries a colour', () => {
  expect(personaWithColor(null)).toBeNull();
  expect(personaWithColor(persona({}))).toBeNull();
  expect(personaWithColor(persona({ color_on_light: '#fff' }))).not.toBeNull();
  expect(personaWithColor(persona({ color_on_dark: '#000' }))).not.toBeNull();
});

test('hiding profile colours lets the role colour show, except on your own name', () => {
  const profile = {
    name_color_light: '#2f5a1f',
    name_color_dark: '#9fd07c',
  } as ProfileView;
  try {
    setPreference('renderProfileColors', false);
    expect(senderDisplayColors('@bob:example.org', profile, null, false, null, '#0088ff')).toEqual(
      expect.objectContaining({
        nameColorLight: nameColorOnLight('#0088ff'),
        nameColorDark: nameColorOnDark('#0088ff'),
      })
    );
    expect(senderDisplayColors('@me:example.org', profile, null, true, null, '#0088ff')).toEqual(
      expect.objectContaining({ nameColorLight: '#2f5a1f', nameColorDark: '#9fd07c' })
    );

    setPreference('renderProfileColors', true);
    expect(senderDisplayColors('@bob:example.org', profile, null, false, null, '#0088ff')).toEqual(
      expect.objectContaining({ nameColorLight: '#2f5a1f', nameColorDark: '#9fd07c' })
    );
  } finally {
    setPreference('renderProfileColors', true);
  }
});

test('names use the text colour, with no per-person or role colour, unless names are coloured', () => {
  const plain = {
    nameColor: 'var(--surface-on-container)',
    nameColorLight: null,
    nameColorDark: null,
    tinted: false,
  };
  try {
    setPreference('colorNames', false);
    expect(senderDisplayColors('@bob:example.org', null, null, false, null, '#0088ff')).toEqual(
      plain
    );

    setPreference('colorNames', true);
    expect(senderDisplayColors('@bob:example.org', null, null, false, null, '#0088ff')).toEqual({
      nameColor: senderColor('@bob:example.org'),
      nameColorLight: nameColorOnLight('#0088ff'),
      nameColorDark: nameColorOnDark('#0088ff'),
      tinted: true,
    });
  } finally {
    setPreference('colorNames', true);
  }
});

const BOB = '@bob:example.org';
const CHOSEN = { name_color_light: '#2f5a1f', name_color_dark: '#9fd07c' } as ProfileView;

test.each([
  {
    source: 'a colour the viewer gave that person',
    colors: () => {
      profileOverrides.entries = new Map([
        [
          BOB,
          {
            user_id: BOB,
            display_name: { kind: 'unset' },
            avatar: { kind: 'unset' },
            color: { kind: 'set', light: '#2f5a1f', dark: '#9fd07c' },
          },
        ],
      ]);
      return senderDisplayColors(BOB, null);
    },
  },
  {
    source: 'a persona',
    colors: () =>
      senderDisplayColors(
        BOB,
        null,
        persona({ color_on_light: '#2f5a1f', color_on_dark: '#9fd07c' })
      ),
  },
  {
    source: 'the room',
    colors: () =>
      senderDisplayColors(BOB, null, null, false, {
        colorOnLight: '#2f5a1f',
        colorOnDark: '#9fd07c',
        pronouns: [],
      }),
  },
  { source: 'their profile', colors: () => senderDisplayColors(BOB, CHOSEN) },
  {
    source: 'your own profile',
    colors: () => senderDisplayColors('@me:example.org', CHOSEN, null, true),
  },
])('a name takes no colour from $source unless names are coloured', ({ colors }) => {
  setPreference('colorNames', false);
  expect(colors()).toEqual({
    nameColor: 'var(--surface-on-container)',
    nameColorLight: null,
    nameColorDark: null,
    tinted: false,
  });

  setPreference('colorNames', true);
  expect(colors()).toEqual(
    expect.objectContaining({ nameColorLight: '#2f5a1f', nameColorDark: '#9fd07c', tinted: true })
  );
});

test('a persona with a name colour is not tinted unless names are coloured', () => {
  const tinted = persona({ color_on_light: '#2f5a1f', color_on_dark: '#9fd07c' });

  setPreference('colorNames', false);
  expect(personaWithColor(tinted)).toBeNull();

  setPreference('colorNames', true);
  expect(personaWithColor(tinted)).toBe(tinted);
});

test('the other name colour settings stay disabled until names are coloured', () => {
  const settings = accessibilityCategory.items.filter((item) => item.section === 'name-colors');

  expect(settings.map((item) => [item.key, item.gatedBy ?? null])).toEqual([
    ['colorNames', null],
    ['nameColorCorrection', 'colorNames'],
    ['renderRoomColors', 'colorNames'],
    ['renderProfileColors', 'colorNames'],
    ['nameColorsEverywhere', 'colorNames'],
  ]);
});

test('a reply fallback is stripped by display name in either form', () => {
  const kris = persona({ display_name: 'Kris' });

  expect(stripReplyFallback('Kris: hello', kris)).toBe('hello');
  expect(stripReplyFallback('<Kris> hello', kris)).toBe('hello');
  expect(stripReplyFallback('hello', kris)).toBe('hello');
});

test('a fallback-bearing persona strips up to the first separator', () => {
  const anon = persona({ has_fallback: true });

  expect(stripReplyFallback('someone: hello', anon)).toBe('hello');
  expect(stripReplyFallback('no separator here', anon)).toBe('no separator here');
});

test('no persona leaves the body untouched', () => {
  expect(stripReplyFallback('Kris: hello', null)).toBe('Kris: hello');
});
