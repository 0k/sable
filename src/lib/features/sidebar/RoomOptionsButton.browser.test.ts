import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

import RoomOptionsButton from './RoomOptionsButton.svelte';

test('a press that starts while the menu is open only closes it, even once the menu has closed', async () => {
  const onToggle = vi.fn();
  const screen = await render(RoomOptionsButton, { open: true, onToggle });
  const button = screen.container.querySelector('button') as HTMLButtonElement;

  button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
  // Some engines let the menu dismiss itself on that press before the click arrives.
  await screen.rerender({ open: false, onToggle });
  button.click();

  expect(onToggle).not.toHaveBeenCalled();
  button.click();
  expect(onToggle).toHaveBeenCalledTimes(1);
});
