import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { parseRuntimeConfig } from './runtime-config.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const packaging = join(root, 'packaging/0k');
const script = join(packaging, 'apply-settings-policy.mjs');
let scratch: string;
let files = 0;

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'settings-policy-overlay-'));
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

function file(content: unknown): string {
  const path = join(scratch, `${String(++files)}.json`);
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
  return path;
}

function read(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function apply(...args: string[]) {
  const run = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

/** Lays `policy`, then each overlay, over `config`, as a build does. */
function build(config: unknown, policy: unknown, ...overlays: unknown[]) {
  const target = file(config);
  const run = apply('--policy', file(policy), target, ...overlays.map(file));
  return { ...run, config: read(target) };
}

describe('laying the settings policy over a built config.json', () => {
  test('merges objects key by key at every depth and replaces everything else', () => {
    const { status, stdout, config } = build(
      {
        homeserverList: ['matrix.org', 'mozilla.org'],
        allowCustomHomeservers: true,
        settingsDefaults: { theme: 'dark', urlPreviews: true },
        settingsLevels: {
          default: 'shown',
          settings: { theme: 'hidden', layout: 'advanced' },
          parts: { 'profile.banner': 'hidden', 'profile.timezone': 'shown' },
          pages: { developer: 'hidden' },
        },
      },
      {
        settingsDefaults: { theme: 'light', threadPresentation: 'panel' },
        settingsLevels: {
          default: 'advanced',
          settings: { theme: 'shown' },
          panels: { font: 'hidden' },
          parts: { 'profile.pronouns': 'hidden', 'profile.timezone': 'advanced' },
        },
      }
    );

    expect(status).toBe(0);
    expect(stdout).toBe('');
    expect(config).toEqual({
      homeserverList: ['matrix.org', 'mozilla.org'],
      allowCustomHomeservers: true,
      settingsDefaults: { theme: 'light', urlPreviews: true, threadPresentation: 'panel' },
      settingsLevels: {
        default: 'advanced',
        settings: { theme: 'shown', layout: 'advanced' },
        panels: { font: 'hidden' },
        parts: {
          'profile.banner': 'hidden',
          'profile.timezone': 'advanced',
          'profile.pronouns': 'hidden',
        },
        pages: { developer: 'hidden' },
      },
    });
  });

  test('lays the overlays of one build over the policy, the last one on top', () => {
    const { status, config } = build(
      { homeserverList: ['matrix.org', 'mozilla.org'], links: { help: 'https://help.example' } },
      { settingsDefaults: { threadPresentation: 'panel' } },
      { homeserverList: ['one.example'], links: { source: 'https://git.example/one' } },
      { links: { source: 'https://git.example/two' }, hideCommunityLinks: true }
    );

    expect(status).toBe(0);
    expect(config).toEqual({
      homeserverList: ['one.example'],
      links: { help: 'https://help.example', source: 'https://git.example/two' },
      settingsDefaults: { threadPresentation: 'panel' },
      hideCommunityLinks: true,
    });
  });

  test('lets the policy say where the links of every build lead, a build adding its own', () => {
    const { status, config } = build(
      { homeserverList: ['matrix.org'], links: { help: 'https://help.example' } },
      {
        settingsDefaults: { threadPresentation: 'panel' },
        hideCommunityLinks: true,
        links: { source: 'https://git.example/ours', supportRoom: '#help:ours.example' },
      },
      { links: { bugReport: 'https://git.example/ours/issues' } }
    );

    expect(status).toBe(0);
    expect(config).toEqual({
      homeserverList: ['matrix.org'],
      links: {
        help: 'https://help.example',
        source: 'https://git.example/ours',
        supportRoom: '#help:ours.example',
        bugReport: 'https://git.example/ours/issues',
      },
      settingsDefaults: { threadPresentation: 'panel' },
      hideCommunityLinks: true,
    });
  });

  test.each([
    ['settingsDefaults', { settingsDefaults: { theme: 'dark' } }],
    ['settingsLocked', { settingsLocked: { theme: 'dark' } }],
    ['settingsLevels', { settingsLevels: { default: 'hidden' } }],
  ])(
    'refuses an overlay that holds %s, so that no build has a policy of its own',
    (key, overlay) => {
      const before = { homeserverList: ['matrix.org'] };
      const { status, stderr, config } = build(before, { settingsDefaults: {} }, overlay);

      expect(status).toBe(1);
      expect(stderr).toContain(key);
      expect(config).toEqual(before);
    }
  );

  test.each([
    [
      'a key that is not a policy key',
      { settingsDefaults: {}, homeserverList: ['a.example'] },
      'homeserverList',
    ],
    [
      'a level that does not exist',
      { settingsLevels: { settings: { theme: 'gone' } } },
      'settingsLevels.settings.theme',
    ],
    [
      'a level for the rest that does not exist',
      { settingsLevels: { default: 'secret' } },
      'settingsLevels.default',
    ],
    [
      'a level of a part that does not exist',
      { settingsLevels: { parts: { 'profile.pronouns': 'gone' } } },
      'settingsLevels.parts.profile.pronouns',
    ],
    [
      'an unknown kind of level',
      { settingsLevels: { fields: { pronouns: 'hidden' } } },
      'settingsLevels.fields',
    ],
    ['defaults that are not an object', { settingsDefaults: ['theme'] }, 'settingsDefaults'],
    [
      'community links hidden by anything but true or false',
      { hideCommunityLinks: 'yes' },
      'hideCommunityLinks',
    ],
    ['links that are not an object', { links: ['source'] }, 'links'],
    ['no object at all', ['settingsDefaults'], 'JSON object'],
  ])('refuses a policy with %s', (_what, policy, named) => {
    const before = { homeserverList: ['matrix.org'] };
    const { status, stderr, config } = build(before, policy);

    expect(status).toBe(1);
    expect(stderr).toContain(named);
    expect(config).toEqual(before);
  });

  test('refuses a file that is not JSON, and says which', () => {
    const target = file({ homeserverList: ['matrix.org'] });
    const broken = file('{ "settingsDefaults": ');

    const run = apply('--policy', broken, target);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain(broken);
    expect(read(target)).toEqual({ homeserverList: ['matrix.org'] });
  });

  test('says how to call it when it is given no config.json', () => {
    const run = apply();

    expect(run.status).toBe(1);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Usage:');
  });

  test('prints its usage on request', () => {
    const run = apply('--help');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('Usage:');
  });
});

describe('the config.json of our builds', () => {
  const policy = read(join(packaging, 'settings-policy.json')) as Record<string, unknown>;

  function built(...overlays: string[]) {
    const target = join(scratch, `config-${String(++files)}.json`);
    copyFileSync(join(root, 'static/config.json'), target);
    const run = apply(target, ...overlays);
    expect(run.stderr).not.toContain('Error');
    expect(run.status).toBe(0);
    return read(target) as Record<string, unknown>;
  }

  test('carries the policy in the web archive, next to the other values of the release', () => {
    const release = read(join(root, 'static/config.json')) as Record<string, unknown>;
    const config = built();

    expect(config).toMatchObject(policy);
    expect(parseRuntimeConfig(config)).toMatchObject(policy);
    for (const [key, value] of Object.entries(release)) {
      if (!(key in policy)) expect(config[key], key).toEqual(value);
    }
  });

  test('carries the same policy in the Android app, under the values of that build', () => {
    const own = read(join(packaging, 'config.json')) as Record<string, unknown>;
    const config = built(join(packaging, 'config.json'));

    expect(config).toMatchObject(policy);
    expect(config).toMatchObject(own);
    for (const key of Object.keys(policy)) {
      // The apps add links of their own to those of the policy.
      if (key !== 'links') expect(config[key], key).toEqual(built()[key]);
    }
  });

  test('is laid by the Android and Linux builds through the script the web archive uses', () => {
    const shared = readFileSync(join(packaging, 'lib.sh'), 'utf8');

    expect(shared).toContain('apply-settings-policy.mjs" dist/config.json "$here/config.json"');
    expect(shared).not.toContain('python');
    for (const name of ['build-android', 'build-linux']) {
      const build = readFileSync(join(packaging, name), 'utf8');
      expect(build, name).toContain('. "$here/lib.sh"');
      expect(build, name).toMatch(/^build_web "\$version"$/m);
      expect(build, name).not.toContain('python');
    }
  });
});
