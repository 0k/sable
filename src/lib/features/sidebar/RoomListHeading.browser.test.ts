import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';

import RoomListHeading from './RoomListHeading.svelte';

async function renderHeading(): Promise<HTMLElement> {
  const screen = await render(RoomListHeading, {
    label: 'Rooms',
    closed: false,
    controls: 'rooms',
    onToggle: () => {},
  });
  return screen.getByRole('treeitem', { name: 'Rooms' }).element() as HTMLElement;
}

test('the open/close caret comes before the section name', async () => {
  const heading = await renderHeading();
  const caret = heading.querySelector('svg') as SVGElement;
  const label = heading.querySelector('.rooms-heading-label') as HTMLElement;

  expect(caret.getBoundingClientRect().right).toBeLessThanOrEqual(
    label.getBoundingClientRect().left
  );
});

test('the section heading spans its list edge to edge with square corners', async () => {
  const heading = await renderHeading();
  const container = heading.parentElement as HTMLElement;

  expect(heading.getBoundingClientRect().left).toBe(container.getBoundingClientRect().left);
  expect(heading.getBoundingClientRect().width).toBe(container.getBoundingClientRect().width);
  expect(getComputedStyle(heading).borderTopLeftRadius).toBe('0px');
});

test('a heading that stands for rooms it hides carries their unread badge at its end, and none otherwise', async () => {
  const plain = await renderHeading();

  expect(plain.querySelector('.unread-badge')).toBeNull();

  const screen = await render(RoomListHeading, {
    label: 'Favourites',
    closed: true,
    controls: 'favourites',
    onToggle: () => {},
    unread: { unread: 3, notifying: 3, highlight: 0, marked: false },
  });
  const heading = screen.getByRole('treeitem', { name: /^Favourites/ }).element() as HTMLElement;
  const label = heading.querySelector('.rooms-heading-label') as HTMLElement;
  const badge = screen.getByRole('img', { name: '3 unread messages' }).element();

  expect(badge.textContent).toBe('3');
  expect(heading.contains(badge)).toBe(true);
  expect(badge.getBoundingClientRect().left).toBeGreaterThan(label.getBoundingClientRect().right);
  expect(heading.getBoundingClientRect().right - badge.getBoundingClientRect().right).toBeLessThan(
    8
  );
  expect(heading.getBoundingClientRect().height).toBe(plain.getBoundingClientRect().height);
});
