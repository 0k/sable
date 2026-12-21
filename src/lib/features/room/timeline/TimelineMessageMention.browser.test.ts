import { afterEach, expect, test, vi } from 'vitest';
import { commands, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [] }),
}));
vi.mock('#lib/personas/personas.svelte.js', () => ({
  usePersonaStore: () => ({ personas: [], load: () => Promise.resolve() }),
}));
vi.mock('#lib/rooms/presence.svelte.js', async () => {
  const actual = await vi.importActual<typeof import('#lib/rooms/presence.svelte.js')>(
    '#lib/rooms/presence.svelte.js'
  );
  return { ...actual, usePresenceStore: () => ({ get: () => null, peek: () => null }) };
});

import { core } from '#lib/core/__mocks__/context.js';
import { applyTheme } from '#lib/settings/theme.js';

import TimelineItemHarness from './TimelineItemHarness.test.svelte';
import { item } from './timeline-item-fixtures';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateColorScheme: (scheme: 'light' | 'dark') => Promise<void>;
  }
}

interface Theme {
  name: string;
  system: 'light' | 'dark';
  /** The theme picked in the settings, when it is not left to the system. */
  chosen: 'light' | 'dark' | null;
  /** How much of the secondary container colour the fill of a mention takes. */
  percent: number;
}

const LIGHT: Theme = { name: 'the light theme', system: 'light', chosen: null, percent: 25 };
const DARK: Theme = { name: 'the dark theme', system: 'dark', chosen: null, percent: 35 };
const CHOSEN: Theme[] = [
  { name: 'the dark theme chosen on a light system', system: 'light', chosen: 'dark', percent: 35 },
  { name: 'the light theme chosen on a dark system', system: 'dark', chosen: 'light', percent: 25 },
];
// A loud mention is one the user's notification rules highlight; a silent one only names them.
const KINDS = ['loud', 'silent'] as const;

afterEach(async () => {
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  root.removeAttribute('data-theme');
  root.style.removeProperty('color-scheme');
  await commands.emulateColorScheme('light');
  await parkPointer();
});

/** Puts the page on the theme of its system, or on the one chosen in the settings. */
async function showTheme({ system, chosen }: Theme): Promise<void> {
  await commands.emulateColorScheme(system);
  if (chosen) applyTheme(chosen, system === 'dark');
}

/** The row of a message from Alice that mentions the user. */
async function mountMention(kind: (typeof KINDS)[number]): Promise<HTMLElement> {
  await render(TimelineItemHarness, {
    core,
    item: {
      item: {
        ...item(false),
        mention: kind,
        content: {
          kind: 'message',
          body: 'me: can you look?',
          html: '<a href="https://matrix.to/#/@me:example.org">me</a>: can you look?',
          msgtype: 'text',
          edited: false,
          jumbo: null,
        },
      },
      collapsed: false,
    },
  });
  const row = document.querySelector<HTMLElement>('article.message');
  if (!row) throw new Error('the message row is not rendered');
  return row;
}

/** Leaves the pointer in a corner of the page, off every row. */
async function parkPointer(): Promise<void> {
  const spot = document.createElement('div');
  Object.assign(spot.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '8px',
    height: '8px',
  });
  document.body.append(spot);
  await userEvent.hover(spot);
  spot.remove();
}

/** `[r, g, b, alpha]`, from `rgb()`/`rgba()` or the `color(srgb …)` that `color-mix()` gives. */
function rgba(color: string): number[] {
  const srgb = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(color);
  if (srgb) {
    const channels = srgb.slice(1, 4).map((channel) => Math.round(Number(channel) * 255));
    return [...channels, Number(srgb.at(4) ?? 1)];
  }
  const values = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [...values.slice(0, 3), values.at(3) ?? 1];
}

/** The `[r, g, b]` of a colour of the palette on the theme shown. */
function palette(variable: string): number[] {
  const probe = document.body.appendChild(document.createElement('span'));
  probe.style.color = `var(${variable})`;
  const color = rgba(getComputedStyle(probe).color);
  probe.remove();
  return color.slice(0, 3);
}

/** The colour of the even layer a row draws over its background colour, as `[r, g, b, alpha]`. */
function fill(row: HTMLElement): number[] {
  const colors = getComputedStyle(row).backgroundImage.match(/(?:rgba?|color)\([^()]+\)/g) ?? [];
  expect(new Set(colors).size, 'a layer of one colour').toBe(1);
  return rgba(colors[0] ?? '');
}

for (const kind of KINDS) {
  for (const theme of [LIGHT, DARK, ...CHOSEN]) {
    test(`at rest, the only background of a ${kind} mention is the secondary container colour at ${String(theme.percent)} % on ${theme.name}`, async () => {
      await showTheme(theme);
      await parkPointer();
      const row = await mountMention(kind);

      expect(fill(row)).toEqual([...palette('--sec-container'), theme.percent / 100]);
      expect(rgba(getComputedStyle(row).backgroundColor).at(3), 'no colour under it').toBe(0);
    });
  }

  for (const theme of [LIGHT, DARK]) {
    test(`under the pointer, a ${kind} mention keeps that fill, drawn over the shade any message takes there, on ${theme.name}`, async () => {
      await showTheme(theme);
      const row = await mountMention(kind);

      await userEvent.hover(row);

      await expect
        .poll(() => rgba(getComputedStyle(row).backgroundColor))
        .toEqual([...palette('--conversation-container-hover'), 1]);
      expect(fill(row)).toEqual([...palette('--sec-container'), theme.percent / 100]);
    });

    test(`a ${kind} mention has a 4 px bar in the secondary line colour at 85 % opacity on ${theme.name}`, async () => {
      await showTheme(theme);
      const row = await mountMention(kind);

      const bar = getComputedStyle(row);
      expect([bar.borderInlineStartStyle, bar.borderInlineStartWidth]).toEqual(['solid', '4px']);
      expect(rgba(bar.borderInlineStartColor)).toEqual([...palette('--sec-container-line'), 0.85]);
    });
  }
}

for (const theme of [LIGHT, DARK]) {
  test(`in a loud mention, the pill of a mentioned user takes the secondary palette on ${theme.name}`, async () => {
    await showTheme(theme);
    const row = await mountMention('loud');

    await expect.poll(() => row.querySelector('a[data-matrix-link]')).not.toBeNull();
    const pill = getComputedStyle(row.querySelector('a[data-matrix-link]') as HTMLElement);
    expect(rgba(pill.backgroundColor)).toEqual([...palette('--sec-container-active'), 1]);
    expect(rgba(pill.borderTopColor)).toEqual([...palette('--sec-container-line'), 1]);
    expect(rgba(pill.color)).toEqual([...palette('--sec-on-container'), 1]);
  });
}
