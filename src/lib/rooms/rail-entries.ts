import { preferences } from '#lib/settings/preferences.svelte.js';

/** A rail entry whose rooms Home lists too, so a setting can hide it. */
export type HideableRailEntry = 'unspaced' | 'direct';

/** The rail keeps both entries while Home is off: their rooms would have no list left. */
export function railEntryHidden(entry: HideableRailEntry): boolean {
  if (!preferences.showHome) return false;
  return entry === 'direct' ? !preferences.showDirect : !preferences.showUnspaced;
}
