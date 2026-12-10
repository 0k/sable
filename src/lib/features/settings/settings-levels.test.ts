// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest';

import { parseRuntimeConfig } from '#lib/config/runtime-config.js';
import { settingsLinkLabel } from '#lib/features/room/settings/settings-link-label.js';
import { t } from '#lib/i18n.js';
import { applySettingsLevels } from '#lib/settings/levels.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import { findCategory, settingsCategories, settingsPanels } from '#lib/settings/registry.js';

import { panelComponents, panelsFor } from './category-panels.js';
import { defaultSettingsSection } from './settings-navigation.js';
import { searchSettings } from './settings-search.js';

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

afterEach(() => {
  deploy({});
});

describe('the custom panels of a page', () => {
  const panels = (page: string, settings = context) =>
    panelsFor(page, settings).map((panel) => panel.id);

  it.each(LEVELS)(
    'hold a panel of level $level, advanced settings on: $advanced: $visible',
    ({ level, advanced, visible }) => {
      deploy({ panels: { 'quick-css': level } }, advanced);

      expect(panels('appearance').includes('quick-css')).toBe(visible);
      expect(panels('appearance')).toContain('chat-background');
    }
  );

  it.each(LEVELS)(
    'hold a panel the deployment does not name at the level of the rest: $level, advanced settings on: $advanced',
    ({ level, advanced, visible }) => {
      deploy({ default: level }, advanced);

      expect(panels('appearance').includes('quick-css')).toBe(visible);
    }
  );

  it('never hold a panel its platform leaves out', () => {
    deploy({ panels: { 'link-device': 'shown' } }, true);

    expect(panels('account', { oauth: true, qrGrant: false })).not.toContain('link-device');
    expect(panels('account')).toContain('link-device');
  });

  it('leave to its page what no panel draws: the search finds it whenever the page shows', () => {
    const pageDrawn = Object.entries(settingsPanels).flatMap(([page, declared]) =>
      declared.filter((panel) => !(panel.id in panelComponents)).map((panel) => ({ page, panel }))
    );
    deploy({ default: 'hidden' });

    expect(pageDrawn.map(({ panel }) => panel.id)).toEqual(['profile', 'security']);
    for (const { page, panel } of pageDrawn) {
      const anchors = new Set((panel.targets ?? []).map((target) => target.focusId));
      const rows = findCategory(page)?.targets?.filter((target) => anchors.has(target.focusId));
      expect(rows?.length, panel.id).toBe(anchors.size);
      expect(rows?.map((row) => row.supported?.(context) !== false)).not.toContain(false);
    }
  });
});

describe('the settings search', () => {
  const finds = (query: string, key: string) =>
    searchSettings(query, settingsCategories, t, context).some(
      (hit) => (hit.setting.focusId ?? hit.setting.key) === key
    );

  it('finds a setting and a panel while nothing hides them', () => {
    expect(finds('contrast', 'highContrast')).toBe(true);
    expect(finds('underline', 'underlineLinks')).toBe(true);
    expect(finds('quick css', 'quick-css')).toBe(true);
    expect(finds('light or dark', 'theme')).toBe(true);
  });

  it('leaves out what the deployment hides, and finds what is advanced once advanced settings are on', () => {
    const settingsLevels = {
      settings: { highContrast: 'hidden', underlineLinks: 'advanced' },
      panels: { 'quick-css': 'advanced' },
      pages: { appearance: 'advanced' },
    };

    deploy(settingsLevels);
    expect(finds('contrast', 'highContrast')).toBe(false);
    expect(finds('underline', 'underlineLinks')).toBe(false);
    expect(finds('quick css', 'quick-css')).toBe(false);
    expect(finds('light or dark', 'theme')).toBe(false);

    deploy(settingsLevels, true);
    expect(finds('contrast', 'highContrast')).toBe(false);
    expect(finds('underline', 'underlineLinks')).toBe(true);
    expect(finds('quick css', 'quick-css')).toBe(true);
    expect(finds('light or dark', 'theme')).toBe(true);
  });
});

describe('the advanced settings switch', () => {
  const found = (query: string) =>
    searchSettings(query, settingsCategories, t, context).find(
      (hit) => hit.setting.key === 'advancedSettings'
    );

  it('is found by the settings search, on a page that search and links call "Advanced"', () => {
    deploy({ settings: { highContrast: 'advanced' } });

    expect(found('advanced')?.category.id).toBe('developer');
    expect(t(found('advanced')?.category.name ?? '')).toBe('Advanced');
    expect(found('more settings')).toBeDefined();
    expect(settingsLinkLabel({ section: 'developer' })).toBe('Advanced');
    expect(settingsLinkLabel({ section: 'developer', focus: 'advanced-settings' })).toBe(
      'Advanced / Advanced settings'
    );
  });

  it('is not found, on a page still called "Developer", while nothing is filed as advanced', () => {
    deploy({ settings: { highContrast: 'hidden' } });

    expect(found('advanced')).toBeUndefined();
    expect(settingsLinkLabel({ section: 'developer' })).toBe('Developer');
    expect(settingsLinkLabel({ section: 'developer', focus: 'developer-tools' })).toBe(
      'Developer / Enable developer tools'
    );
  });
});

describe('a link to the members and pronouns section', () => {
  const pronounsHidden = {
    settings: {
      showPronouns: 'hidden',
      showPronounPills: 'hidden',
      filterPronounsByLanguage: 'hidden',
      pronounPillLimit: 'hidden',
      pronounPillLength: 'hidden',
    },
  };
  const label = () => settingsLinkLabel({ section: 'timeline', focus: 'members-pronouns' });

  it('names the section as its page does', () => {
    expect(label()).toBe('Timeline / Members & pronouns');

    deploy(pronounsHidden);
    expect(label()).toBe('Timeline / Members');
  });
});

describe('the page settings open on', () => {
  it('is the account page', () => {
    expect(defaultSettingsSection()).toBe('account');
  });

  it('is another page the deployment shows when it hides the account page', () => {
    deploy({ pages: { account: 'hidden' } });
    expect(defaultSettingsSection()).toBe('devices');

    deploy({ pages: { account: 'advanced', devices: 'hidden', appearance: 'hidden' } });
    const opened = defaultSettingsSection();
    expect(settingsCategories.map((category) => category.id)).toContain(opened);
    expect(['account', 'devices', 'appearance']).not.toContain(opened);

    deploy({ pages: { account: 'advanced', devices: 'hidden' } }, true);
    expect(defaultSettingsSection()).toBe('account');
  });
});
