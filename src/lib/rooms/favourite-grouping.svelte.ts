import { SvelteSet } from 'svelte/reactivity';

import { readJson, writeJson } from '#lib/platform/local-json.js';
import {
  isExplicitPreference,
  isLockedPreference,
  preferences,
  setPreference,
} from '#lib/settings/preferences.svelte.js';

const STORAGE_KEY = 'sable-ungrouped-favourites';
/** The list of Home, whose grouping is also the `groupFavouritesInHome` setting. */
const HOME = 'home';

const ungrouped = new SvelteSet<string>(readJson(STORAGE_KEY, parseUngroupedFavourites, []));

export function parseUngroupedFavourites(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string');
}

export function ungroupedFavourites(): string[] {
  return [...ungrouped];
}

export function adoptUngroupedFavourites(views: string[]): void {
  ungrouped.clear();
  for (const view of views) ungrouped.add(view);
  persist();
}

function persist(): void {
  writeJson(STORAGE_KEY, [...ungrouped], '[sable nav] favourite grouping not stored');
}

export function groupsFavourites(view: string): boolean {
  return view === HOME ? homeGroupsFavourites() : !ungrouped.has(view);
}

export function setGroupsFavourites(view: string, grouped: boolean): void {
  if (view === HOME && isLockedPreference('groupFavouritesInHome')) return;
  if (grouped) ungrouped.delete(view);
  else ungrouped.add(view);
  persist();
  if (view === HOME) setPreference('groupFavouritesInHome', grouped);
}

/** Until its setting is chosen, a choice made in Home before the setting existed still counts. */
function homeGroupsFavourites(): boolean {
  const setting = preferences.groupFavouritesInHome;
  const chosen =
    isExplicitPreference('groupFavouritesInHome') || isLockedPreference('groupFavouritesInHome');
  return chosen ? setting : setting && !ungrouped.has(HOME);
}

/** The lists that keep their favourites among their rooms, as the room list is asked for them. */
export function ungroupedFavouriteLists(): string[] {
  const home = homeGroupsFavourites();
  const lists = [...ungrouped].filter((view) => view !== HOME || !home);
  return home || ungrouped.has(HOME) ? lists : [...lists, HOME];
}
