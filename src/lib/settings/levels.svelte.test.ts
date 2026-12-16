// @vitest-environment happy-dom

import { flushSync } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import { parseRuntimeConfig } from '#lib/config/runtime-config.js';
import { t } from '#lib/i18n.js';

import { DEFAULTS } from './definitions.js';
import { applySettingsLevels, offersAdvancedSettings, showsPart } from './levels.svelte.js';
import {
  applyDeploymentDefaults,
  applyDeploymentLocks,
  isLockedPreference,
  preferences,
  setPreference,
} from './preferences.svelte.js';
import { findCategory, findSettingsSection, type SettingsTargetDefinition } from './registry.js';

const context = { oauth: true, qrGrant: true };

/** Every level, with the "Advanced settings" switch off then on. */
const LEVELS = [
  { level: 'shown', advanced: false, visible: true },
  { level: 'shown', advanced: true, visible: true },
  { level: 'advanced', advanced: false, visible: false },
  { level: 'advanced', advanced: true, visible: true },
  { level: 'hidden', advanced: false, visible: false },
  { level: 'hidden', advanced: true, visible: false },
];

function deploy(settingsLevels: Record<string, unknown>, advanced = false): void {
  applySettingsLevels(parseRuntimeConfig({ settingsLevels }).settingsLevels);
  setPreference('advancedSettings', advanced);
}

function shows(target: SettingsTargetDefinition | undefined): boolean {
  if (!target) throw new Error('the registry has no such row');
  return target.supported?.(context) !== false;
}

function row(page: string, key: string): SettingsTargetDefinition | undefined {
  return findCategory(page)?.items.find((item) => item.key === key);
}

/** A row a custom panel adds to the settings search. */
function panelRow(page: string, focusId: string): SettingsTargetDefinition | undefined {
  return findCategory(page)?.targets?.find((target) => target.focusId === focusId);
}

afterEach(() => {
  deploy({});
  applyDeploymentLocks({});
});

describe('the level of a setting', () => {
  it.each(LEVELS)(
    '$level, advanced settings on: $advanced, shows it: $visible',
    ({ level, advanced, visible }) => {
      deploy({ settings: { highContrast: level } }, advanced);

      expect(shows(row('accessibility', 'highContrast'))).toBe(visible);
      expect(shows(row('accessibility', 'underlineLinks'))).toBe(true);
    }
  );

  it.each(LEVELS)(
    'is the level of the rest when the deployment does not name it: $level, advanced settings on: $advanced',
    ({ level, advanced, visible }) => {
      deploy({ default: level }, advanced);

      expect(shows(row('accessibility', 'highContrast'))).toBe(visible);
    }
  );

  it('wins over the level of the rest', () => {
    deploy({ default: 'hidden', settings: { highContrast: 'shown' } });

    expect(shows(row('accessibility', 'highContrast'))).toBe(true);
    expect(shows(row('accessibility', 'underlineLinks'))).toBe(false);
  });

  it('never shows a setting its platform leaves out', () => {
    deploy({ settings: { deploymentTheme: 'shown' } }, true);

    expect(shows(row('appearance', 'deploymentTheme'))).toBe(false);
  });

  it('follows the levels and the switch as they change', () => {
    const seen: boolean[] = [];
    const stop = $effect.root(() => {
      $effect(() => {
        seen.push(shows(row('accessibility', 'highContrast')));
      });
    });
    flushSync();
    deploy({ settings: { highContrast: 'advanced' } });
    flushSync();
    setPreference('advancedSettings', true);
    flushSync();
    stop();

    expect(seen).toEqual([true, false, true]);
  });
});

