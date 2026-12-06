import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { MemberView } from '#src/generated/protocol';

vi.mock('#lib/core/context.js', () => import('#lib/core/__mocks__/context.js'));
const online = vi.hoisted(() => new Set<string>());
/** Presence the server would answer, delivered only once a member's presence is requested. */
const presence = vi.hoisted(() => ({
  known: new Map<string, number>(),
  requested: new Set<string>(),
}));
vi.mock('#lib/rooms/presence.svelte.js', async (importOriginal) => {
  // Like the real store, answers arrive reactively.
  const { SvelteSet } = await import('svelte/reactivity');
  presence.requested = new SvelteSet<string>();
  return {
    ...(await importOriginal<typeof import('#lib/rooms/presence.svelte.js')>()),
    usePresenceStore: () => {
      const peek = (userId: string) => {
        if (online.has(userId))
          return { presence: 'online', lastActiveAgo: 0, receivedAt: Date.now() };
        const ago = presence.requested.has(userId) ? presence.known.get(userId) : undefined;
        return ago === undefined
          ? null
          : { presence: 'offline', lastActiveAgo: ago, receivedAt: Date.now() };
      };
      const get = (userId: string) => {
        presence.requested.add(userId);
        return peek(userId);
      };
      return { get, peek };
    },
  };
});

import { setPreference } from '#lib/settings/preferences.svelte.js';
import MemberList from './MemberList.svelte';

afterEach(() => {
  online.clear();
  presence.known.clear();
  presence.requested.clear();
  setPreference('memberSort', 'name-asc');
});

function member(name: string): MemberView {
  return {
    user_id: `@${name.toLowerCase()}:example.org`,
    display_name: name,
    real_name: name,
    real_avatar_url: null,
    avatar_url: null,
    power_level: 0,
    membership: 'join',
    member_ts: null,
    kicked: false,
    service: false,
  };
}

async function renderMembers(
  onlineIds: readonly string[] = ['@alice:example.org', '@bob:example.org']
): Promise<HTMLElement> {
  for (const userId of onlineIds) online.add(userId);
  await page.viewport(400, 600);
  await render(MemberList, {
    members: [member('Alice'), member('Bob')],
    loading: false,
    search: '',
    filter: 'join',
    onMemberProfile: () => {},
  });
  await expect.poll(() => document.querySelector('.member-identity-row.member')).not.toBeNull();
  return document.querySelector('.member-identity-row.member') as HTMLElement;
}

test('member rows are as dense as room rows', async () => {
  const row = await renderMembers();
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const avatar = row.querySelector('.avatar-root') as HTMLElement;

  expect(row.getBoundingClientRect().height).toBe(2.25 * rem);
  expect(avatar.getBoundingClientRect().width).toBe(1.5 * rem);
  expect(getComputedStyle(row).columnGap).toBe(`${String(0.5 * rem)}px`);
});

test('member rows span the list edge to edge with square corners', async () => {
  const row = await renderMembers();
  const list = row.closest('.member-groups') as HTMLElement;

  expect(row.getBoundingClientRect().left).toBe(list.getBoundingClientRect().left);
  expect(row.getBoundingClientRect().width).toBe(list.getBoundingClientRect().width);
  expect(getComputedStyle(row).borderTopLeftRadius).toBe('0px');
});

test('member names have the weight of room names', async () => {
  const row = await renderMembers();
  const name = row.querySelector('.sender-identity-name') as HTMLElement;

  expect(getComputedStyle(name).fontWeight).toBe('400');
});

test('a role group label keeps the text colour unless names are coloured', async () => {
  const { setPreference } = await import('#lib/settings/preferences.svelte.js');
  setPreference('colorNames', false);
  onTestFinished(() => {
    setPreference('colorNames', true);
  });
  online.add('@alice:example.org');
  online.add('@bob:example.org');
  await page.viewport(400, 600);
  await render(MemberList, {
    members: [{ ...member('Alice'), power_level: 100 }, member('Bob')],
    powerTags: { 100: { name: 'Admin', color: '#0088ff', icon: null } },
    loading: false,
    search: '',
    filter: 'join',
    onMemberProfile: () => {},
  });
  await expect.poll(() => document.querySelectorAll('.group-heading-label').length).toBe(2);
  const [admin, members] = [...document.querySelectorAll<HTMLElement>('.group-heading-label')];

  expect(getComputedStyle(admin).color).toBe(getComputedStyle(members).color);
});

function groupHeading(name: string): HTMLButtonElement {
  const heading = [
    ...document.querySelectorAll<HTMLButtonElement>('.member-groups h3 button'),
  ].find((button) => button.textContent.trim() === name);
  if (!heading) throw new Error(`no ${name} heading`);
  return heading;
}

test('member groups fold from their heading, offline members folded at first', async () => {
  await renderMembers(['@alice:example.org']);
  await expect.poll(() => document.querySelectorAll('.member-groups h3 button').length).toBe(2);
  const memberNames = () =>
    [...document.querySelectorAll<HTMLElement>('.member-groups .member-identity-row')]
      .filter((row) => row.checkVisibility())
      .map((row) => row.querySelector('.sender-identity-name')?.textContent.trim());

  expect(groupHeading('Offline')).toHaveAttribute('aria-expanded', 'false');
  expect(memberNames()).toEqual(['Alice']);

  groupHeading('Offline').click();
  await expect.poll(memberNames).toEqual(['Alice', 'Bob']);

  groupHeading('Member').click();
  await expect.poll(memberNames).toEqual(['Bob']);
  expect(groupHeading('Member')).toHaveAttribute('aria-expanded', 'false');
});

test('a group heading shows its caret before its name, small, bold and uncoloured', async () => {
  await renderMembers(['@alice:example.org']);
  const heading = groupHeading('Member');
  const caret = heading.querySelector('.category-caret') as HTMLElement;
  const label = heading.querySelector('.group-heading-label') as HTMLElement;
  const style = getComputedStyle(label);

  expect(caret.getBoundingClientRect().right).toBeLessThanOrEqual(
    label.getBoundingClientRect().left
  );
  expect([style.fontWeight, style.fontSize]).toEqual(['700', '12px']);
});

test('sorting by last seen asks for the presence of everyone and orders by the steps shown', async () => {
  const minute = 60_000;
  presence.known.set('@zoe:example.org', 10_000);
  presence.known.set('@amy:example.org', 40_000);
  presence.known.set('@bob:example.org', 5 * minute);
  setPreference('memberSort', 'last-seen');
  await page.viewport(400, 600);
  await render(MemberList, {
    members: ['Bob', 'Carl', 'Zoe', 'Amy'].map((name) => member(name)),
    loading: false,
    search: '',
    filter: 'join',
    onMemberProfile: () => {},
  });
  groupHeading('Offline').click();
  const names = () =>
    [...document.querySelectorAll('.member-groups .sender-identity-name')].map((name) =>
      name.textContent.trim()
    );

  await expect.poll(names).toEqual(['Amy', 'Zoe', 'Bob', 'Carl']);
  expect([...presence.requested].sort()).toEqual([
    '@amy:example.org',
    '@bob:example.org',
    '@carl:example.org',
    '@zoe:example.org',
  ]);
});
