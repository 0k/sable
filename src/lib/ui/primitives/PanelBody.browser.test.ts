import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';

import PanelBodyHarness from './PanelBodyHarness.test.svelte';

test('a scrolling panel draws its scrollbar over the content, which keeps the full width', async () => {
  await render(PanelBodyHarness, { rows: 60 });
  await expect.poll(() => document.querySelector('.panel-body')).not.toBeNull();
  const body = document.querySelector('.panel-body') as HTMLElement;
  const row = body.querySelector('.row') as HTMLElement;

  expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
  expect(row.getBoundingClientRect().width).toBe(body.getBoundingClientRect().width);
  expect(getComputedStyle(body).scrollbarWidth).toBe('none');
  const thumb = document.querySelector<HTMLElement>('.overlay-scrollbar-thumb');
  expect(thumb?.hidden).toBe(false);
});
