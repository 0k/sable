import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { packageOptions } from './package-options.mjs';

const buildConfig = () => {
  const file = join(mkdtempSync(join(tmpdir(), 'sable-package-')), 'electron-builder.yml');
  writeFileSync(file, 'extends: file:./electron-builder.yml\n');
  return file;
};

test('the flavor picks the config and the identifier', () => {
  assert.deepEqual(packageOptions(['--linux', 'AppImage'], { SABLE_BUILD_FLAVOR: 'stable' }), {
    config: 'electron-builder.stable.yml',
    identifier: 'moe.sable.client',
    builderArgs: ['--linux', 'AppImage'],
  });
  assert.deepEqual(packageOptions(['--linux'], {}), {
    config: 'electron-builder.nightly.yml',
    identifier: 'moe.sable.next.nightly',
    builderArgs: ['--linux'],
  });
});

test('a build of its own names its config and identifier instead of the flavor', () => {
  const config = buildConfig();
  assert.deepEqual(
    packageOptions(['--linux', '--config', config, 'deb', '--identifier', 'org.example.app'], {
      SABLE_BUILD_FLAVOR: 'stable',
    }),
    { config, identifier: 'org.example.app', builderArgs: ['--linux', 'deb'] }
  );
});

test('a config without an identifier, or the reverse, is refused', () => {
  assert.throws(() => packageOptions(['--config', buildConfig()], {}), /--identifier/);
  assert.throws(() => packageOptions(['--identifier', 'org.example.app'], {}), /--config/);
});

test('a config that does not exist is refused', () => {
  assert.throws(
    () => packageOptions(['--config', '/nonexistent.yml', '--identifier', 'org.example.app'], {}),
    /nonexistent\.yml/
  );
});

test('a build of its own cannot also be the sandboxed build', () => {
  assert.throws(
    () =>
      packageOptions(
        ['--sandboxed', '--config', buildConfig(), '--identifier', 'org.example.app'],
        {}
      ),
    /--sandboxed/
  );
});
