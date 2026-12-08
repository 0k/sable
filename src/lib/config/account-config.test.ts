import { expect, test } from 'vitest';
import { accountConfigUrl, mergeAccountConfig, parseAccountConfig } from './account-config.js';
import { parseRuntimeConfig } from './runtime-config.js';

test('uses the Matrix domain origin, preserving ports', () => {
  expect(accountConfigUrl('example.org:8448')).toBe('https://example.org:8448/.well-known/sable');
  expect(accountConfigUrl('https://example.org/api/')).toBe(
    'https://example.org/.well-known/sable'
  );
  expect(accountConfigUrl('http://example.org')).toBeNull();
  expect(accountConfigUrl('https://user:pass@example.org')).toBeNull();
});

test('filters account fields and resolves asset URLs', () => {
  expect(
    parseAccountConfig(
      {
        branding: { logoUrl: '/logo.svg', themeUrl: 'theme.json', darkThemeUrl: '/dark.json' },
        settingsLocked: {
          hour24Clock: true,
          pushGatewayUrl: 'https://push.example.org',
          closeToTray: true,
        },
        disableAccountSwitcher: true,
        pushNotificationDetails: {},
      },
      'https://example.org/.well-known/sable'
    )
  ).toEqual({
    branding: {
      logoUrl: 'https://example.org/logo.svg',
      themeUrl: 'https://example.org/.well-known/theme.json',
      darkThemeUrl: 'https://example.org/dark.json',
    },
    settingsLocked: { hour24Clock: true },
  });
});

test('preserves omitted fields and accepts false overrides', () => {
  const base = parseRuntimeConfig({
    branding: { appName: 'Local' },
    hideCommunityLinks: true,
    auth: { disableRegistration: true },
    settingsLocked: { urlPreviews: false },
  });
  const account = parseAccountConfig(
    {
      branding: { appName: 42 },
      hideCommunityLinks: false,
      auth: { disableRegistration: false },
      settingsLocked: { urlPreviews: true },
    },
    'https://example.org/.well-known/sable'
  );
  const merged = mergeAccountConfig(base, account);
  expect(merged.branding.appName).toBe('Local');
  expect(merged.hideCommunityLinks).toBe(false);
  expect(merged.auth.disableRegistration).toBe(true);
  expect(merged.settingsLocked.urlPreviews).toBe(false);
  expect(parseAccountConfig([], 'https://example.org')).toBeNull();
});

test('a homeserver cannot change where the build links its source and checks for updates', () => {
  const build = {
    source: 'https://git.example/acme/sable',
    updateManifest: 'https://git.example/acme/sable/releases/latest/download/latest.json',
  };
  const account = parseAccountConfig(
    {
      links: {
        source: 'https://example.org/source',
        updateManifest: 'https://example.org/latest.json',
        bugReport: 'https://example.org/bugs',
      },
    },
    'https://example.org/.well-known/sable'
  );

  expect(account).toEqual({ links: { bugReport: 'https://example.org/bugs' } });
  expect(mergeAccountConfig(parseRuntimeConfig({ links: build }), account).links).toMatchObject({
    ...build,
    bugReport: 'https://example.org/bugs',
  });
});

test('an account theme replaces the deployment light and dark themes', () => {
  const base = parseRuntimeConfig({
    branding: { lightThemeUrl: '/light.sable.css', darkThemeUrl: '/dark.sable.css' },
  });
  const source = 'https://example.org/.well-known/sable';
  const themed = mergeAccountConfig(
    base,
    parseAccountConfig({ branding: { themeUrl: '/a.css' } }, source)
  );
  expect(themed.branding).toMatchObject({
    themeUrl: 'https://example.org/a.css',
    lightThemeUrl: null,
    darkThemeUrl: null,
  });
  const unthemed = mergeAccountConfig(
    base,
    parseAccountConfig({ branding: { appName: 'A' } }, source)
  );
  expect(unthemed.branding.darkThemeUrl).toBe('/dark.sable.css');
});
