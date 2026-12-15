// @vitest-environment happy-dom

import { afterEach, expect, test, vi } from 'vitest';

const SPACE = '!space:example.org';

afterEach(() => {
  localStorage.clear();
  vi.resetModules();
});

/** A fresh start of the app, on what an earlier one stored. */
async function start(stored: { ungrouped?: string[] } = {}) {
  if (stored.ungrouped) {
    localStorage.setItem('sable-ungrouped-favourites', JSON.stringify(stored.ungrouped));
  }
  const settings = await import('#lib/settings/preferences.svelte.js');
  const grouping = await import('./favourite-grouping.svelte.js');
  const { roomListOptions } = await import('./room-list.svelte.js');
  return {
    ...settings,
    ...grouping,
    /** The lists the room list is asked to leave their favourites in. */
    ungroupedLists: () => roomListOptions().ungrouped_favourites,
  };
}

test('every list groups its favourites until told otherwise, Home included', async () => {
  const { groupsFavourites, ungroupedLists } = await start();

  expect(groupsFavourites('home')).toBe(true);
  expect(groupsFavourites(SPACE)).toBe(true);
  expect(ungroupedLists()).toEqual([]);
});

test('a deployment that turns the Home setting off leaves the favourites of Home, and of Home only, among its rooms', async () => {
  const { applyDeploymentDefaults, groupsFavourites, ungroupedLists } = await start();

  applyDeploymentDefaults({ groupFavouritesInHome: false });

  expect(groupsFavourites('home')).toBe(false);
  expect(groupsFavourites(SPACE)).toBe(true);
  expect(groupsFavourites('unspaced')).toBe(true);
  expect(ungroupedLists()).toEqual(['home']);
});

test('grouping the favourites from the list of Home wins over that default, as a choice of the setting', async () => {
  const { applyDeploymentDefaults, groupsFavourites, setGroupsFavourites, ...settings } =
    await start();
  applyDeploymentDefaults({ groupFavouritesInHome: false });

  setGroupsFavourites('home', true);

  expect(groupsFavourites('home')).toBe(true);
  expect(settings.ungroupedLists()).toEqual([]);
  expect(settings.preferences.groupFavouritesInHome).toBe(true);
  expect(settings.isExplicitPreference('groupFavouritesInHome')).toBe(true);

  setGroupsFavourites('home', false);

  expect(groupsFavourites('home')).toBe(false);
  expect(settings.ungroupedLists()).toEqual(['home']);
  expect(settings.preferences.groupFavouritesInHome).toBe(false);
});

test('ungrouping them from the list of Home is still stored with the choices of the other lists', async () => {
  const { groupsFavourites, setGroupsFavourites, ungroupedFavourites, ungroupedLists } =
    await start();

  setGroupsFavourites('home', false);

  expect(groupsFavourites('home')).toBe(false);
  expect(ungroupedLists()).toEqual(['home']);
  expect(ungroupedFavourites()).toEqual(['home']);
  expect(JSON.parse(localStorage.getItem('sable-ungrouped-favourites') ?? 'null')).toEqual([
    'home',
  ]);
});

test('a choice made in Home before it had a setting still counts', async () => {
  const { groupsFavourites, preferences, ungroupedLists } = await start({
    ungrouped: [SPACE, 'home'],
  });

  expect(preferences.groupFavouritesInHome).toBe(true);
  expect(groupsFavourites('home')).toBe(false);
  expect(ungroupedLists()).toEqual([SPACE, 'home']);
});

test('the setting, once chosen, decides for Home whatever was stored before', async () => {
  const { groupsFavourites, setPreference, ungroupedLists } = await start({
    ungrouped: ['home', SPACE],
  });

  setPreference('groupFavouritesInHome', true);

  expect(groupsFavourites('home')).toBe(true);
  expect(ungroupedLists()).toEqual([SPACE]);

  setPreference('groupFavouritesInHome', false);

  expect(groupsFavourites('home')).toBe(false);
  expect(ungroupedLists()).toEqual(['home', SPACE]);
});

test('the other lists keep a choice of their own, which the Home setting does not reach', async () => {
  const { applyDeploymentDefaults, groupsFavourites, setGroupsFavourites, ...settings } =
    await start();

  setGroupsFavourites(SPACE, false);

  expect(groupsFavourites(SPACE)).toBe(false);
  expect(settings.ungroupedLists()).toEqual([SPACE]);
  expect(settings.isExplicitPreference('groupFavouritesInHome')).toBe(false);

  applyDeploymentDefaults({ groupFavouritesInHome: false });

  expect(settings.ungroupedLists()).toEqual([SPACE, 'home']);

  setGroupsFavourites(SPACE, true);

  expect(groupsFavourites(SPACE)).toBe(true);
  expect(settings.ungroupedLists()).toEqual(['home']);
});

test('a deployment that locks the Home setting leaves the choice of its list without effect', async () => {
  const { applyDeploymentLocks, groupsFavourites, setGroupsFavourites, ...settings } =
    await start();
  applyDeploymentLocks({ groupFavouritesInHome: false });

  setGroupsFavourites('home', true);

  expect(groupsFavourites('home')).toBe(false);
  expect(settings.ungroupedLists()).toEqual(['home']);

  applyDeploymentLocks({ groupFavouritesInHome: true });
  setGroupsFavourites('home', false);

  expect(groupsFavourites('home')).toBe(true);
  expect(settings.ungroupedLists()).toEqual([]);
  expect(settings.ungroupedFavourites()).toEqual([]);
});
