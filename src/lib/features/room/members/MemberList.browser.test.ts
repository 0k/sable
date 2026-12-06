import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { MemberView } from '#src/generated/protocol';

vi.mock('#lib/core/context.js', () => import('#lib/core/__mocks__/context.js'));
const online = vi.hoisted(() => new Set<string>());
vi.mock('#lib/rooms/presence.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/presence.svelte.js')>()),
  usePresenceStore: () => {
    const peek = (userId: string) =>
      online.has(userId) ? { presence: 'online', lastActiveAgo: 0, receivedAt: Date.now() } : null;
    return { get: peek, peek };
  },
}));

import MemberList from './MemberList.svelte';

afterEach(() => {
  online.clear();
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
  await expect.poll(() => document.querySelectorAll('.group-label').length).toBe(2);
  const [admin, members] = [...document.querySelectorAll<HTMLElement>('.group-label')];

  expect(getComputedStyle(admin).color).toBe(getComputedStyle(members).color);
});