describe('the level of a custom panel', () => {
  it.each(LEVELS)(
    '$level, advanced settings on: $advanced, shows its rows: $visible',
    ({ level, advanced, visible }) => {
      deploy({ panels: { 'quick-css': level } }, advanced);

      expect(shows(panelRow('appearance', 'quick-css'))).toBe(visible);
      expect(shows(panelRow('appearance', 'chat-background'))).toBe(true);
    }
  );

  it.each(LEVELS)(
    'is the level of the rest when the deployment does not name it: $level, advanced settings on: $advanced',
    ({ level, advanced, visible }) => {
      deploy({ default: level }, advanced);

      expect(shows(panelRow('appearance', 'quick-css'))).toBe(visible);
    }
  );

  it('is the level of the settings the panel draws, whatever their own', () => {
    deploy({ panels: { 'composer-enter': 'hidden' }, settings: { enterForNewline: 'shown' } });
    expect(shows(row('composer', 'enterForNewline'))).toBe(false);

    deploy({ panels: { 'composer-enter': 'shown' }, settings: { enterForNewline: 'hidden' } });
    expect(shows(row('composer', 'enterForNewline'))).toBe(true);
  });

  it('never shows a panel its platform leaves out', () => {
    deploy({ panels: { 'link-device': 'shown' } }, true);

    const link = panelRow('account', 'link-device');
    expect(link?.supported?.({ oauth: true, qrGrant: false })).toBe(false);
    expect(link?.supported?.({ oauth: true, qrGrant: true })).toBe(true);
  });

  it('is the level of its page for what the page draws itself', () => {
    deploy({ default: 'hidden', pages: { devices: 'advanced' } });
    expect(shows(panelRow('account', 'account-profile'))).toBe(true);
    expect(shows(panelRow('devices', 'key-backup-heading'))).toBe(false);

    deploy({ default: 'hidden', pages: { devices: 'advanced' } }, true);
    expect(shows(panelRow('devices', 'key-backup-heading'))).toBe(true);

    deploy({ pages: { account: 'hidden' }, panels: { profile: 'shown' } });
    expect(shows(panelRow('account', 'account-profile'))).toBe(false);
  });
});

describe('the level of a page', () => {
  it.each(LEVELS)(
    '$level, advanced settings on: $advanced, shows its settings and panels: $visible',
    ({ level, advanced, visible }) => {
      deploy({ pages: { appearance: level } }, advanced);

      expect(shows(row('appearance', 'theme'))).toBe(visible);
      expect(shows(panelRow('appearance', 'quick-css'))).toBe(visible);
      expect(shows(row('accessibility', 'highContrast'))).toBe(true);
    }
  );

  it('hides a setting the deployment shows by name', () => {
    deploy({ pages: { appearance: 'hidden' }, settings: { theme: 'shown' } });

    expect(shows(row('appearance', 'theme'))).toBe(false);
  });

  it('caps nothing when the deployment does not name the page, whatever the level of the rest', () => {
    deploy({ default: 'hidden', settings: { highContrast: 'shown' }, panels: { font: 'shown' } });

    expect(shows(row('accessibility', 'highContrast'))).toBe(true);
    expect(shows(panelRow('appearance', 'font-family'))).toBe(true);
    expect(shows(row('appearance', 'theme'))).toBe(false);
  });
});

describe('the level of a part of a custom panel', () => {
  it.each(LEVELS)(
    '$level, advanced settings on: $advanced, shows it: $visible',
    ({ level, advanced, visible }) => {
      deploy({ parts: { 'profile.timezone': level } }, advanced);

      expect(showsPart('profile.timezone')).toBe(visible);
      expect(showsPart('profile.biography')).toBe(true);
    }
  );

  it.each(LEVELS)(
    'is not the level of the rest when the deployment does not name it: $level, advanced settings on: $advanced',
    ({ level, advanced }) => {
      deploy({ default: level }, advanced);

      expect(showsPart('profile.timezone')).toBe(true);
    }
  );

  it('is its own, whatever the deployment decides for a setting or a panel of the same name', () => {
    deploy({
      settings: { 'profile.timezone': 'hidden' },
      panels: { 'profile.timezone': 'hidden' },
      pages: { 'profile.timezone': 'hidden' },
    });

    expect(showsPart('profile.timezone')).toBe(true);
  });

  it('follows the levels and the switch as they change', () => {
    const seen: boolean[] = [];
    const stop = $effect.root(() => {
      $effect(() => {
        seen.push(showsPart('profile.timezone'));
      });
    });
    flushSync();
    deploy({ parts: { 'profile.timezone': 'advanced' } });
    flushSync();
    setPreference('advancedSettings', true);
    flushSync();
    stop();

    expect(seen).toEqual([true, false, true]);
  });
});

