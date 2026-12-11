import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageOptions } from './package-options.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const version =
  process.env.VERSION || JSON.parse(readFileSync(join(here, '../package.json'), 'utf8')).version;
const builder = createRequire(import.meta.url).resolve('electron-builder/cli.js');

const args = process.argv.slice(2);
if (args.includes('--sandboxed') && process.platform !== 'darwin') {
  throw new Error('The sandboxed build requires macOS.');
}
const { config, identifier, builderArgs } = packageOptions(args, process.env);
const env = { ...process.env, VITE_APP_VERSION: version, SABLE_IDENTIFIER: identifier };

execFileSync(process.execPath, [join(here, 'build.mjs'), '--release'], { stdio: 'inherit', env });
execFileSync(
  process.execPath,
  [join(here, '../scripts/ci/upload-sentry-sourcemaps.mjs'), join(here, 'dist')],
  { stdio: 'inherit', env }
);
execFileSync(
  process.execPath,
  [
    builder,
    '--publish',
    'never',
    `-c.extraMetadata.version=${version}`,
    '--config',
    config,
    ...builderArgs,
  ],
  { cwd: here, stdio: 'inherit' }
);
