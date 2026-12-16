// Prints every settings page, custom panel, part of one and setting of this
// build with what the settings policy decides for it, or checks that policy
// against the build.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = join(import.meta.dirname, '../..');
// The settings are declared in modules only the app's own tooling can load.
const review = 'src/lib/features/settings/settings-policy.test.ts';

const usage = `Usage: node packaging/0k/list-settings.mjs [--check] [POLICY]

Prints every settings page, section, custom panel and setting of this build,
in the order of the settings, with what POLICY decides for each of them: its
level (shown, advanced or hidden) and where that level comes from, the default
and the lock the policy gives it, its built-in default and its English name.
The parts of a panel follow it, and those of screens outside the settings
pages close the listing.

POLICY is settings-policy.json next to this script, unless another file is
named.

  --check   print only what the policy does not name, one per line

Fails when the policy names a setting, a panel, a part or a page this build
does not have, gives a setting a value it does not take, or names something a
level cannot reach. Needs a checkout with its dependencies installed and its
WebAssembly bindings built.`;

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

let check = false;
const paths = [];
const args = process.argv.slice(2);
while (args.length > 0) {
  const arg = args.shift();
  if (arg === '-h' || arg === '--help') {
    console.log(usage);
    process.exit(0);
  } else if (arg === '--check') {
    check = true;
  } else if (arg === '--') {
    paths.push(...args.splice(0));
  } else if (arg.startsWith('-')) {
    fail(`unknown option '${arg}'.\n${usage}`);
  } else paths.push(arg);
}
if (paths.length > 1) fail(`unexpected argument '${paths[1]}'.\n${usage}`);
const policy = resolve(paths[0] ?? join(import.meta.dirname, 'settings-policy.json'));
if (!existsSync(policy)) fail(`no policy at '${policy}'.`);

const scratch = mkdtempSync(join(tmpdir(), 'sable-settings-'));
const output = join(scratch, 'review.json');
const run = spawnSync(
  join(root, 'node_modules/.bin/vitest'),
  ['run', '--project', 'node', review, '--testNamePattern', 'writes the review of a policy'],
  {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, SABLE_SETTINGS_REVIEW: output, SABLE_SETTINGS_POLICY: policy },
  }
);
const written = existsSync(output) ? readFileSync(output, 'utf8') : null;
rmSync(scratch, { recursive: true, force: true });
if (written === null) {
  fail(`cannot read the settings of this build:\n${run.error ?? run.stdout + run.stderr}`);
}
const result = JSON.parse(written);

process.stdout.write(check ? result.unnamed.map((name) => `${name}\n`).join('') : result.listing);
for (const warning of result.warnings) console.error(`Warning: ${warning}`);
if (check) {
  console.error(
    `The policy does not name ${result.unnamed.length} pages, panels, parts and settings.`
  );
}
if (result.errors.length > 0) fail(`'${policy}':\n  ${result.errors.join('\n  ')}`);
