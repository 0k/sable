import { tick } from 'svelte';
import { afterEach, beforeEach, expect, onTestFinished, test } from 'vitest';
import { commands } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import { preferences } from '#lib/settings/preferences.svelte.js';

import UnreadBadge from './UnreadBadge.svelte';
import UnreadBadgeHarness from './UnreadBadgeHarness.test.svelte';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateReducedMotion: (motion: 'reduce' | 'no-preference') => Promise<void>;
    emulateColorScheme: (scheme: 'light' | 'dark') => Promise<void>;
  }
}

const animations = () => document.querySelector('.unread-badge')?.getAnimations() ?? [];
const original = preferences.reducedMotion;

beforeEach(async () => {
  await commands.emulateReducedMotion('no-preference');
  preferences.reducedMotion = false;
});

afterEach(async () => {
  preferences.reducedMotion = original;
  await commands.emulateReducedMotion('reduce');
});

test('a badge already unread when its row renders appears without animating', async () => {
  await render(UnreadBadge, { counts: { unread: 3, highlight: 0 } });

  expect(animations()).toHaveLength(0);
});

test('a badge that turns unread on a shown row scales in', async () => {
  const screen = await render(UnreadBadgeHarness);
  // Pressed from inside the page: the badge scales in for 150 ms, less than the answer to a
  // click made through the test server can take on a busy machine.
  const receive = screen.getByRole('button', { name: 'Receive' }).element();
  receive.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await tick();

  expect(animations()).toHaveLength(1);
});

test('on the light theme a grey unread badge of a side bar is a light grey', async () => {
  await commands.emulateColorScheme('light');
  const bar = document.createElement('nav');
  bar.className = 'side-bar-surface';
  document.body.append(bar);
  onTestFinished(() => {
    bar.remove();
  });
  await render(UnreadBadge, { target: bar, props: { counts: { unread: 3, highlight: 0 } } });
  // The grey of the badge is a `color-mix()`, read as `color(srgb …)` with channels from 0 to 1.
  const lightness = (color: string) =>
    (color.match(/[\d.]+/g)?.slice(0, 3) ?? []).reduce(
      (total, channel) => total + Number(channel) * (color.startsWith('color(') ? 255 : 1),
      0
    );
  const probe = document.createElement('div');
  probe.style.backgroundColor = 'var(--side-bar-container)';
  bar.append(probe);
  const side = lightness(getComputedStyle(probe).backgroundColor);
  probe.remove();

  const badge = getComputedStyle(document.querySelector('.unread-badge') as HTMLElement);
  const text = lightness(badge.color);
  // At least three quarters of the way from the colour of its number to the side bar.
  expect(lightness(badge.backgroundColor)).toBeGreaterThanOrEqual(text + (side - text) * 0.75);
});
