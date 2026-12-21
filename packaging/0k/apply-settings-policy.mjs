// Lays the settings policy of our builds over a built config.json.
//
// Every build of this branch runs it, the web archive and the Android app
// alike, so that they all ship the same defaults, locks and levels of settings.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const POLICY_KEYS = ['settingsDefaults', 'settingsLocked', 'settingsLevels'];
/** What the policy holds besides the settings: where the links of every build lead. */
const LINK_KEYS = ['hideCommunityLinks', 'links'];
const LEVEL_KEYS = ['default', 'settings', 'panels', 'parts', 'pages'];
const LEVELS = ['shown', 'advanced', 'hidden'];

const usage = `Usage: node packaging/0k/apply-settings-policy.mjs [--policy FILE] CONFIG [OVERLAY...]

Lays the settings policy, then each OVERLAY, over CONFIG, a built config.json.
Objects are merged key by key at every depth; any other value, a list
included, replaces the one under it.

The policy is settings-policy.json next to this script, unless --policy names
another file. It holds ${POLICY_KEYS.join(', ')},
which no OVERLAY may hold: every build gets the same settings policy. It may
also hold ${LINK_KEYS.join(' and ')}, where the links of every build lead;
an OVERLAY may add its own to them.`;

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readObject(path) {
  let value;
  try {
    value = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`cannot read '${path}': ${error.message}`);
  }
  if (!isObject(value)) fail(`'${path}' does not hold a JSON object.`);
  return value;
}

function layOver(base, overlay) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    merged[key] = isObject(value) && isObject(base[key]) ? layOver(base[key], value) : value;
  }
  return merged;
}

/** A level the app does not know is ignored there, and the setting shown: stop here instead. */
function policyProblems(policy) {
  const problems = [];
  const notALevel = (value) => `${JSON.stringify(value)} is not a level (${LEVELS.join(', ')})`;
  const held = [...POLICY_KEYS, ...LINK_KEYS];
  for (const [key, value] of Object.entries(policy)) {
    if (!held.includes(key)) {
      problems.push(`${key}: not a key of a settings policy (${held.join(', ')})`);
    } else if (key === 'hideCommunityLinks') {
      if (typeof value !== 'boolean') problems.push(`${key}: neither true nor false`);
    } else if (!isObject(value)) problems.push(`${key}: not an object`);
  }
  const levels = isObject(policy.settingsLevels) ? policy.settingsLevels : {};
  for (const [key, value] of Object.entries(levels)) {
    if (!LEVEL_KEYS.includes(key)) {
      problems.push(`settingsLevels.${key}: not one of ${LEVEL_KEYS.join(', ')}`);
    } else if (key === 'default') {
      if (!LEVELS.includes(value)) problems.push(`settingsLevels.default: ${notALevel(value)}`);
    } else if (!isObject(value)) {
      problems.push(`settingsLevels.${key}: not an object`);
    } else {
      for (const [name, level] of Object.entries(value)) {
        if (!LEVELS.includes(level)) {
          problems.push(`settingsLevels.${key}.${name}: ${notALevel(level)}`);
        }
      }
    }
  }
  return problems;
}

const paths = [];
let policyPath = join(import.meta.dirname, 'settings-policy.json');
const args = process.argv.slice(2);
while (args.length > 0) {
  const arg = args.shift();
  if (arg === '-h' || arg === '--help') {
    console.log(usage);
    process.exit(0);
  } else if (arg === '--policy') {
    policyPath = args.shift() ?? fail(`option '--policy' needs a file.\n${usage}`);
  } else if (arg === '--') {
    paths.push(...args.splice(0));
  } else if (arg.startsWith('-')) {
    fail(`unknown option '${arg}'.\n${usage}`);
  } else paths.push(arg);
}
const [configPath, ...overlayPaths] = paths;
if (configPath === undefined) fail(`missing CONFIG.\n${usage}`);

const config = readObject(configPath);
const policy = readObject(policyPath);
const problems = policyProblems(policy);
if (problems.length > 0) fail(`'${policyPath}' is no settings policy:\n  ${problems.join('\n  ')}`);

const overlays = overlayPaths.map((path) => {
  const overlay = readObject(path);
  const held = POLICY_KEYS.filter((key) => key in overlay);
  if (held.length > 0) {
    fail(`'${path}' holds ${held.join(', ')}: the settings policy is the same for every build.`);
  }
  return overlay;
});

writeFileSync(
  configPath,
  `${JSON.stringify([policy, ...overlays].reduce(layOver, config), null, 2)}\n`
);
console.error(`Settings policy '${policyPath}' laid over '${configPath}'.`);
