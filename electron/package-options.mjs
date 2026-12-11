import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const FLAVORS = {
  stable: { config: 'electron-builder.stable.yml', identifier: 'moe.sable.client' },
  nightly: { config: 'electron-builder.nightly.yml', identifier: 'moe.sable.next.nightly' },
  sandboxed: { config: 'electron-builder.sandboxed.yml', identifier: 'moe.sable.client.sandboxed' },
};

// Removes `--name value` from args and returns the value, or undefined when absent.
function take(args, name) {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (value === undefined || value.startsWith('-')) throw new Error(`${name} needs a value`);
  args.splice(index, 2);
  return value;
}

/**
 * The electron-builder config, the identifier (the app's data directory) and the arguments
 * left for electron-builder. The flavor picks the first two, unless `--config FILE` and
 * `--identifier ID` name those of a build of its own.
 */
export function packageOptions(argv, env) {
  const builderArgs = [...argv];
  const sandboxed = builderArgs.includes('--sandboxed');
  if (sandboxed) builderArgs.splice(builderArgs.indexOf('--sandboxed'), 1);
  const config = take(builderArgs, '--config');
  const identifier = take(builderArgs, '--identifier');

  if (config === undefined && identifier === undefined) {
    const flavor = sandboxed
      ? 'sandboxed'
      : env.SABLE_BUILD_FLAVOR === 'stable'
        ? 'stable'
        : 'nightly';
    return { ...FLAVORS[flavor], builderArgs };
  }
  if (config === undefined) throw new Error('--identifier needs --config');
  if (identifier === undefined) throw new Error('--config needs --identifier');
  if (sandboxed) throw new Error('--sandboxed has its own config and identifier');
  const path = resolve(config);
  if (!existsSync(path)) throw new Error(`no electron-builder config at ${path}`);
  return { config: path, identifier, builderArgs };
}
