import type { SettingsLevel, SettingsLevels } from '#lib/config/runtime-config.js';
import { preferences } from './preferences.svelte.js';
import type { SettingsPart } from './registry/parts.js';

/** Upstream's behaviour, and what a `config.json` without `settingsLevels` asks for. */
const EVERYTHING_SHOWN: SettingsLevels = {
  default: 'shown',
  settings: {},
  panels: {},
  parts: {},
  pages: {},
};

let levels = $state.raw(EVERYTHING_SHOWN);

/** A level only says where a setting shows. Its value, its default and its lock are
    untouched, so a hidden setting can still be changed from outside the settings pages. */
export function applySettingsLevels(next: SettingsLevels): void {
  levels = next;
}

function shows(level: SettingsLevel): boolean {
  return level === 'shown' || (level === 'advanced' && preferences.advancedSettings);
}

/** The switch that shows the advanced settings cannot be one of them: no level reaches it. */
export function showsSetting(key: string): boolean {
  return key === 'advancedSettings' || shows(levels.settings[key] ?? levels.default);
}

export function showsPanel(id: string): boolean {
  return shows(levels.panels[id] ?? levels.default);
}

/** A part left unnamed has no level of its own, not even the default one: it shows with
    what holds it, so that a deployment naming no part gets upstream's panels whole. */
export function showsPart(id: SettingsPart): boolean {
  const level = levels.parts[id];
  return level === undefined || shows(level);
}

/** A page left unnamed has no level of its own: it shows whenever it has something to show. */
export function showsPage(id: string): boolean {
  const level = levels.pages[id];
  return level === undefined || shows(level);
}

/** Whether turning advanced settings on can show anything. */
export function offersAdvancedSettings(): boolean {
  const named = [levels.settings, levels.panels, levels.parts, levels.pages].flatMap((names) =>
    Object.values(names)
  );
  return [levels.default, ...named].includes('advanced');
}
