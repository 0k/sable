import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

vi.mock('#lib/core/context.js', () => import('#lib/core/__mocks__/context.js'));

import RoomHeader from './RoomHeader.svelte';
import TooltipProvider from '#lib/ui/primitives/TooltipProvider.svelte';

async function renderHeader(): Promise<HTMLElement> {
  await page.viewport(1280, 800);
  const screen = await render(
    RoomHeader,
    {
      roomId: '!general:example.org',
      roomName: 'General',
      roomAvatar: null,
      topic: 'Everything about the project',
      onTopic: () => {},
      members: [],
      isVoice: false,
      callParticipants: [],
      onBack: () => {},
      onMembers: () => {},
      onSearch: () => {},
    },
    { wrapper: TooltipProvider }
  );
  await expect.element(screen.getByText('Everything about the project')).toBeVisible();
  return document.querySelector('.room-header') as HTMLElement;
}

test('the room header is 2.5rem tall, its avatar no taller than its buttons', async () => {
  const header = await renderHeader();
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const avatar = header.querySelector('.room-avatar .avatar-root') as HTMLElement;

  expect(header.getBoundingClientRect().height).toBe(2.5 * rem);
  expect(avatar.getBoundingClientRect().height).toBe(2 * rem);
});

test('the topic follows the room name on the same line', async () => {
  const header = await renderHeader();
  const name = header.querySelector('h1') as HTMLElement;
  const topic = header.querySelector('.room-topic') as HTMLElement;
  const [nameBox, topicBox] = [name.getBoundingClientRect(), topic.getBoundingClientRect()];

  expect(topicBox.left).toBeGreaterThan(nameBox.right);
  expect(topicBox.top).toBeLessThan(nameBox.bottom);
  expect(topicBox.bottom).toBeGreaterThan(nameBox.top);
});
