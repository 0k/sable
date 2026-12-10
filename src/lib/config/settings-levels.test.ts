import { expect, test } from 'vitest';

import { mergeAccountConfig, parseAccountConfig } from './account-config.js';
import { parseRuntimeConfig } from './runtime-config.js';

const EVERYTHING_SHOWN = { default: 'shown', settings: {}, panels: {}, pages: {} };

test('levels are read for settings, panels, pages and everything left unnamed', () => {
  const settingsLevels = {
    default: 'advanced',
    settings: { theme: 'shown', showPronouns: 'hidden' },
    panels: { 'quick-css': 'advanced' },
    pages: { developer: 'hidden' },
  };

  expect(parseRuntimeConfig({ settingsLevels }).settingsLevels).toEqual(settingsLevels);
});

test('a config that names no level shows everything', () => {
  for (const raw of [
    null,
    {},
    { settingsLevels: null },
    { settingsLevels: 'hidden' },
    { settingsLevels: ['hidden'] },
    { settingsLevels: {} },
  ]) {
    expect(parseRuntimeConfig(raw).settingsLevels).toEqual(EVERYTHING_SHOWN);
  }
});

test('an invalid level is ignored and leaves its neighbours in place', () => {
  expect(
    parseRuntimeConfig({
      settingsLevels: {
        default: 'secret',
        settings: { theme: 'hidden', layout: 'gone', language: true },
        panels: ['quick-css'],
        pages: { developer: 'advanced', about: null },
      },
    }).settingsLevels
  ).toEqual({
    default: 'shown',
    settings: { theme: 'hidden' },
    panels: {},
    pages: { developer: 'advanced' },
  });
});

test('a broken levels block does not discard the defaults and locks next to it', () => {
  const parsed = parseRuntimeConfig({
    settingsLevels: 'no',
    settingsDefaults: { theme: 'dark' },
    settingsLocked: { urlPreviews: false },
  });

  expect(parsed.settingsDefaults).toEqual({ theme: 'dark' });
  expect(parsed.settingsLocked).toEqual({ urlPreviews: false });
});

test('a homeserver cannot change where the deployment shows its settings', () => {
  const base = parseRuntimeConfig({ settingsLevels: { settings: { theme: 'hidden' } } });
  const account = parseAccountConfig(
    { settingsLevels: { default: 'hidden', settings: { theme: 'shown' } } },
    'https://example.org/.well-known/sable'
  );

  expect(account).toEqual({});
  expect(mergeAccountConfig(base, account).settingsLevels).toEqual({
    default: 'shown',
    settings: { theme: 'hidden' },
    panels: {},
    pages: {},
  });
});
