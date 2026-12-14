import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import type { RoomListItemView } from '#src/generated/protocol';

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));
vi.mock('#lib/core/context.js', () => import('#lib/core/__mocks__/context.js'));
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [], ready: true }),
}));
vi.mock('#lib/spaces/sidebar-layout.svelte.js', () => ({
  useSpaceSidebar: () => ({ items: [], openFolders: new Set(), write: vi.fn() }),
}));

import SpaceLobby from './SpaceLobby.svelte';

test('a space with a picture keeps its name right beside its avatar', async () => {
  await page.viewport(1200, 700);
  const space: RoomListItemView = {
    room_id: '!space:example.org',
    name: 'Demo space',
    topic: 'Example Topic',
    topic_preview: 'Example Topic',
    topic_html: null,
    avatar_url: 'mxc://example.org/space',
    display_name: 'Demo space',
    is_direct: false,
    direct_targets: [],
    group_members: [],
    join_rule: 'unknown',
    tags: [],
    state: 'joined',
    encrypted: false,
    is_tombstoned: false,
    room_kind: 'space',
    call_participants: [],
    screen_sharers: [],
    supports_knock: true,
    supports_restricted: true,
    supports_knock_restricted: true,
    can_manage_children: false,
    space_children: [
      {
        room_id: '!foo',
        via: [],
        order: null,
        origin_server_ts: Date.now(),
        suggested: true,
        private: false,
      },
    ],
    bridge: null,
    media_previews: null,
    unread: 1,
    notifying: 0,
    highlight: 0,
    marked_unread: false,
    notification: { room: null, default: 'mentions' },
    counts: { unread: 0, notifying: 0, highlight: 0, room_mentions: 0, marked: false },
    latest_event: null,
    canonical_alias: null,
    display_avatar_url: 'mxc://example.org/space',
  };
  await render(SpaceLobby, { space });

  await expect.poll(() => document.querySelector('.hero-title .avatar-button')).not.toBeNull();
  const avatar = (
    document.querySelector('.hero-title .avatar-button') as HTMLElement
  ).getBoundingClientRect();
  const name = (document.querySelector('.hero-title h1') as HTMLElement).getBoundingClientRect();

  expect(avatar.width).toBeLessThan(80);
  expect(name.left - avatar.right).toBeLessThan(32);
  expect(name.height).toBeLessThan(40);
});
