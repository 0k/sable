// @vitest-environment happy-dom

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { parseRuntimeConfig, type SettingsLevels } from '#lib/config/runtime-config.js';
import {
  donateUrl,
  featuresRoom,
  reportTarget,
  sourceUrl,
  supportRoom,
  updateManifestUrl,
} from '#lib/deployment/links.js';
import { isRecord } from '#lib/guards.js';
import { DEFAULTS, type Preferences, type PreferenceSpec } from '#lib/settings/definitions.js';
import { applySettingsLevels } from '#lib/settings/levels.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';

import en from '../../../locales/en.json';
import { panelComponents } from './category-panels.js';
import { findStandaloneSection, settingsNavGroups, settingsPageShown } from './sections.js';

/** The settings policy both of our builds carry; see `packaging/0k/README.md`. */
const POLICY = join(process.cwd(), 'packaging/0k/settings-policy.json');
/** The script every build of ours lays the policy with, and what the apps lay over it. */
const APPLY = join(process.cwd(), 'packaging/0k/apply-settings-policy.mjs');
const APP_VALUES = join(process.cwd(), 'packaging/0k/config.json');
const POLICY_KEYS = ['settingsDefaults', 'settingsLocked', 'settingsLevels'];
/** What the policy holds besides the settings: where the links of every build lead. */
const LINK_KEYS = ['hideCommunityLinks', 'links'];
const LEVEL_KEYS = ['default', 'settings', 'panels', 'parts', 'pages'];
const LEVELS = ['shown', 'advanced', 'hidden'] as const;
/** As in the settings reference, `docs/settings.md`. */
const PLATFORM_DEFAULTS = new Set(['reducedMotion', 'useCustomTitleBar']);

type Level = (typeof LEVELS)[number];

interface Row {
  key: string;
  page: string;
  section: string;
  label: string;
  /** The panel that draws it, when it is no row of its own. */
  panel?: string;
  /** The setting that has to be on for this one to do anything. */
  needs?: string;
  /** It shows whatever the levels say, as the switch of the advanced settings has to. */
  levelFree: boolean;
}

interface Panel {
  id: string;
  page: string;
  section?: string;
  label: string;
  /** Drawn by its page whatever the registry says, so only the page can hide it. */
  drawnByPage: boolean;
}

/** What a panel, or a screen outside the settings pages, holds that a deployment can file. */
interface Part {
  id: string;
  /** The panel that draws it, when it is on a settings page. */
  panel?: string;
  label: string;
}

interface Catalog {
  specs: Map<string, PreferenceSpec>;
  accepts: (key: string, value: unknown) => boolean;
  rows: Map<string, Row>;
  panels: Map<string, Panel>;
  parts: Map<string, Part>;
  /** Panel drawing a setting that has no row, as far as their anchors tell. */
  drawnBy: (key: string) => string | undefined;
  pages: Map<string, Page>;
  /** Reads the settings as they are under these levels, advanced settings off. */
  under: <T>(levels: SettingsLevels, read: () => T) => T;
  /** Whether the settings offer the switch that shows the advanced ones. */
  offersAdvanced: () => boolean;
}

interface Page {
  /** Pages and sections may be named after what the levels leave them to show. */
  label: () => string;
  sections: { id: string; label: () => string }[];
  /** A page with content of its own, whatever its settings. */
  drawsItself: boolean;
}

interface Entry {
  kind: 'setting' | 'panel' | 'part';
  name: string;
  /** Empty for a setting with no row: no level reaches it. */
  level: Level | '';
  why: string;
  policy: string;
  builtIn: string;
  label: string;
}

interface Review {
  errors: string[];
  warnings: string[];
  unnamed: string[];
  rest: Level;
  pages: {
    id: string;
    label: string;
    level: Level;
    named: boolean;
    sections: { label: string; entries: Entry[] }[];
  }[];
  rowless: Entry[];
  /** The parts of screens outside the settings pages. */
  outside: Entry[];
}

function translate(key: string): string {
  const value = key.split('.').reduce<unknown>((node, part) => {
    return isRecord(node) ? node[part] : undefined;
  }, en);
  return typeof value === 'string' ? value : key;
}

async function loadCatalog(): Promise<Catalog> {
  vi.resetModules();
  // Telemetry and desktop settings are only registered where they apply.
  vi.stubEnv('VITE_SENTRY_DSN', 'https://key@example.org/1');
  vi.stubGlobal('sableElectron', {});
  const { preferenceSpecs, sanitize } = await import('#lib/settings/definitions.js');
  const { settingFocusId, settingsCategories, settingsPanels, STANDALONE_PAGE_NAMES } =
    await import('#lib/settings/registry.js');
  const { settingsParts } = await import('#lib/settings/registry/parts.js');
  const { applySettingsLevels, offersAdvancedSettings, showsSetting } =
    await import('#lib/settings/levels.svelte.js');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();

  const under: Catalog['under'] = (levels, read) => {
    applySettingsLevels(levels);
    try {
      return read();
    } finally {
      applySettingsLevels(parseRuntimeConfig({}).settingsLevels);
    }
  };
  const allHidden = parseRuntimeConfig({ settingsLevels: { default: 'hidden' } }).settingsLevels;

  const specs = new Map(preferenceSpecs().map((spec) => [spec.key as string, spec]));
  const unset = Object.fromEntries([...specs.keys()].map((key) => [key, undefined]));
  const rows = new Map<string, Row>();
  const panels = new Map<string, Panel>();
  const anchors = new Map<string, string>();
  const pages: Catalog['pages'] = new Map();
  for (const category of settingsCategories) {
    pages.set(category.id, {
      label: () => translate(category.name),
      sections: category.sections.map((section) => ({
        id: section.id,
        label: () => translate(section.name),
      })),
      drawsItself: findStandaloneSection(category.id) !== undefined,
    });
    for (const item of category.items) {
      if (rows.has(item.key)) continue;
      rows.set(item.key, {
        key: item.key,
        page: category.id,
        section: item.section,
        label: translate(item.name),
        panel: item.panel,
        needs: item.gatedBy,
        levelFree: under(allHidden, () => showsSetting(item.key)),
      });
    }
    for (const panel of settingsPanels[category.id] ?? []) {
      const names = (panel.targets ?? []).map((target) => translate(target.name));
      panels.set(panel.id, {
        id: panel.id,
        page: category.id,
        section: panel.section,
        label: names.length > 3 ? `${names.slice(0, 3).join(', ')}…` : names.join(', '),
        drawnByPage: !(panel.id in panelComponents),
      });
      for (const anchor of [panel.id, ...(panel.targets ?? []).map((target) => target.focusId)]) {
        if (anchor !== undefined) anchors.set(anchor, panel.id);
      }
    }
  }
  for (const [id, name] of Object.entries(STANDALONE_PAGE_NAMES)) {
    if (!pages.has(id))
      pages.set(id, { label: () => translate(name ?? id), sections: [], drawsItself: true });
  }
  const order = settingsNavGroups.flatMap((group) => group.sections);
  const position = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  const parts = new Map<string, Part>();
  for (const [id, part] of Object.entries(settingsParts)) {
    parts.set(id, {
      id,
      panel: 'panel' in part ? part.panel : undefined,
      label: translate(part.name),
    });
  }

  return {
    specs,
    accepts: (key, value) => {
      const kept = sanitize({ [key]: value }, unset as unknown as Preferences);
      return JSON.stringify((kept as Record<string, unknown>)[key]) === JSON.stringify(value);
    },
    rows,
    panels,
    parts,
    drawnBy: (key) => {
      const anchor = settingFocusId(key);
      const found = [...anchors.keys()]
        .filter((candidate) => anchor === candidate || anchor.startsWith(`${candidate}-`))
        .sort((a, b) => b.length - a.length)[0];
      return anchors.get(found);
    },
    pages: new Map([...pages].sort(([a], [b]) => position(a) - position(b))),
    under,
    offersAdvanced: offersAdvancedSettings,
  };
}

