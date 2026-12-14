import { expect, onTestFinished, test } from 'vitest';
import { commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import { setLanguage } from '#lib/i18n.js';

import { buildHierarchySections, type HierarchyRoomView } from './space-hierarchy';
import { sectionProps, space } from './lobby-section-fixtures';
import SpaceLobbySection from './SpaceLobbySection.svelte';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateReducedMotion: (motion: 'reduce' | 'no-preference') => Promise<void>;
  }
}

test('a long subspace name truncates instead of widening the lobby', async () => {
  await page.viewport(390, 800);
  const name = 'some subspace with a really long name that does not fit on a phone';
  const [section] = buildHierarchySections(
    [
      space('!root:example.org', 'public', ['!sub:example.org']),
      space('!sub:example.org', 'public', [], name),
    ],
    '!root:example.org',
    { joined: [], keepEmpty: ['!sub:example.org'] }
  );

  await render(SpaceLobbySection, sectionProps(section, []));

  expect(document.documentElement.scrollWidth).toBe(390);
});

test('a long room name and topic stay within a narrow lobby', async () => {
  await page.viewport(320, 800);
  const child = {
    ...space('!room:example.org', 'public', [], 'A very long room name '.repeat(8)),
    is_space: false,
    topic: 'A very long room topic '.repeat(8),
  };
  const [section] = buildHierarchySections(
    [space('!root:example.org', 'public', [child.room_id]), child],
    '!root:example.org',
    { joined: [] }
  );

  await render(SpaceLobbySection, sectionProps(section, []));

  const room = document.querySelector('.room');
  const text = room?.querySelector('.room-text');
  if (!room || !text) throw new Error('Expected a room row');
  expect(room.scrollWidth).toBeLessThanOrEqual(room.clientWidth);
  expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
});

test('a long join label moves under the room name instead of squeezing it', async () => {
  await setLanguage('ru');
  await page.viewport(360, 800);
  const child = {
    ...space('!room:example.org', 'public', [], 'Russian Fedora'),
    is_space: false,
  };
  const [section] = buildHierarchySections(
    [space('!root:example.org', 'public', [child.room_id]), child],
    '!root:example.org',
    { joined: [] }
  );

  try {
    await render(SpaceLobbySection, sectionProps(section, []));

    const name = document.querySelector('.room .room-name');
    const text = document.querySelector('.room .room-text');
    const actions = document.querySelector('.room .room-actions');
    if (!name || !text || !actions) throw new Error('Expected a room row');
    expect(name.getBoundingClientRect().height).toBeLessThan(40);
    expect(actions.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      text.getBoundingClientRect().bottom
    );
  } finally {
    await setLanguage('en');
  }
});

test('a long subspace join label moves under the subspace name instead of squeezing it', async () => {
  await setLanguage('uk');
  await page.viewport(360, 800);
  const [section] = buildHierarchySections(
    [
      space('!root:example.org', 'public', ['!sub:example.org']),
      space('!sub:example.org', 'knock', [], 'Linux gaming'),
    ],
    '!root:example.org',
    { joined: [], keepEmpty: ['!sub:example.org'] }
  );

  try {
    await render(SpaceLobbySection, sectionProps(section, []));

    const header = document.querySelector('.section-header');
    const name = document.querySelector('.section-header .section-name');
    if (!header || !name) throw new Error('Expected a subspace header');
    expect(header.querySelector('.section-join')).not.toBeNull();
    expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
    expect(name.getBoundingClientRect().width).toBeGreaterThan(80);
  } finally {
    await setLanguage('en');
  }
});

test('an ask to join button stays on the room row on a phone', async () => {
  await page.viewport(360, 800);
  const child = { ...space('!room:example.org', 'knock', [], 'LibreWolf Build'), is_space: false };
  const [section] = buildHierarchySections(
    [space('!root:example.org', 'public', [child.room_id]), child],
    '!root:example.org',
    { joined: [] }
  );

  await render(SpaceLobbySection, sectionProps(section, []));

  const text = document.querySelector('.room .room-text');
  const actions = document.querySelector('.room .room-actions');
  if (!text || !actions) throw new Error('Expected a room row');
  expect(actions.getBoundingClientRect().top).toBeLessThan(text.getBoundingClientRect().bottom);
});

