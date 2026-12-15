import { afterEach, expect, test, vi } from 'vitest';
import { userEvent, type Locator } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

vi.mock('#lib/core/context.js');
vi.mock('#lib/rooms/room-list.svelte.js', () => ({ useRoomList: () => ({ rooms: [] }) }));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));

import FormattedBody from './FormattedBody.svelte';
import { core } from '#lib/core/__mocks__/context.js';

test.each(['em', 'i'])('custom emoji slant inside %s', async (tag) => {
  core.fetchMedia.mockResolvedValue(
    Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOYFvXsPwAGNgLW0emd+QAAAABJRU5ErkJggg=='
      ),
      (char) => char.charCodeAt(0)
    )
  );
  const image = (alt: string) => `<img data-mx-emoticon src="mxc://example.org/wave" alt="${alt}">`;
  const screen = await render(FormattedBody, {
    html: `<${tag}>${image(':italic:')}</${tag}> ${image(':plain:')}`,
  });
  const italic = screen.getByRole('img', { name: ':italic:' });
  const plain = screen.getByRole('img', { name: ':plain:' });
  await expect.element(italic).toBeVisible();
  const skew = new DOMMatrix(getComputedStyle(italic.element()).transform);
  expect(skew.c).toBeCloseTo(Math.tan((-10 * Math.PI) / 180));
  expect(getComputedStyle(plain.element()).transform).toBe('none');
});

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

test('inline code is grey text on a faint grey background', async () => {
  const screen = await render(FormattedBody, { html: '<p>Run <code>ls</code> now</p>' });
  const code = screen.getByText('ls').element();
  const probe = document.body.appendChild(document.createElement('span'));
  probe.style.color = 'var(--surface-on-container)';
  const text = rgba(getComputedStyle(probe).color).slice(0, 3);
  probe.remove();

  // The text colour, dimmed: no tint of its own.
  expect(rgba(getComputedStyle(code).color)).toEqual([...text, 0.8]);
  expect(rgba(getComputedStyle(code).backgroundColor)).toEqual([...text, 0.07]);
});

/** A link around inline code, then an ordinary link. */
const LINKS =
  '<a href="https://example.org/synapse"><code>synapse</code></a> and ' +
  '<a href="https://example.org/docs">the docs</a>';

/** The root attributes that "Always underline links" and "Increase contrast" set. */
const settings = document.documentElement.dataset;

afterEach(() => {
  delete settings.underlineLinks;
  delete settings.highContrast;
});

function decoration(link: Locator): string {
  return getComputedStyle(link.element()).textDecorationLine;
}

test('linked inline code keeps the link colour', async () => {
  const screen = await render(FormattedBody, { html: LINKS });
  const link = screen.getByRole('link', { name: 'synapse' }).element();
  const code = screen.getByText('synapse').element();

  expect(getComputedStyle(code).color).toBe(getComputedStyle(link).color);
});

test.each([
  { underlineLinks: 'on', highContrast: 'off', line: 'underline' },
  { underlineLinks: 'off', highContrast: 'off', line: 'none' },
  { underlineLinks: 'off', highContrast: 'on', line: 'underline' },
])(
  'links and linked inline code get text-decoration $line with underline links $underlineLinks, high contrast $highContrast',
  async ({ underlineLinks, highContrast, line }) => {
    settings.underlineLinks = underlineLinks;
    settings.highContrast = highContrast;
    const screen = await render(FormattedBody, { html: LINKS });

    expect(decoration(screen.getByRole('link', { name: 'synapse' }))).toBe(line);
    expect(decoration(screen.getByRole('link', { name: 'the docs' }))).toBe(line);
  }
);

test('the underline of a link is drawn under the inline code it wraps', async () => {
  const screen = await render(FormattedBody, { html: LINKS });
  const code = screen.getByText('synapse');
  // The page keeps the pointer where the test file before this one left it: on this link, it
  // would underline it in both pictures.
  await userEvent.unhover(code);

  settings.underlineLinks = 'off';
  const bare = await code.screenshot({ save: false });
  settings.underlineLinks = 'on';
  const underlined = await code.screenshot({ save: false });

  expect(underlined).not.toBe(bare);
});

test('with underline links off, links and linked inline code are underlined under the pointer', async () => {
  settings.underlineLinks = 'off';
  const screen = await render(FormattedBody, { html: LINKS });
  const codeLink = screen.getByRole('link', { name: 'synapse' });
  const plainLink = screen.getByRole('link', { name: 'the docs' });
  const decorations = () => [decoration(codeLink), decoration(plainLink)];

  await userEvent.hover(codeLink);
  await expect.poll(decorations).toEqual(['underline', 'none']);
  await userEvent.hover(plainLink);
  await expect.poll(decorations).toEqual(['none', 'underline']);
  await userEvent.unhover(plainLink);
  await expect.poll(decorations).toEqual(['none', 'none']);
});