function isLevel(value: unknown): value is Level {
  return LEVELS.some((level) => level === value);
}

function strictest(...levels: Level[]): Level {
  return LEVELS[Math.max(...levels.map((level) => LEVELS.indexOf(level)))];
}

function mostVisible(levels: readonly string[]): Level {
  return LEVELS.find((level) => levels.includes(level)) ?? 'hidden';
}

/** Checks a policy against the settings of this build and says what it decides for each. */
function review(catalog: Catalog, policy: unknown): Review {
  const errors: string[] = [];
  const warnings: string[] = [];
  const unnamed: string[] = [];
  const notALevel = (value: unknown) =>
    `${JSON.stringify(value)} is not a level (${LEVELS.join(', ')})`;
  const part = (source: Record<string, unknown>, key: string, path: string) => {
    const value = source[key];
    if (value === undefined || isRecord(value)) return value ?? {};
    errors.push(`${path}: not an object`);
    return {};
  };

  if (!isRecord(policy)) errors.push('the policy is not a JSON object');
  const root = isRecord(policy) ? policy : {};
  const held = [...POLICY_KEYS, ...LINK_KEYS];
  for (const key of Object.keys(root)) {
    if (!held.includes(key))
      errors.push(`${key}: not a key of a settings policy (${held.join(', ')})`);
  }

  // The app drops a link it cannot use, and may show the one of Sable in its place.
  const hidden = root.hideCommunityLinks;
  if (hidden !== undefined && typeof hidden !== 'boolean')
    errors.push(`hideCommunityLinks: ${JSON.stringify(hidden)} is neither true nor false`);
  const taken: Record<string, unknown> = parseRuntimeConfig({ links: root.links }).links;
  for (const [name, value] of Object.entries(part(root, 'links', 'links'))) {
    if (!(name in taken)) errors.push(`links.${name}: no such link`);
    else if (JSON.stringify(taken[name]) !== JSON.stringify(value))
      errors.push(`links.${name}: ${JSON.stringify(value)} is not a value of this link`);
  }

  const values = {
    default: part(root, 'settingsDefaults', 'settingsDefaults'),
    locked: part(root, 'settingsLocked', 'settingsLocked'),
  };
  for (const [name, entries] of [
    ['settingsDefaults', values.default],
    ['settingsLocked', values.locked],
  ] as const) {
    for (const [key, value] of Object.entries(entries)) {
      if (!catalog.specs.has(key)) errors.push(`${name}.${key}: no such setting`);
      else if (!catalog.accepts(key, value))
        errors.push(`${name}.${key}: ${JSON.stringify(value)} is not a value of this setting`);
    }
  }

  const levels = part(root, 'settingsLevels', 'settingsLevels');
  for (const key of Object.keys(levels)) {
    if (!LEVEL_KEYS.includes(key))
      errors.push(`settingsLevels.${key}: not one of ${LEVEL_KEYS.join(', ')}`);
  }
  if (levels.default !== undefined && !isLevel(levels.default))
    errors.push(`settingsLevels.default: ${notALevel(levels.default)}`);
  const named = {
    settings: part(levels, 'settings', 'settingsLevels.settings'),
    panels: part(levels, 'panels', 'settingsLevels.panels'),
    parts: part(levels, 'parts', 'settingsLevels.parts'),
    pages: part(levels, 'pages', 'settingsLevels.pages'),
  };
  const unknown = {
    settings: (key: string) => {
      const row = catalog.rows.get(key);
      if (row?.levelFree) return 'shows whenever a setting is advanced, no level reaches it';
      if (row?.panel) return `drawn by the panel ${row.panel}: name that panel`;
      if (row) return null;
      if (!catalog.specs.has(key)) return 'no such setting';
      const panel = catalog.drawnBy(key);
      return panel
        ? `no row of its own, the panel ${panel} draws it: name that panel`
        : 'no row in the settings pages';
    },
    panels: (id: string) => {
      const panel = catalog.panels.get(id);
      if (!panel) return 'no such panel';
      return panel.drawnByPage ? `drawn by its page ${panel.page}: name that page` : null;
    },
    parts: (id: string) => (catalog.parts.has(id) ? null : 'no such part'),
    pages: (id: string) => (catalog.pages.has(id) ? null : 'no such page'),
  };
  for (const kind of ['settings', 'panels', 'parts', 'pages'] as const) {
    for (const [name, level] of Object.entries(named[kind])) {
      const problem = unknown[kind](name);
      if (problem) errors.push(`settingsLevels.${kind}.${name}: ${problem}`);
      if (!isLevel(level)) errors.push(`settingsLevels.${kind}.${name}: ${notALevel(level)}`);
    }
  }

  // From here on, what the app makes of the policy.
  const applied = parseRuntimeConfig(root).settingsLevels;
  const offersAdvanced = catalog.under(applied, catalog.offersAdvanced);
  for (const row of catalog.rows.values()) {
    const level = applied.pages[row.page] ?? 'shown';
    if (row.levelFree && offersAdvanced && level !== 'shown')
      errors.push(
        `settingsLevels.pages.${row.page}: ${level} puts the switch that shows the advanced settings out of reach`
      );
  }
  const decided = (key: string) =>
    [
      key in values.default ? `default ${JSON.stringify(values.default[key])}` : '',
      key in values.locked ? `locked ${JSON.stringify(values.locked[key])}` : '',
    ]
      .filter(Boolean)
      .join(', ');
  const builtIn = (key: string) =>
    PLATFORM_DEFAULTS.has(key)
      ? 'built-in by platform'
      : `built-in ${JSON.stringify(catalog.specs.get(key)?.default)}`;
  const shownAt = new Map<string, Level>();

  const pages = catalog.under(applied, () =>
    [...catalog.pages].map(([id, page]) => {
      // A page left unnamed caps nothing.
      const cap: Level = applied.pages[id] ?? 'shown';
      if (!(id in named.pages)) unnamed.push(`page ${id}`);
      /** The level of a setting or a panel of this page, and what gave it. */
      const placed = (kind: 'settings' | 'panels', name: string, drawnBy?: string) => {
        const isNamed = name in applied[kind];
        const own = applied[kind][name] ?? applied.default;
        const level = strictest(cap, own);
        if (isNamed && level !== own && !drawnBy)
          warnings.push(`settingsLevels.${kind}.${name}: ${own}, but its page ${id} is ${cap}`);
        const cause = drawnBy ?? (isNamed ? 'named' : 'not named');
        return { level, why: level === own ? cause : `page ${id}` };
      };
      const settingEntry = (row: Row): Entry => {
        const place = row.levelFree
          ? { level: LEVELS[0], why: 'no level' }
          : row.panel
            ? placed('panels', row.panel, `panel ${row.panel}`)
            : placed('settings', row.key);
        if (!row.panel && !row.levelFree && !(row.key in named.settings))
          unnamed.push(`setting ${row.key}`);
        shownAt.set(row.key, place.level);
        return {
          kind: 'setting',
          name: row.key,
          ...place,
          policy: decided(row.key),
          builtIn: builtIn(row.key),
          label: row.label,
        };
      };
      /** A panel, then its parts: left unnamed, a part shows with what holds it. */
      const panelEntries = (panel: Panel): Entry[] => {
        if (!panel.drawnByPage && !(panel.id in named.panels)) unnamed.push(`panel ${panel.id}`);
        const place = panel.drawnByPage
          ? { level: cap, why: `page ${id}` }
          : placed('panels', panel.id);
        const holder = place.why === `page ${id}` ? place.why : `panel ${panel.id}`;
        const parts = [...catalog.parts.values()]
          .filter((part) => part.panel === panel.id)
          .map((part): Entry => {
            if (!(part.id in named.parts)) unnamed.push(`part ${part.id}`);
            const own = applied.parts[part.id];
            const level = strictest(place.level, own ?? place.level);
            if (own !== undefined && level !== own)
              warnings.push(
                `settingsLevels.parts.${part.id}: ${own}, but its ${holder} is ${place.level}`
              );
            return {
              kind: 'part',
              name: part.id,
              level,
              why: level === own ? 'named' : holder,
              policy: '',
              builtIn: '',
              label: part.label,
            };
          });
        return [
          { kind: 'panel', name: panel.id, ...place, policy: '', builtIn: '', label: panel.label },
          ...parts,
        ];
      };
      const rows = [...catalog.rows.values()].filter((row) => row.page === id);
      const panels = [...catalog.panels.values()].filter((panel) => panel.page === id);
      const sections = [...page.sections, { id: undefined, label: () => '' }]
        .map((section) => ({
          label: section.label(),
          entries: [
            ...rows.filter((row) => row.section === section.id).map(settingEntry),
            ...panels.filter((panel) => panel.section === section.id).flatMap(panelEntries),
          ],
        }))
        .filter((section) => section.entries.length > 0);
      // Left unnamed, a page shows as soon as something of its own or of its settings does.
      const held = sections.flatMap((section) => section.entries.map((entry) => entry.level));
      const level = id in applied.pages || page.drawsItself ? cap : mostVisible(held);
      return { id, label: page.label(), level, named: id in named.pages, sections };
    })
  );

  for (const row of catalog.rows.values()) {
    const [level, needed] = [shownAt.get(row.key), shownAt.get(row.needs ?? '')];
    if (level && needed && strictest(level, needed) !== level)
      warnings.push(`${row.key} is ${level}, but it needs ${row.needs ?? ''}, which is ${needed}`);
  }

  const rowless = [...catalog.specs.keys()]
    .filter((key) => !catalog.rows.has(key))
    .map((key): Entry => {
      const panel = catalog.drawnBy(key);
      return {
        kind: 'setting',
        name: key,
        level: '',
        why: panel ? `panel ${panel}` : '',
        policy: decided(key),
        builtIn: builtIn(key),
        label: '',
      };
    });

  const outside = [...catalog.parts.values()]
    .filter((part) => part.panel === undefined)
    .map((part): Entry => {
      const isNamed = part.id in named.parts;
      if (!isNamed) unnamed.push(`part ${part.id}`);
      return {
        kind: 'part',
        name: part.id,
        level: applied.parts[part.id] ?? LEVELS[0],
        why: isNamed ? 'named' : 'not named',
        policy: '',
        builtIn: '',
        label: part.label,
      };
    });

  return { errors, warnings, unnamed, rest: applied.default, pages, rowless, outside };
}

