import { afterEach, describe, expect, it, vi } from 'vitest';

async function privacyItemKeys(): Promise<string[]> {
  vi.resetModules();
  const { settingsCategories } = await import('./registry');
  const privacy = settingsCategories.find((category) => category.id === 'privacy');
  return privacy?.items.map((item) => item.key) ?? [];
}

async function developerItemKeys(): Promise<string[]> {
  vi.resetModules();
  const { settingsCategories } = await import('./registry');
  const developer = settingsCategories.find((category) => category.id === 'developer');
  return developer?.items.map((item) => item.key) ?? [];
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('telemetry settings', () => {
  it('are absent from a build with no DSN', { timeout: 30_000 }, async () => {
    vi.stubEnv('VITE_SENTRY_DSN', '');
    const keys = await privacyItemKeys();
    expect(keys).not.toContain('errorReporting');
    expect(keys).not.toContain('sessionReplay');
  });

  it('appear once a DSN is configured', { timeout: 30_000 }, async () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://key@o1.ingest.sentry.io/1');
    const keys = await privacyItemKeys();
    expect(keys).toContain('errorReporting');
    expect(keys).toContain('sessionReplay');
  });
});

describe('developer settings', () => {
  it('includes the v1 developer tools switch', async () => {
    expect(await developerItemKeys()).toContain('developerTools');
  });
});

describe('setting sections', () => {
  it('file every row under a section its category declares', async () => {
    const { settingsCategories } = await import('./registry');
    for (const category of settingsCategories) {
      const declared = new Set(category.sections.map((section) => section.id));
      for (const item of category.items) {
        expect(declared, `${category.id}: ${item.key}`).toContain(item.section);
      }
    }
  });

  it('give every section an anchor no row or other section uses', async () => {
    const { settingFocusId, settingsCategories } = await import('./registry');
    const anchors = settingsCategories.flatMap((category) => [
      ...category.sections.map((section) => section.id),
      ...category.items.map((item) => settingFocusId(item.key)),
    ]);
    expect(new Set(anchors).size).toBe(anchors.length);
  });

  it('fold time and date into language and region', async () => {
    const { findCategory, findSettingByFocusId } = await import('./registry');
    expect(findCategory('time')).toBeUndefined();
    expect(findSettingByFocusId('clock-format')?.category.id).toBe('language');
  });
});

describe('select settings', () => {
  it('survive sanitization for every option value the registry declares', async () => {
    const [{ settingsCategories }, { preferences }, { sanitize }] = await Promise.all([
      import('./registry'),
      import('./preferences.svelte'),
      import('./definitions'),
    ]);
    const base = { ...preferences };

    for (const category of settingsCategories) {
      for (const item of category.items) {
        if (item.type !== 'select') continue;
        for (const option of item.options) {
          const stored: Record<string, unknown> = { [item.key]: option.value };
          expect(sanitize(stored, base)[item.key], `${item.key} = ${option.value}`).toBe(
            option.value
          );
        }
      }
    }
  });

  it('survive sanitization for the member sort set outside the registry', async () => {
    const [{ MEMBER_SORTS }, { preferences }, { sanitize }] = await Promise.all([
      import('#lib/rooms/member-listing.js'),
      import('./preferences.svelte'),
      import('./definitions'),
    ]);
    const base = { ...preferences };

    for (const option of MEMBER_SORTS) {
      const stored: Record<string, unknown> = { memberSort: option };
      expect(sanitize(stored, base).memberSort, `memberSort = ${option}`).toBe(option);
    }
  });
});

