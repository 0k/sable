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