/** One line for each page, section, custom panel, part and setting, in the order of the
    settings. */
function listing({ rest, pages, rowless, outside }: Review): string {
  const cells = (entry: Entry) => [
    `${entry.kind} ${entry.name}`,
    entry.level,
    entry.why,
    entry.policy,
    entry.builtIn,
  ];
  /** Columns line up within a page. */
  const aligned = (entries: Entry[]) => {
    const widths = [0, 1, 2, 3, 4].map((column) =>
      Math.max(...entries.map((entry) => cells(entry)[column].length))
    );
    return (entry: Entry) =>
      `    ${cells(entry)
        .map((cell, column) => cell.padEnd(widths[column]))
        .join('  ')}  ${entry.label}`.trimEnd();
  };

  const lines = [`level of what the policy does not name: ${rest}`];
  for (const page of pages) {
    const named = page.named ? 'named' : 'not named';
    const line = aligned(page.sections.flatMap((section) => section.entries));
    lines.push('', `page ${page.id}  ${page.level}  ${named}  ${page.label}`);
    for (const section of page.sections) {
      lines.push(`  ${section.label || 'outside the sections'}`, ...section.entries.map(line));
    }
  }
  lines.push('', 'settings with no row of their own', ...rowless.map(aligned(rowless)));
  lines.push('', 'parts of screens outside the settings pages', ...outside.map(aligned(outside)));
  return `${lines.join('\n')}\n`;
}

