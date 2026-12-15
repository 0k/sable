import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';

const installer = join(import.meta.dirname, 'install-git-hooks.mjs');

// Stands in for `mise exec -- lefthook install --force`: like lefthook, it writes its hooks
// into the directory git reports for this repository's hooks.
const fakeMise = `#!/bin/sh
[ "$1" = --version ] && exit 0
hooks=$(git rev-parse --path-format=absolute --git-path hooks) || exit 1
mkdir -p "$hooks" && echo lefthook > "$hooks/pre-commit"
`;

function sandbox(t) {
  const root = mkdtempSync(join(tmpdir(), 'sable-git-hooks-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'mise'), fakeMise);
  chmodSync(join(bin, 'mise'), 0o755);
  const repository = join(root, 'repository');
  const env = {
    ...process.env,
    CI: '',
    GIT_CONFIG_GLOBAL: join(root, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    PATH: `${bin}${delimiter}${process.env.PATH}`,
  };
  writeFileSync(env.GIT_CONFIG_GLOBAL, '');
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: repository, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  mkdirSync(repository);
  git('init', '-q');
  const install = () => {
    const result = spawnSync(process.execPath, [installer], {
      cwd: repository,
      env,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
  };
  return { root, repository, env, git, install };
}

const hooksIn = (directory) => readdirSync(directory).filter((name) => !name.endsWith('.sample'));

test("a core.hooksPath set for all of the user's repositories keeps its hooks", (t) => {
  const { root, repository, env, git, install } = sandbox(t);
  const shared = join(root, 'shared-hooks');
  mkdirSync(shared);
  git('config', '--file', env.GIT_CONFIG_GLOBAL, 'core.hooksPath', shared);

  install();

  assert.deepEqual(hooksIn(shared), []);
  assert.deepEqual(hooksIn(join(repository, '.git', 'hooks')), ['pre-commit']);
});

test("a core.hooksPath set in the repository's own config receives the hooks", (t) => {
  const { root, git, install } = sandbox(t);
  const own = join(root, 'own-hooks');
  git('config', 'core.hooksPath', own);

  install();

  assert.deepEqual(hooksIn(own), ['pre-commit']);
});
