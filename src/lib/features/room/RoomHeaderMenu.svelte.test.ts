// @vitest-environment happy-dom

import { render, screen, waitFor } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { expect, test, vi, beforeEach } from 'vitest';
import type { RoomListItemView } from '#src/generated/protocol';
import { core } from '#lib/core/__mocks__/context.js';
import { goto, resetNavigation } from '#lib/test-support/app-navigation.js';
import { resetPage, visit } from '#lib/test-support/app-state.js';
import { roomView } from '#lib/test-support/room-views.js';

vi.mock('#lib/core/context.js');
vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));
vi.mock('./RoomNotificationSubmenu.svelte', () => ({ default: () => {} }));

import RoomHeaderMenu from './RoomHeaderMenu.svelte';

function renderMenu(onClose?: () => void, room: RoomListItemView | null = null) {
  render(RoomHeaderMenu, {
    room,
    canInvite: false,
    compact: false,
    onMarkRead: vi.fn(),
    onMarkUnread: vi.fn(),
    onInvite: vi.fn(),
    onMembers: vi.fn(),
    onSettings: vi.fn(),
    onReport: vi.fn(),
    onLeave: vi.fn(),
    onClose,
  });
}

const portal = (leave: boolean) =>
  roomView({
    room_id: '!portal:example.org',
    bridge: {
      network: 'WhatsApp',
      avatar_url: null,
      features_known: true,
      leave_supported: leave,
      delete_chat: true,
      block_user: !leave,
    },
  });

beforeEach(() => {
  resetPage();
  resetNavigation();
  core.rpc.messages.sendRawEvent.mockReset();
  core.rpc.rooms.listItem.mockReset();
});

test('opening a bridged room menu loads capabilities for only that room', async () => {
  const user = userEvent.setup();
  const loaded = portal(true);
  const room = roomView({
    ...loaded,
    bridge: {
      network: 'WhatsApp',
      avatar_url: null,
      features_known: false,
      delete_chat: false,
      block_user: false,
      leave_supported: false,
    },
  });
  const response = Promise.withResolvers<RoomListItemView>();
  const listItem = core.rpc.rooms.listItem.mockReturnValue(response.promise);
  renderMenu(undefined, room);
  expect(listItem).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'More options' }));
  expect(await screen.findByRole('menuitem', { name: 'Leave room' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: /Delete chat on|Block on/ })).toBeNull();
  expect(listItem).toHaveBeenCalledExactlyOnceWith({
    room_id: room.room_id,
    include_bridge_features: true,
  });
  response.resolve(loaded);
  expect(await screen.findByRole('menuitem', { name: 'Leave group on WhatsApp' })).toBeVisible();
  expect(screen.getByRole('menuitem', { name: 'Delete chat on WhatsApp…' })).toBeVisible();
});

test('a refused bridge action stays open with an inline error', async () => {
  const user = userEvent.setup();
  core.rpc.messages.sendRawEvent.mockRejectedValue(new Error('Forbidden'));
  renderMenu(undefined, portal(false));
  await user.click(screen.getByRole('button', { name: 'More options' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Block on WhatsApp…' }));
  await user.click(await screen.findByRole('button', { name: 'Block contact' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Forbidden');
  expect(screen.getByRole('dialog')).toBeVisible();
});

test('ordinary rooms retain Leave room without bridge actions', async () => {
  const user = userEvent.setup();
  renderMenu(undefined, roomView());
  await user.click(screen.getByRole('button', { name: 'More options' }));
  expect(await screen.findByRole('menuitem', { name: 'Leave room' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: /Delete chat on|Block on/ })).toBeNull();
});

test('a bridged group offers leave and delete, but not block', async () => {
  const user = userEvent.setup();
  renderMenu(undefined, portal(true));
  await user.click(screen.getByRole('button', { name: 'More options' }));
  expect(await screen.findByRole('menuitem', { name: 'Leave group on WhatsApp' })).toBeVisible();
  expect(screen.getByRole('menuitem', { name: 'Delete chat on WhatsApp…' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: 'Block on WhatsApp…' })).toBeNull();
});

test.each([
  [
    'Delete chat on WhatsApp…',
    'Delete this chat on WhatsApp?',
    'Delete chat',
    'com.beeper.delete_chat',
    {},
  ],
  [
    'Block on WhatsApp…',
    'Block this contact on WhatsApp?',
    'Block contact',
    'com.beeper.block_user',
    { block: true },
  ],
])(
  'a bridged DM sends %s only after confirmation',
  async (item, title, button, event_type, content) => {
    const user = userEvent.setup();
    const room = portal(false);
    visit('/rooms/portal', { roomId: room.room_id });
    const send = core.rpc.messages.sendRawEvent.mockResolvedValue('$sent');
    renderMenu(undefined, room);
    await user.click(screen.getByRole('button', { name: 'More options' }));
    expect(await screen.findByRole('menuitem', { name: 'Hide until next message' })).toBeVisible();
    await user.click(screen.getByRole('menuitem', { name: item }));
    expect(await screen.findByRole('dialog', { name: title })).toBeVisible();
    expect(send).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: button }));
    expect(send).toHaveBeenCalledExactlyOnceWith({ room_id: room.room_id, event_type, content });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const destinations = () => goto.mock.calls.filter(([, options]) => !options?.shallow);
    if (event_type === 'com.beeper.delete_chat') {
      await waitFor(() => expect(destinations()).toEqual([['/rooms']]));
    } else {
      expect(destinations()).toEqual([]);
    }
  }
);

test('the room menu closes the open chat', async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  renderMenu(onClose);

  await user.click(screen.getByRole('button', { name: 'More options' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Close chat' }));

  expect(onClose).toHaveBeenCalledOnce();
});

test('the room menu offers no close item where the header has a back button', async () => {
  const user = userEvent.setup();
  renderMenu();

  await user.click(screen.getByRole('button', { name: 'More options' }));
  await screen.findByRole('menu');

  expect(screen.queryByRole('menuitem', { name: 'Close chat' })).toBeNull();
});
