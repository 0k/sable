// `mise exec` resolves every tool in .mise/config.toml before it runs anything, which
// drags the wasm toolchain into jobs that only need a lockfile install.
// CI has no use for git hooks anyway, and neither do source builds without mise.
//
// A core.hooksPath from the user's global or system git config is the hooks directory
// of every repository of that user, and `lefthook install --force` would replace those
// hooks with ours, breaking commits everywhere else. Lefthook then gets neither config,
// so it installs in this repository's own hooks directory, which the user's hooks can
// still call. A core.hooksPath of this repository itself is followed as before.

import { spawnSync } from 'node:child_process';
import { devNull } from 'node:os';

if (process.env.CI) process.exit(0);

if (spawnSync('mise', ['--version'], { stdio: 'ignore' }).status !== 0) process.exit(0);

const hooksPathScope = spawnSync('git', ['config', '--show-scope', '--get', 'core.hooksPath'], {
  encoding: 'utf8',
}).stdout.split('\t')[0];
const env = ['global', 'system'].includes(hooksPathScope)
  ? { ...process.env, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1' }
  : process.env;

const { status } = spawnSync('mise', ['exec', '--', 'lefthook', 'install', '--force'], {
  stdio: 'inherit',
  env,
});
process.exit(status ?? 1);