function joinedRoomSection() {
  const child = {
    ...space('!room:example.org', 'public', [], 'General'),
    is_space: false,
    topic: 'Where everyone talks',
  };
  const joined = ['!root:example.org', child.room_id];
  const [section] = buildHierarchySections(
    [space('!root:example.org', 'public', [child.room_id]), child],
    '!root:example.org',
    { joined }
  );
  return { section, joined };
}

test('a click anywhere on the row of a joined room opens it, under a hand cursor', async () => {
  await page.viewport(900, 600);
  const { section, joined } = joinedRoomSection();
  const opened: string[] = [];
  await render(
    SpaceLobbySection,
    sectionProps(section, joined, {
      onOpen: (child: HierarchyRoomView) => {
        opened.push(child.room_id);
      },
    })
  );

  const room = document.querySelector('.room') as HTMLElement;
  for (const part of ['.room-label', '.room-topic', '.room-meta']) {
    const box = (room.querySelector(part) as HTMLElement).getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + 2, box.top + box.height / 2) as HTMLElement;
    expect(getComputedStyle(hit).cursor, part).toBe('pointer');
  }
  const box = room.getBoundingClientRect();
  const blank = document.elementFromPoint(box.left + box.width * 0.6, box.top + box.height / 2);
  (blank as HTMLElement).click();

  expect(opened).toEqual(['!room:example.org']);
});

test('the topic of a room is dimmed until the pointer is on it', async () => {
  await page.viewport(900, 600);
  const { section, joined } = joinedRoomSection();
  await render(SpaceLobbySection, sectionProps(section, joined));

  const topic = document.querySelector('.room-topic') as HTMLElement;
  // The page keeps the pointer where the test before this one left it.
  await userEvent.unhover(topic);
  expect(getComputedStyle(topic).opacity).toBe('0.7');

  await userEvent.hover(topic);
  expect(getComputedStyle(topic).opacity).toBe('1');
});

test('the options button of a hovered room row shows its own hover', async () => {
  await page.viewport(900, 600);
  const { section, joined } = joinedRoomSection();
  await render(SpaceLobbySection, sectionProps(section, joined));

  const room = document.querySelector('.room') as HTMLElement;
  const options = room.querySelector('.room-menu-trigger') as HTMLElement;
  await userEvent.hover(options);

  await expect
    .poll(() => getComputedStyle(options).backgroundColor)
    .not.toBe(getComputedStyle(room).backgroundColor);
  expect(getComputedStyle(options).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
});

test('a subspace heading stays in place when hovered and pressed', async () => {
  await commands.emulateReducedMotion('no-preference');
  onTestFinished(async () => {
    await commands.emulateReducedMotion('reduce');
  });
  await page.viewport(900, 600);
  const [section] = buildHierarchySections(
    [
      space('!root:example.org', 'public', ['!sub:example.org']),
      space('!sub:example.org', 'public', [], 'Projects'),
    ],
    '!root:example.org',
    { joined: ['!root:example.org', '!sub:example.org'], keepEmpty: ['!sub:example.org'] }
  );
  await render(SpaceLobbySection, sectionProps(section, ['!root:example.org']));

  const toggle = document.querySelector('.section-toggle') as HTMLElement;
  await userEvent.hover(toggle);
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(toggle.matches(':hover')).toBe(true);
  expect(getComputedStyle(toggle).translate).toBe('none');

  // Pressing it does not shrink it either; a test cannot hold a button pressed, so the
  // pressed style is read from the stylesheet with the heading in that state.
  const pressed = [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .flatMap((rule) => (rule instanceof CSSMediaRule ? [...rule.cssRules] : [rule]))
    .filter(
      (rule): rule is CSSStyleRule =>
        rule instanceof CSSStyleRule &&
        rule.selectorText.includes(':active') &&
        rule.style.scale !== ''
    )
    .filter((rule) => toggle.matches(rule.selectorText.replaceAll(':active', ':hover')));
  expect(pressed.map((rule) => rule.selectorText)).toEqual([]);
});