function readPolicy(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

let catalog: Catalog;

beforeAll(async () => {
  catalog = await loadCatalog();
}, 60_000);

describe('reviewing a settings policy', () => {
  it('accepts the settings, panels and pages of this build, on whatever platform they show', () => {
    const { errors, warnings } = review(catalog, {
      settingsDefaults: {
        theme: 'dark',
        pageZoom: 1.25,
        launchAtLogin: true,
        roomSort: 'name-asc',
      },
      settingsLocked: { errorReporting: false, codeLigatures: false },
      settingsLevels: {
        default: 'advanced',
        settings: {
          theme: 'shown',
          launchAtLogin: 'hidden',
          errorReporting: 'hidden',
          sessionReplay: 'hidden',
        },
        panels: { font: 'advanced', 'developer-status': 'hidden' },
        parts: { 'profile.timezone': 'advanced', 'setup.pronouns': 'hidden' },
        pages: { appearance: 'shown', keyboard: 'advanced', desktop: 'hidden', about: 'shown' },
      },
    });

    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('accepts a policy that decides nothing', () => {
    expect(review(catalog, {})).toMatchObject({ errors: [], warnings: [], rest: 'shown' });
  });

  it('refuses a name this build does not have', () => {
    const { errors } = review(catalog, {
      settingsDefaults: { noSuchSetting: true },
      settingsLocked: { quick_css: '' },
      settingsLevels: {
        settings: { noSuchSetting: 'hidden' },
        panels: { 'no-such-panel': 'advanced' },
        parts: { 'profile.no-such-part': 'hidden', pronouns: 'hidden' },
        pages: { 'no-such-page': 'hidden' },
      },
    });

    expect(errors).toEqual([
      'settingsDefaults.noSuchSetting: no such setting',
      'settingsLocked.quick_css: no such setting',
      'settingsLevels.settings.noSuchSetting: no such setting',
      'settingsLevels.panels.no-such-panel: no such panel',
      'settingsLevels.parts.profile.no-such-part: no such part',
      'settingsLevels.parts.pronouns: no such part',
      'settingsLevels.pages.no-such-page: no such page',
    ]);
  });

  it('refuses a value a setting does not take and a level that does not exist', () => {
    const { errors } = review(catalog, {
      settingsDefaults: { theme: 'sepia', pageZoom: 9 },
      settingsLocked: { urlPreviews: 'yes' },
      settingsLevels: {
        default: 'secret',
        settings: { theme: 'gone' },
        panels: { font: true },
        parts: { 'profile.pronouns': 'never' },
        pages: { about: null },
      },
    });

    expect(errors).toEqual([
      'settingsDefaults.theme: "sepia" is not a value of this setting',
      'settingsDefaults.pageZoom: 9 is not a value of this setting',
      'settingsLocked.urlPreviews: "yes" is not a value of this setting',
      'settingsLevels.default: "secret" is not a level (shown, advanced, hidden)',
      'settingsLevels.settings.theme: "gone" is not a level (shown, advanced, hidden)',
      'settingsLevels.panels.font: true is not a level (shown, advanced, hidden)',
      'settingsLevels.parts.profile.pronouns: "never" is not a level (shown, advanced, hidden)',
      'settingsLevels.pages.about: null is not a level (shown, advanced, hidden)',
    ]);
  });

  it('refuses a level where it would do nothing, and says what to name instead', () => {
    const { errors } = review(catalog, {
      settingsLevels: {
        settings: { enterForNewline: 'hidden', codeLigatures: 'advanced', roomSort: 'hidden' },
        panels: { profile: 'hidden' },
      },
    });

    expect(errors).toEqual([
      'settingsLevels.settings.enterForNewline: drawn by the panel composer-enter: name that panel',
      'settingsLevels.settings.codeLigatures: no row of its own, the panel font draws it: name that panel',
      'settingsLevels.settings.roomSort: no row in the settings pages',
      'settingsLevels.panels.profile: drawn by its page account: name that page',
    ]);
  });

  it('refuses a level on the switch that shows the advanced settings', () => {
    const { errors, unnamed } = review(catalog, {
      settingsLevels: { settings: { advancedSettings: 'shown', theme: 'advanced' } },
    });

    expect(errors).toEqual([
      'settingsLevels.settings.advancedSettings: shows whenever a setting is advanced, no level reaches it',
    ]);
    expect(unnamed).not.toContain('setting advancedSettings');
    expect(review(catalog, {}).unnamed).not.toContain('setting advancedSettings');
  });

  it('refuses a level that puts that switch out of reach by hiding its page', () => {
    const levels = (settingsLevels: Record<string, unknown>) =>
      review(catalog, { settingsLevels }).errors;

    expect(levels({ pages: { developer: 'hidden' }, settings: { theme: 'advanced' } })).toEqual([
      'settingsLevels.pages.developer: hidden puts the switch that shows the advanced settings out of reach',
    ]);
    expect(levels({ pages: { developer: 'advanced' } })).toEqual([
      'settingsLevels.pages.developer: advanced puts the switch that shows the advanced settings out of reach',
    ]);
    expect(levels({ default: 'advanced', pages: { developer: 'hidden' } })).toHaveLength(1);
    expect(
      levels({ pages: { developer: 'hidden' }, parts: { 'profile.timezone': 'advanced' } })
    ).toHaveLength(1);
    // Without anything advanced there is no switch to reach.
    expect(levels({ pages: { developer: 'hidden' }, settings: { theme: 'hidden' } })).toEqual([]);
    expect(levels({ pages: { developer: 'shown' }, settings: { theme: 'advanced' } })).toEqual([]);
    // A setting and a page may share a name: each keeps its own level.
    expect(
      levels({
        settings: { language: 'advanced' },
        pages: { language: 'shown', developer: 'hidden' },
      })
    ).toHaveLength(1);
  });

  it('refuses anything that is not a settings policy', () => {
    expect(review(catalog, ['settingsDefaults']).errors).toEqual([
      'the policy is not a JSON object',
    ]);
    expect(
      review(catalog, {
        homeserverList: ['matrix.org'],
        settingsDefaults: 'dark',
        settingsLevels: { fields: {}, settings: ['theme'], parts: 'hidden' },
      }).errors
    ).toEqual([
      'homeserverList: not a key of a settings policy (settingsDefaults, settingsLocked, settingsLevels, hideCommunityLinks, links)',
      'settingsDefaults: not an object',
      'settingsLevels.fields: not one of default, settings, panels, parts, pages',
      'settingsLevels.settings: not an object',
      'settingsLevels.parts: not an object',
    ]);
  });

  it('accepts where the links of every build lead, next to its settings', () => {
    const { errors, warnings } = review(catalog, {
      hideCommunityLinks: true,
      links: {
        source: 'https://git.example/acme/sable',
        supportRoom: '#help:acme.example',
        terms: [{ text: 'Terms', url: 'https://acme.example/terms' }],
      },
      settingsDefaults: { theme: 'dark' },
    });

    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('refuses a link the app does not have, and a value it would drop for the link of Sable', () => {
    const { errors } = review(catalog, {
      hideCommunityLinks: 'yes',
      links: {
        homepage: 'https://acme.example',
        source: 'git.example/acme/sable',
        supportRoom: ' ',
      },
    });

    expect(errors).toEqual([
      'hideCommunityLinks: "yes" is neither true nor false',
      'links.homepage: no such link',
      'links.source: "git.example/acme/sable" is not a value of this link',
      'links.supportRoom: " " is not a value of this link',
    ]);
    expect(review(catalog, { links: ['source'] }).errors).toEqual(['links: not an object']);
  });

  it('lists what the policy does not name', () => {
    const { unnamed } = review(catalog, {
      settingsLevels: {
        settings: { theme: 'shown' },
        panels: { font: 'advanced' },
        parts: { 'profile.timezone': 'advanced' },
        pages: { about: 'shown' },
      },
    });

    expect(unnamed).toEqual(expect.arrayContaining(['setting layout', 'panel quick-css']));
    expect(unnamed).toEqual(expect.arrayContaining(['page appearance', 'page keyboard']));
    expect(unnamed).toEqual(
      expect.arrayContaining(['part profile.pronouns', 'part setup.pronouns'])
    );
    expect(unnamed).not.toContain('setting theme');
    expect(unnamed).not.toContain('panel font');
    expect(unnamed).not.toContain('part profile.timezone');
    expect(unnamed).not.toContain('page about');
    // Nothing a level cannot reach is asked for.
    expect(unnamed).not.toContain('setting enterForNewline');
    expect(unnamed).not.toContain('setting codeLigatures');
    expect(unnamed).not.toContain('panel profile');
  });

  it('warns about a level its page does not allow', () => {
    const { errors, warnings } = review(catalog, {
      settingsLevels: {
        settings: { theme: 'shown', highContrast: 'hidden' },
        panels: { font: 'shown' },
        pages: { appearance: 'advanced', accessibility: 'shown' },
      },
    });

    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      'settingsLevels.settings.theme: shown, but its page appearance is advanced',
      'settingsLevels.panels.font: shown, but its page appearance is advanced',
    ]);
  });

  it('warns about the level of a part that what holds it does not allow', () => {
    const { errors, warnings } = review(catalog, {
      settingsLevels: {
        panels: { personas: 'advanced' },
        parts: {
          'profile.timezone': 'shown',
          'profile.banner': 'advanced',
          'profile.pronouns': 'hidden',
          'personas.pronouns': 'shown',
          'personas.import-pronouns': 'hidden',
          'setup.pronouns': 'shown',
        },
        pages: { account: 'advanced' },
      },
    });

    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      'settingsLevels.parts.profile.timezone: shown, but its page account is advanced',
      'settingsLevels.parts.personas.pronouns: shown, but its panel personas is advanced',
    ]);
  });

  it('warns about a setting shown more than the one it needs', () => {
    const { warnings } = review(catalog, {
      settingsLevels: { settings: { showPronouns: 'hidden', pronounPillLimit: 'advanced' } },
    });

    expect(warnings).toEqual(
      expect.arrayContaining([
        'showPronounPills is shown, but it needs showPronouns, which is hidden',
        'pronounPillLimit is advanced, but it needs showPronouns, which is hidden',
      ])
    );
  });

  it('lists every setting, every panel and every page of this build once', () => {
    const lines = listing(review(catalog, {})).split('\n');
    const named = (kind: string) =>
      lines.flatMap((line) => line.trim().match(new RegExp(`^${kind} (\\S+)`))?.[1] ?? []);

    expect(named('setting').sort()).toEqual([...catalog.specs.keys()].sort());
    expect(named('panel').sort()).toEqual([...catalog.panels.keys()].sort());
    expect(named('part').sort()).toEqual([...catalog.parts.keys()].sort());
    expect(named('part')).toEqual(expect.arrayContaining(['profile.pronouns', 'setup.pronouns']));
    expect(named('page').sort()).toEqual([...catalog.pages.keys()].sort());
    expect(named('page')).toEqual(expect.arrayContaining(['account', 'devices', 'emotes']));
    expect(named('page')).toEqual(expect.arrayContaining(['keyboard', 'about', 'desktop']));
  });

  it('names pages and sections as the settings do under the policy', () => {
    const lines = (policy: unknown) => listing(review(catalog, policy)).split('\n');
    const pronounsHidden = {
      showPronouns: 'hidden',
      showPronounPills: 'hidden',
      filterPronounsByLanguage: 'hidden',
      pronounPillLimit: 'hidden',
      pronounPillLength: 'hidden',
    };

    expect(lines({})).toContain('page developer  shown  not named  Developer');
    expect(lines({})).toContain('  Members & pronouns');
    expect(lines({})).not.toContain('  Members');

    const filed = lines({ settingsLevels: { settings: { ...pronounsHidden, theme: 'advanced' } } });
    expect(filed).toContain('page developer  shown  not named  Advanced');
    expect(filed).toContain('  Members');
    expect(filed).not.toContain('  Members & pronouns');
    // A review leaves nothing behind for the next one.
    expect(lines({})).toContain('page developer  shown  not named  Developer');
  });

  it('says of each of them where it is, what it is called and what the policy decides', () => {
    const text = listing(
      review(catalog, {
        settingsDefaults: { showPronouns: false },
        settingsLocked: { codeLigatures: true },
        settingsLevels: {
          default: 'advanced',
          settings: { showPronouns: 'hidden', highContrast: 'shown' },
          panels: { font: 'hidden' },
          parts: { 'profile.pronouns': 'hidden', 'room-cosmetics.pronouns': 'advanced' },
          pages: { accessibility: 'shown' },
        },
      })
    );
    const line = (start: string) =>
      text
        .split('\n')
        .find((entry) => entry.trim().startsWith(`${start} `))
        ?.trim()
        .split(/ {2,}/);

    expect(text.split('\n')[0]).toBe('level of what the policy does not name: advanced');
    expect(line('page accessibility')).toEqual([
      'page accessibility',
      'shown',
      'named',
      'Accessibility',
    ]);
    // Left unnamed, a page shows with the most visible of what it holds, or with what it draws.
    expect(line('page timeline')).toEqual(['page timeline', 'advanced', 'not named', 'Timeline']);
    expect(line('page account')).toEqual(['page account', 'shown', 'not named', 'Account']);
    expect(line('page about')).toEqual(['page about', 'shown', 'not named', 'About']);
    expect(line('page developer')).toEqual(['page developer', 'shown', 'not named', 'Advanced']);
    expect(line('setting advancedSettings')).toEqual([
      'setting advancedSettings',
      'shown',
      'no level',
      'built-in false',
      'Advanced settings',
    ]);
    expect(line('setting developerTools')?.slice(0, 3)).toEqual([
      'setting developerTools',
      'advanced',
      'not named',
    ]);
    expect(line('setting highContrast')).toEqual([
      'setting highContrast',
      'shown',
      'named',
      'built-in false',
      'Increase contrast',
    ]);
    expect(line('setting underlineLinks')).toEqual([
      'setting underlineLinks',
      'advanced',
      'not named',
      'built-in true',
      'Always underline links',
    ]);
    expect(line('setting showPronouns')).toEqual([
      'setting showPronouns',
      'hidden',
      'named',
      'default false',
      'built-in true',
      'Show pronouns',
    ]);
    expect(line('setting reducedMotion')).toEqual([
      'setting reducedMotion',
      'advanced',
      'not named',
      'built-in by platform',
      'Reduce motion',
    ]);
    expect(line('panel font')).toEqual([
      'panel font',
      'hidden',
      'named',
      'Regular font, Monospaced font, Display code ligatures',
    ]);
    expect(line('panel profile')?.slice(0, 3)).toEqual(['panel profile', 'shown', 'page account']);
    // A part left unnamed shows with what holds it, which the level of the rest may reach.
    expect(line('part profile.pronouns')).toEqual([
      'part profile.pronouns',
      'hidden',
      'named',
      'Pronouns',
    ]);
    expect(line('part profile.timezone')).toEqual([
      'part profile.timezone',
      'shown',
      'page account',
      'Timezone',
    ]);
    expect(line('part personas.import-pronouns')).toEqual([
      'part personas.import-pronouns',
      'advanced',
      'panel personas',
      'Extract pronouns from display names',
    ]);
    expect(line('part room-cosmetics.pronouns')).toEqual([
      'part room-cosmetics.pronouns',
      'advanced',
      'named',
      'Pronouns',
    ]);
    expect(line('part setup.pronouns')).toEqual([
      'part setup.pronouns',
      'shown',
      'not named',
      'Pronouns',
    ]);
    // The parts of a panel follow it, and those of other screens close the listing.
    const lines = text.split('\n').map((entry) => entry.trim());
    const at = (start: string) => lines.findIndex((entry) => entry.startsWith(start));
    expect(at('part profile.pronouns ')).toBe(at('panel profile ') + 1);
    expect(at('part personas.pronouns ')).toBe(at('panel personas ') + 1);
    expect(at('parts of screens outside the settings pages')).toBeGreaterThan(
      at('setting roomSort')
    );
    expect(at('part setup.pronouns ')).toBeGreaterThan(
      at('parts of screens outside the settings pages')
    );
    expect(line('setting enterForNewline')?.slice(0, 3)).toEqual([
      'setting enterForNewline',
      'advanced',
      'panel composer-enter',
    ]);
    expect(line('setting codeLigatures')).toEqual([
      'setting codeLigatures',
      'panel font',
      'locked true',
      'built-in true',
    ]);
    expect(line('setting roomSort')).toEqual(['setting roomSort', 'built-in "recent"']);
  });
});

describe('the settings policy of our builds', () => {
  it('names only settings, panels and pages this build has, with values they take', () => {
    expect(review(catalog, readPolicy(POLICY)).errors).toEqual([]);
  });

  it('turns recent threads in the sidebar and topics in direct messages off, as advanced settings', () => {
    expect(DEFAULTS).toMatchObject({ showActiveThreadsInSidebar: true, showDmTopics: true });
    expect(readPolicy(POLICY)).toMatchObject({
      settingsDefaults: { showActiveThreadsInSidebar: false, showDmTopics: false },
      settingsLevels: {
        settings: { showActiveThreadsInSidebar: 'advanced', showDmTopics: 'advanced' },
      },
    });
  });

  it('turns name colours off, which the code leaves on', () => {
    expect(DEFAULTS.colorNames).toBe(true);
    expect(readPolicy(POLICY)).toMatchObject({ settingsDefaults: { colorNames: false } });
  });

  it('keeps Home alone above the spaces, where the code shows the two other entries without it', () => {
    expect(DEFAULTS).toMatchObject({ showHome: false, showUnspaced: true, showDirect: true });
    expect(readPolicy(POLICY)).toMatchObject({
      settingsDefaults: { showHome: true, showUnspaced: false, showDirect: false },
    });
  });

  it('shows what a message says in its notification, which the code leaves out', () => {
    expect(DEFAULTS.notificationContent).toBe(false);
    expect(readPolicy(POLICY)).toMatchObject({ settingsDefaults: { notificationContent: true } });
  });

  it('leaves the latest reply out of thread summaries, which the code shows, as an advanced setting', () => {
    expect(DEFAULTS.showThreadLatestReply).toBe(true);
    expect(readPolicy(POLICY)).toMatchObject({
      settingsDefaults: { showThreadLatestReply: false },
      settingsLevels: { settings: { showThreadLatestReply: 'advanced' } },
    });
  });

  it('draws Home as one list with its periods marked, where the code groups, heads and sorts it, as advanced settings', () => {
    const home = {
      groupFavouritesInHome: false,
      showHomeRoomsHeading: false,
      showHomeSort: false,
      showHomeTimeSeparators: true,
    };
    const level = (key: string): [string, string] => [key, 'advanced'];

    expect(DEFAULTS).toMatchObject({
      groupFavouritesInHome: true,
      showHomeRoomsHeading: true,
      showHomeSort: true,
      showHomeTimeSeparators: false,
    });
    expect(readPolicy(POLICY)).toMatchObject({
      settingsDefaults: home,
      settingsLevels: { settings: Object.fromEntries(Object.keys(home).map(level)) },
    });
  });

  it('has a folded group hide all its rooms, of which the code keeps the open and unread ones, as an advanced setting', () => {
    expect(DEFAULTS.foldHidesAllRooms).toBe(false);
    expect(readPolicy(POLICY)).toMatchObject({
      settingsDefaults: { foldHidesAllRooms: true },
      settingsLevels: { settings: { foldHidesAllRooms: 'advanced' } },
    });
  });

  it('leaves the rooms with lowered notifications out of Home, which the code lists with the others, as an advanced setting', () => {
    expect(DEFAULTS.leaveLoweredRoomsOutOfHome).toBe(false);
    expect(readPolicy(POLICY)).toMatchObject({
      settingsDefaults: { leaveLoweredRoomsOutOfHome: true },
      settingsLevels: { settings: { leaveLoweredRoomsOutOfHome: 'advanced' } },
    });
  });

  it('counts the mentions of the messages a sync left out, which the code does not fetch, as an advanced setting', () => {
    expect(DEFAULTS.fillSyncGaps).toBe(false);
    expect(readPolicy(POLICY)).toMatchObject({
      settingsDefaults: { fillSyncGaps: true },
      settingsLevels: { settings: { fillSyncGaps: 'advanced' } },
    });
  });

  /** Where the policy of our builds leaves each of these settings, panels, parts and pages. */
  function decided(names: readonly string[]) {
    const { pages, outside, warnings } = review(catalog, readPolicy(POLICY));
    const listed = (entry: Entry) => ({
      name: `${entry.kind} ${entry.name}`,
      level: entry.level,
      policy: entry.policy,
    });
    const entries = [
      ...pages.flatMap((page) => [
        { name: `page ${page.id}`, level: page.level },
        ...page.sections.flatMap((section) => section.entries.map(listed)),
      ]),
      ...outside.map(listed),
    ];
    return { found: entries.filter((entry) => names.includes(entry.name)), warnings };
  }

  it('asks for pronouns nowhere and shows none, where the code asks for them in six places and shows them', () => {
    const asked = [
      'part profile.pronouns',
      'part profile.space-pronouns',
      'part personas.pronouns',
      'part personas.import-pronouns',
      'part setup.pronouns',
      'part room-cosmetics.pronouns',
    ];
    const everyPronounPart = [...catalog.parts.keys()]
      .filter((id) => id.includes('pronouns'))
      .map((id) => `part ${id}`);

    expect(everyPronounPart.sort()).toEqual([...asked].sort());
    expect(decided(asked).found).toEqual(
      asked.map((name) => ({ name, level: 'hidden', policy: '' }))
    );
    expect(DEFAULTS.showPronouns).toBe(true);
    expect(readPolicy(POLICY)).toMatchObject({
      settingsDefaults: { showPronouns: false },
      settingsLevels: { settings: { showPronouns: 'hidden' } },
    });
  });

  it('files the timezone, the biography, the banner and the other fields of the profile editor as advanced', () => {
    const names = [
      'part profile.timezone',
      'part profile.biography',
      'part profile.banner',
      'part profile.other-fields',
    ];

    expect(decided(names).found).toEqual(
      names.map((name) => ({ name, level: 'advanced', policy: '' }))
    );
  });

  it('files the saturation and the room list settings few people change as advanced, with the defaults of the code', () => {
    const names = [
      'setting saturation',
      'setting restoreLastRoom',
      'setting subspaceHierarchyLimit',
      'setting messagePreviews',
    ];

    expect(decided(names).found).toEqual(
      names.map((name) => ({ name, level: 'advanced', policy: '' }))
    );
  });

  it('files what a person tells the others of their activity, the blurring and the custom themes as advanced, with the defaults of the code', () => {
    const settings = [
      'setting sendTypingNotifications',
      'setting sendReadReceipts',
      'setting sendPresence',
      'setting blurMedia',
      'setting blurAvatars',
      'setting blurEmotes',
    ];
    const panels = ['panel presence-sharing', 'panel media-preview-privacy', 'panel custom-themes'];
    const { found } = decided([...settings, ...panels]);

    expect(found.filter((entry) => settings.includes(entry.name))).toEqual(
      settings.map((name) => ({ name, level: 'advanced', policy: '' }))
    );
    expect(found.filter((entry) => panels.includes(entry.name)).map(({ level }) => level)).toEqual([
      'advanced',
      'advanced',
      'advanced',
    ]);
  });

  it('files the delay before other devices are alerted as advanced, with the default of the code', () => {
    const name = 'setting pushInactiveTimeout';

    expect(decided([name]).found).toEqual([{ name, level: 'advanced', policy: '' }]);
  });

  it('shows no setting without the one it needs', () => {
    expect(decided([]).warnings).toEqual([]);
  });

  it('keeps the light or dark choice, the theme of the server and the app icon in the normal view of the themes', () => {
    const names = ['setting theme', 'setting deploymentTheme', 'panel app-icon'];

    expect(decided(names).found.map(({ level }) => level)).toEqual(['shown', 'shown', 'shown']);
  });

  /** The `config.json` a build of ours ships, as the app reads it: the policy, then the values
      of that build, laid over the one of the release by the script every build runs. */
  function shipped(...values: string[]) {
    const scratch = mkdtempSync(join(tmpdir(), 'settings-policy-'));
    try {
      const config = join(scratch, 'config.json');
      copyFileSync(join(process.cwd(), 'static/config.json'), config);
      const { status, stderr } = spawnSync(process.execPath, [APPLY, config, ...values], {
        encoding: 'utf8',
      });

      expect(stderr).not.toContain('Error');
      expect(status).toBe(0);
      return parseRuntimeConfig(readPolicy(config));
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }

  it('sends people to our room for support and for reports, and to our source code, where the code sends them to those of Sable', () => {
    const code = parseRuntimeConfig({});

    expect(supportRoom(code)).toBe('#general:sable.moe');
    expect(sourceUrl(code)).toBe('https://git.sable.moe/SableClient/sable-next');
    expect(readPolicy(POLICY)).toMatchObject({
      links: { supportRoom: '#sable:0k.io', source: 'https://github.com/0k/sable' },
    });
    for (const config of [shipped(), shipped(APP_VALUES)]) {
      expect(supportRoom(config)).toBe('#sable:0k.io');
      expect(reportTarget(config)).toEqual({ kind: 'room', room: '#sable:0k.io' });
      expect(sourceUrl(config)).toBe('https://github.com/0k/sable');
    }
  });

  it('offers neither to vote on features nor to donate, which the code offers for Sable', () => {
    const code = parseRuntimeConfig({});

    expect(featuresRoom(code)).toBe('#features:sable.moe');
    expect(donateUrl(code)).toBe('https://opencollective.com/sable');
    expect(readPolicy(POLICY)).toMatchObject({ hideCommunityLinks: true });
    for (const config of [shipped(), shipped(APP_VALUES)]) {
      expect(featuresRoom(config)).toBeNull();
      expect(donateUrl(config)).toBeNull();
    }
  });

  it('leaves the apps the links they add of their own: they look for updates where we publish ours', () => {
    expect(updateManifestUrl(shipped(APP_VALUES))).toBe(
      'https://raw.githubusercontent.com/0k/sable/update-manifest/latest.json'
    );
  });

  it('leaves the per-message profiles, and a privacy page with nothing left to show, out of the settings until advanced settings are on', () => {
    const context = { oauth: true, qrGrant: true };
    const { settingsLevels } = parseRuntimeConfig(readPolicy(POLICY));
    const listed = () =>
      settingsNavGroups
        .flatMap((group) => group.sections)
        .filter((id) => settingsPageShown(id, context));

    expect(decided(['page personas']).found).toEqual([
      { name: 'page personas', level: 'advanced' },
    ]);
    try {
      applySettingsLevels(settingsLevels);
      setPreference('advancedSettings', false);

      expect(listed()).not.toContain('personas');
      expect(listed()).not.toContain('privacy');
      expect(listed()).toEqual(expect.arrayContaining(['account', 'appearance', 'sidebar']));

      setPreference('advancedSettings', true);

      expect(listed()).toEqual(expect.arrayContaining(['privacy', 'personas']));
    } finally {
      applySettingsLevels(parseRuntimeConfig({}).settingsLevels);
      setPreference('advancedSettings', false);
    }
  });
});

/** `packaging/0k/list-settings.mjs` runs this to print a review. */
const report = process.env.SABLE_SETTINGS_REVIEW;

it.runIf(report)('writes the review of a policy where it is asked to', () => {
  const result = review(catalog, readPolicy(process.env.SABLE_SETTINGS_POLICY ?? POLICY));
  const { errors, warnings, unnamed } = result;

  writeFileSync(
    report ?? '',
    JSON.stringify({ listing: listing(result), errors, warnings, unnamed })
  );
});

describe.skipIf(report)('the command that lists the settings of this build', () => {
  const list = (...args: string[]) =>
    spawnSync(process.execPath, [join(process.cwd(), 'packaging/0k/list-settings.mjs'), ...args], {
      encoding: 'utf8',
    });

  it('prints what the policy of our builds does not name', { timeout: 120_000 }, () => {
    const { status, stdout, stderr } = list('--check');

    expect(stderr).not.toContain('Error');
    expect(status).toBe(0);
    expect(stdout.split('\n')).toEqual(
      expect.arrayContaining(['page account', 'panel app-icon', 'setting theme'])
    );
    expect(stdout.split('\n')).not.toContain('setting showPronouns');
    expect(stdout.split('\n')).not.toContain('part profile.pronouns');
    expect(stdout.split('\n')).not.toContain('page personas');
  });

  it(
    'lists what a policy decides, and fails when it names what this build does not have',
    {
      timeout: 120_000,
    },
    () => {
      const scratch = mkdtempSync(join(tmpdir(), 'settings-policy-'));
      try {
        const policy = join(scratch, 'policy.json');
        writeFileSync(
          policy,
          JSON.stringify({
            settingsLevels: {
              settings: { theme: 'advanced', noSuchSetting: 'hidden' },
              parts: { 'profile.timezone': 'advanced', 'profile.no-such-part': 'hidden' },
            },
          })
        );

        const { status, stdout, stderr } = list(policy);

        expect(status).toBe(1);
        expect(stderr).toContain('settingsLevels.settings.noSuchSetting: no such setting');
        expect(stderr).toContain('settingsLevels.parts.profile.no-such-part: no such part');
        expect(stdout).toMatch(/^page appearance {2}shown {2}not named {2}Appearance$/m);
        expect(stdout).toMatch(
          /^ +setting theme +advanced +named +built-in "system" +Light or dark$/m
        );
        expect(stdout).toMatch(/^ +part profile\.timezone +advanced +named +Timezone$/m);
        expect(stdout).toMatch(/^ +part setup\.pronouns +shown +not named +Pronouns$/m);
      } finally {
        rmSync(scratch, { recursive: true, force: true });
      }
    }
  );
});