describe('the name of the members and pronouns section', () => {
  const PRONOUN_SETTINGS = [
    'showPronouns',
    'showPronounPills',
    'filterPronounsByLanguage',
    'pronounPillLimit',
    'pronounPillLength',
  ];
  const pronouns = (level: string) =>
    Object.fromEntries(PRONOUN_SETTINGS.map((key) => [key, level]));
  const name = () => t(findSettingsSection('members-pronouns')?.section.name ?? '');

  it('mentions pronouns while the deployment files nothing', () => {
    expect(name()).toBe('Members & pronouns');
  });

  it('drops pronouns once every pronoun setting is hidden', () => {
    deploy({ settings: pronouns('hidden') });
    expect(name()).toBe('Members');

    deploy({ settings: pronouns('hidden') }, true);
    expect(name()).toBe('Members');
  });

  it('drops pronouns while every pronoun setting is advanced, until advanced settings are on', () => {
    deploy({ settings: pronouns('advanced') });
    expect(name()).toBe('Members');

    deploy({ settings: pronouns('advanced') }, true);
    expect(name()).toBe('Members & pronouns');
  });

  it('mentions pronouns as long as one pronoun setting shows', () => {
    deploy({ settings: { ...pronouns('hidden'), pronounPillLimit: 'shown' } });
    expect(name()).toBe('Members & pronouns');

    deploy({ settings: { ...pronouns('hidden'), pronounPillLimit: 'advanced' } });
    expect(name()).toBe('Members');

    deploy({ settings: { ...pronouns('hidden'), pronounPillLimit: 'advanced' } }, true);
    expect(name()).toBe('Members & pronouns');
  });

  it('follows the level of the rest for the pronoun settings the deployment does not name', () => {
    deploy({ default: 'hidden' });
    expect(name()).toBe('Members');

    deploy({ default: 'advanced' }, true);
    expect(name()).toBe('Members & pronouns');
  });

  it('owes nothing to the other setting of the section', () => {
    deploy({ settings: { groupMembersByPresence: 'hidden' } });

    expect(name()).toBe('Members & pronouns');
  });

  it('follows the levels and the switch as they change', () => {
    const seen: string[] = [];
    const stop = $effect.root(() => {
      $effect(() => {
        seen.push(name());
      });
    });
    flushSync();
    deploy({ settings: pronouns('advanced') });
    flushSync();
    setPreference('advancedSettings', true);
    flushSync();
    stop();

    expect(seen).toEqual(['Members & pronouns', 'Members', 'Members & pronouns']);
  });
});

describe('a level says where a setting shows and nothing else', () => {
  it('leaves a hidden setting its deployment default and lets it change', () => {
    deploy({ settings: { pauseAnimationsWhenInactive: 'hidden' } });
    applyDeploymentDefaults({ pauseAnimationsWhenInactive: true });
    expect(shows(row('accessibility', 'pauseAnimationsWhenInactive'))).toBe(false);
    expect(preferences.pauseAnimationsWhenInactive).toBe(true);

    setPreference('pauseAnimationsWhenInactive', false);

    expect(preferences.pauseAnimationsWhenInactive).toBe(false);
    expect(isLockedPreference('pauseAnimationsWhenInactive')).toBe(false);
  });

  it('keeps the lock of a hidden setting', () => {
    deploy({ settings: { theme: 'hidden' } }, true);
    applyDeploymentLocks({ theme: 'dark' });

    setPreference('theme', 'light');

    expect(shows(row('appearance', 'theme'))).toBe(false);
    expect(isLockedPreference('theme')).toBe(true);
    expect(preferences.theme).toBe('dark');
  });

  it('shows a locked setting the deployment does not hide', () => {
    applyDeploymentLocks({ theme: 'dark' });

    expect(shows(row('appearance', 'theme'))).toBe(true);
  });
});