describe('notification settings', () => {
  it('offer one switch per lever, on every platform', { timeout: 30_000 }, async () => {
    vi.resetModules();
    const { settingsCategories } = await import('./registry');
    const notifications = settingsCategories.find((category) => category.id === 'notifications');
    const keys = notifications?.items.map((item) => item.key) ?? [];

    expect(keys).toContain('systemNotifications');
    expect(keys).not.toContain('desktopNotifications');
    expect([...new Set(keys)]).toEqual(keys);
  });

  it('gates alert details on their switches', { timeout: 30_000 }, async () => {
    vi.resetModules();
    const { settingsCategories } = await import('./registry');
    const notifications = settingsCategories.find((category) => category.id === 'notifications');
    const gates = new Map(
      (notifications?.items ?? []).map((item) => [item.key, item.gatedBy ?? null])
    );

    expect(gates.get('notificationSounds')).toBeNull();
    expect(gates.get('notificationContent')).toBeNull();
    expect(gates.get('notificationEncryptedContent')).toBe('notificationContent');
    expect(gates.get('backgroundNotificationSounds')).toBe('notificationSounds');
    expect(gates.get('systemNotifications')).toBeNull();
  });
});

describe('the settings of the rail entries above the spaces', () => {
  it('list the two other entries after Home, which they need', async () => {
    const { settingsCategories } = await import('./registry');
    const sidebar = settingsCategories.find((category) => category.id === 'sidebar');
    const rows = (sidebar?.items ?? [])
      .slice(0, 3)
      .map((item) => [item.key, item.section, item.type, item.gatedBy ?? null]);

    expect(rows).toEqual([
      ['showHome', 'sidebar', 'boolean', null],
      ['showUnspaced', 'sidebar', 'boolean', 'showHome'],
      ['showDirect', 'sidebar', 'boolean', 'showHome'],
    ]);
  });

  it('show both entries unless told otherwise, and are kept where the one of Home is', async () => {
    const { DEFAULTS, preferenceSpecs } = await import('./definitions');
    const kept = (key: string) => {
      const {
        key: _key,
        default: _default,
        ...scope
      } = preferenceSpecs().find((spec) => spec.key === key) ?? {};
      return scope;
    };

    expect(DEFAULTS).toMatchObject({ showUnspaced: true, showDirect: true });
    expect(kept('showHome')).toEqual({ type: 'boolean', account: true });
    expect(kept('showUnspaced')).toEqual(kept('showHome'));
    expect(kept('showDirect')).toEqual(kept('showHome'));
  });
});

describe('the settings of the list of Home', () => {
  const HOME_LIST = [
    'groupFavouritesInHome',
    'showHomeRoomsHeading',
    'showHomeSort',
    'showHomeTimeSeparators',
    'leaveLoweredRoomsOutOfHome',
  ] as const;

  it('follow those of the rail entries, each a switch that needs no other', async () => {
    const { settingsCategories } = await import('./registry');
    const sidebar = settingsCategories.find((category) => category.id === 'sidebar');
    const rows = (sidebar?.items ?? [])
      .slice(3, 10)
      .map((item) => [item.key, item.section, item.type, item.gatedBy ?? null]);

    expect(rows).toEqual([
      ...HOME_LIST.map((key) => [key, 'sidebar', 'boolean', null]),
      ['foldHidesAllRooms', 'sidebar', 'boolean', null],
      ['restoreLastRoom', 'sidebar', 'boolean', null],
    ]);
  });

  it('leave Home as it is until told otherwise, and are kept where the one of Home is', async () => {
    const { DEFAULTS, preferenceSpecs } = await import('./definitions');
    const kept = (key: string) => {
      const {
        key: _key,
        default: _default,
        ...scope
      } = preferenceSpecs().find((spec) => spec.key === key) ?? {};
      return scope;
    };

    expect(DEFAULTS).toMatchObject({
      groupFavouritesInHome: true,
      showHomeRoomsHeading: true,
      showHomeSort: true,
      showHomeTimeSeparators: false,
      leaveLoweredRoomsOutOfHome: false,
    });
    for (const key of HOME_LIST) expect(kept(key), key).toEqual(kept('showHome'));
  });

  it('are followed by the one of folded groups, which keeps them as they are until told otherwise', async () => {
    const { DEFAULTS, preferenceSpecs } = await import('./definitions');
    const { key: _key, ...fold } =
      preferenceSpecs().find((spec) => spec.key === 'foldHidesAllRooms') ?? {};

    expect(DEFAULTS.foldHidesAllRooms).toBe(false);
    expect(fold).toEqual({ type: 'boolean', default: false, account: true });
  });
});