describe('the advanced settings switch', () => {
  const page = () => {
    const developer = findCategory('developer');
    if (!developer) throw new Error('the registry has no developer page');
    return developer;
  };
  const title = () => t(page().name);
  const SOMETHING_ADVANCED = [
    { default: 'advanced' },
    { settings: { theme: 'advanced' } },
    { panels: { font: 'advanced' } },
    { parts: { 'profile.timezone': 'advanced' } },
    { pages: { media: 'advanced' } },
  ];

  it('is an ordinary row with a hint, the first of its page, in a section of its own', () => {
    const [first] = page().items;
    const [section] = page().sections;

    expect(first).toMatchObject({ key: 'advancedSettings', type: 'boolean', section: section.id });
    expect(t(first.name)).toBe('Advanced settings');
    expect(t(first.description ?? '')).toBe('Shows more settings on every page.');
    expect(t(section.name)).toBe('Settings pages');
    expect(page().items.filter((item) => item.section === section.id)).toEqual([first]);
  });

  it.each(SOMETHING_ADVANCED)('shows, and names its page "Advanced", with %j', (levels) => {
    deploy(levels);

    expect(shows(row('developer', 'advancedSettings'))).toBe(true);
    expect(title()).toBe('Advanced');
  });

  it.each([
    {},
    {
      default: 'hidden',
      settings: { theme: 'hidden' },
      parts: { 'profile.pronouns': 'hidden' },
      pages: { media: 'shown' },
    },
  ])(
    'leaves the developer page as it is while the deployment files nothing as advanced: %j',
    (levels) => {
      deploy(levels);

      expect(shows(row('developer', 'advancedSettings'))).toBe(false);
      expect(title()).toBe('Developer');
    }
  );

  it('shows whatever level the deployment gives to it or to the rest', () => {
    deploy({ default: 'advanced' });
    expect(shows(row('developer', 'advancedSettings'))).toBe(true);
    expect(shows(row('developer', 'developerTools'))).toBe(false);

    deploy({ default: 'hidden', settings: { theme: 'advanced', advancedSettings: 'hidden' } });
    expect(shows(row('developer', 'advancedSettings'))).toBe(true);
  });

  it('leaves the developer tools their own switch, section and place below it', () => {
    deploy({ settings: { theme: 'advanced' } });
    const tools = page().items.find((item) => item.key === 'developerTools');

    expect(shows(tools)).toBe(true);
    expect(tools?.gatedBy).toBeUndefined();
    expect(page().items[0].gatedBy).toBeUndefined();
    expect(page().items.filter((item) => item.gatedBy === 'advancedSettings')).toEqual([]);
    expect(page().sections.slice(1, 3)).toEqual([
      { id: 'developer-status', name: 'settings.developerStatusTitle' },
      { id: 'developer-options', name: 'common.developerTools' },
    ]);
    setPreference('advancedSettings', true);
    expect(preferences.developerTools).toBe(false);
  });

  it('renames its page as the levels change', () => {
    const seen: string[] = [];
    const stop = $effect.root(() => {
      $effect(() => {
        seen.push(title());
      });
    });
    flushSync();
    deploy({ settings: { theme: 'advanced' } });
    flushSync();
    deploy({});
    flushSync();
    stop();

    expect(seen).toEqual(['Developer', 'Advanced', 'Developer']);
  });
});

describe('advanced settings', () => {
  it('are off until someone turns them on', () => {
    expect(DEFAULTS.advancedSettings).toBe(false);
  });

  it.each([
    [{}, false],
    [{ default: 'hidden', settings: { theme: 'hidden' }, pages: { developer: 'shown' } }, false],
    [{ parts: { 'profile.pronouns': 'hidden', 'profile.banner': 'shown' } }, false],
    [{ default: 'advanced' }, true],
    [{ settings: { theme: 'advanced' } }, true],
    [{ panels: { font: 'advanced' } }, true],
    [{ parts: { 'profile.timezone': 'advanced' } }, true],
    [{ pages: { developer: 'advanced' } }, true],
  ])('are offered only by a deployment that files something as advanced: %j', (levels, offered) => {
    deploy(levels);

    expect(offersAdvancedSettings()).toBe(offered);
  });
});
