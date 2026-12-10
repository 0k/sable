import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));

import { parseRuntimeConfig } from '#lib/config/runtime-config.js';
import { core } from '#lib/core/__mocks__/context.js';
import { applySettingsLevels } from '#lib/settings/levels.svelte.js';
import { applyDeploymentLocks, setPreference } from '#lib/settings/preferences.svelte.js';
import { findCategory, settingsPanels, type SettingsCategory } from '#lib/settings/registry.js';
import { expectNoA11yViolations, ICONS_HIDDEN_BY_LAYOUT } from '#lib/test-support/a11y.js';

import SettingsCategorySections from './SettingsCategorySections.svelte';
import SettingsLevelsHarness from './SettingsLevelsHarness.test.svelte';
import SettingsNavigator from './SettingsNavigator.svelte';
import SettingsNavigatorHarness from './SettingsNavigatorHarness.test.svelte';
import SettingsSectionContent from './SettingsSectionContent.svelte';

function deploy(settingsLevels: Record<string, unknown>): void {
  applySettingsLevels(parseRuntimeConfig({ settingsLevels }).settingsLevels);
}

function category(id: string): SettingsCategory {
  const found = findCategory(id);
  if (!found) throw new Error(`the ${id} category is missing`);
  return found;
}

/** The titles of the sections a settings page shows, in order. */
function sectionTitles(container: Element): string[] {
  return [...container.querySelectorAll('h2[data-settings-outline]')].map((heading) =>
    heading.textContent.trim()
  );
}

function signIn(): void {
  Object.assign(core, { session: { user_id: '@me:example.org' }, encryption: null });
  core.commands = core;
}

async function openSettings() {
  await page.viewport(1280, 900);
  signIn();
  const screen = await render(SettingsNavigatorHarness, { component: SettingsNavigator });
  return { screen, nav: screen.getByRole('navigation', { name: 'Settings sections' }) };
}

/** The settings open on one of their pages: the navigation next to the rows of the page. */
async function openPage(id: string) {
  await page.viewport(1280, 900);
  signIn();
  const screen = await render(SettingsLevelsHarness, { category: category(id) });
  return { screen, nav: screen.getByRole('navigation', { name: 'Settings sections' }) };
}

afterEach(async () => {
  deploy({});
  applyDeploymentLocks({});
  setPreference('advancedSettings', false);
  setPreference('developerTools', false);
  localStorage.removeItem('sable-preferences');
  await page.viewport(414, 800);
});

test('a page shows its advanced rows once advanced settings are on, and never its hidden ones', async () => {
  deploy({ settings: { highContrast: 'hidden', underlineLinks: 'advanced' } });
  const screen = await render(SettingsCategorySections, { category: category('accessibility') });
  const shown = screen.getByRole('switch', { name: 'Always show image descriptions' });
  const advanced = screen.getByRole('switch', { name: 'Always underline links' });
  const hidden = screen.getByRole('switch', { name: 'Increase contrast' });

  await expect.element(shown).toBeVisible();
  expect(advanced.query()).toBeNull();
  expect(hidden.query()).toBeNull();

  setPreference('advancedSettings', true);

  await expect.element(advanced).toBeVisible();
  await expect.element(shown).toBeVisible();
  expect(hidden.query()).toBeNull();
});

test('a section left with no row to show leaves its page', async () => {
  deploy({
    settings: {
      nameColorCorrection: 'advanced',
      colorNames: 'advanced',
      renderRoomColors: 'advanced',
      renderProfileColors: 'advanced',
      nameColorsEverywhere: 'advanced',
    },
  });
  const screen = await render(SettingsCategorySections, { category: category('accessibility') });
  const heading = screen.getByRole('heading', { name: 'Name colours' });

  await expect.element(screen.getByRole('heading', { name: 'Motion' })).toBeVisible();
  expect(heading.query()).toBeNull();

  setPreference('advancedSettings', true);

  await expect.element(heading).toBeVisible();
});

test('a page shows its advanced panels once advanced settings are on, and never its hidden ones', async () => {
  deploy({ panels: { 'quick-css': 'advanced', 'chat-background': 'hidden' } });
  const screen = await render(SettingsCategorySections, { category: category('appearance') });
  const advanced = screen.getByText('Quick CSS', { exact: true });
  const hidden = screen.getByText('Chat background', { exact: true });

  await expect.element(screen.getByRole('button', { name: 'Light or dark' })).toBeVisible();
  expect(advanced.query()).toBeNull();
  expect(hidden.query()).toBeNull();

  setPreference('advancedSettings', true);

  await expect.element(advanced).toBeVisible();
  expect(hidden.query()).toBeNull();
});

test('the navigation leaves out a page the deployment hides and one left with nothing to show', async () => {
  const everyMediaSetting = Object.fromEntries(
    category('media').items.map((item) => [item.key, 'hidden'])
  );
  deploy({ pages: { accessibility: 'hidden' }, settings: everyMediaSetting });
  const { nav } = await openSettings();

  await expect.element(nav.getByRole('link', { name: 'Appearance' })).toBeVisible();
  await expect.element(nav.getByRole('link', { name: 'Account' })).toBeVisible();
  expect(nav.getByRole('link', { name: 'Accessibility' }).query()).toBeNull();
  expect(nav.getByRole('link', { name: 'Media' }).query()).toBeNull();
});

test('with everything unnamed advanced, the navigation keeps the pages that have something to show', async () => {
  deploy({ default: 'advanced', settings: { highContrast: 'shown' } });
  const { nav } = await openSettings();
  const empty = nav.getByRole('link', { name: 'Media' });

  await expect.element(nav.getByRole('link', { name: 'Accessibility' })).toBeVisible();
  await expect.element(nav.getByRole('link', { name: 'Account' })).toBeVisible();
  await expect.element(nav.getByRole('link', { name: 'About' })).toBeVisible();
  // The page of the switch that shows the rest stays within reach.
  await expect.element(nav.getByRole('link', { name: 'Advanced', exact: true })).toBeVisible();
  expect(empty.query()).toBeNull();

  setPreference('advancedSettings', true);

  await expect.element(empty).toBeVisible();
});

test('the navigation leaves out a group whose pages are all hidden', async () => {
  deploy({
    pages: { notifications: 'hidden', calls: 'hidden', search: 'hidden', developer: 'hidden' },
  });
  const { nav } = await openSettings();

  await expect.element(nav.getByRole('group', { name: 'Interface' })).toBeVisible();
  expect(nav.getByRole('group', { name: 'Behavior' }).query()).toBeNull();
});

test.each([
  [1280, 900],
  [412, 915],
])(
  'the navigation holds no advanced settings switch, only an "Advanced" page, at %s x %s',
  async (width, height) => {
    deploy({ settings: { highContrast: 'advanced' } });
    const { screen, nav } = await openSettings();
    await page.viewport(width, height);
    const field = screen.getByRole('searchbox', { name: 'Search settings' });

    await expect.element(nav.getByRole('link', { name: 'Advanced', exact: true })).toBeVisible();
    expect(nav.getByRole('link', { name: 'Developer' }).query()).toBeNull();
    expect(screen.getByRole('switch').elements()).toHaveLength(0);
    expect(screen.getByText('Advanced settings').elements()).toHaveLength(0);

    await userEvent.fill(field.element(), 'advanced settings');

    const found = screen.getByRole('link', { name: /Advanced settings/ });
    await expect.element(found).toBeVisible();
    expect(found.element().getAttribute('href')).toBe(
      '/settings/developer?focus=advanced-settings'
    );
    expect(found.element().textContent).toContain('In Advanced');
    expect(screen.getByRole('switch').elements()).toHaveLength(0);
  }
);

test('the "Advanced" page holds the advanced settings switch above the developer tools, each on its own', async () => {
  deploy({ pages: { media: 'advanced' }, settings: { highContrast: 'advanced' } });
  const { screen, nav } = await openPage('developer');
  const sections = screen.getByRole('list', { name: 'On this page: Advanced' });
  const advanced = screen.getByRole('switch', { name: 'Advanced settings' });
  const developerTools = screen.getByRole('switch', { name: 'Enable developer tools' });
  const needsDeveloperTools = screen.getByRole('switch', { name: 'Show hidden events' });
  const advancedPage = nav.getByRole('link', { name: 'Media' });

  await expect.element(nav.getByRole('link', { name: 'Advanced', exact: true })).toBeVisible();
  await expect
    .element(sections.getByRole('link', { name: 'Settings pages', exact: true }))
    .toBeVisible();
  await expect.element(sections.getByRole('link', { name: 'Developer tools' })).toBeVisible();
  expect(sectionTitles(screen.container)).toEqual(['Settings pages', 'Developer tools']);
  await expect.element(advanced).not.toBeChecked();
  await expect.element(screen.getByText('Shows more settings on every page.')).toBeVisible();
  await expect.element(developerTools).toBeEnabled();
  await expect.element(developerTools).not.toBeChecked();
  await expect.element(needsDeveloperTools).toBeDisabled();
  expect(advancedPage.query()).toBeNull();
  await expectNoA11yViolations(screen.container, { disableRules: ICONS_HIDDEN_BY_LAYOUT });

  await userEvent.click(advanced);

  await expect.element(advanced).toBeChecked();
  await expect.element(advancedPage).toBeVisible();
  await expect
    .poll(() => JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as unknown)
    .toMatchObject({ advancedSettings: true });
  await expect.element(developerTools).not.toBeChecked();
  await expect.element(needsDeveloperTools).toBeDisabled();

  await userEvent.click(advanced);

  await expect.element(advanced).not.toBeChecked();
  expect(advancedPage.query()).toBeNull();
  expect(sectionTitles(screen.container)).toEqual(['Settings pages', 'Developer tools']);
});

test('on a phone, the "Advanced" page is titled so and its switch shows the advanced settings', async () => {
  deploy({ pages: { media: 'advanced' }, settings: { highContrast: 'advanced' } });
  const { screen } = await openPage('developer');
  await page.viewport(412, 915);
  const content = screen.getByRole('region', { name: 'Advanced', exact: true });
  const advanced = content.getByRole('switch', { name: 'Advanced settings' });

  await expect.element(content).toBeVisible();
  await expect
    .element(content.getByRole('button', { name: 'Advanced', exact: true }))
    .toBeVisible();
  expect(screen.getByRole('region', { name: 'Developer' }).query()).toBeNull();
  expect(sectionTitles(screen.container)).toEqual(['Settings pages', 'Developer tools']);

  await userEvent.click(advanced);

  await expect.element(advanced).toBeChecked();
  await expect
    .element(content.getByRole('switch', { name: 'Enable developer tools' }))
    .not.toBeChecked();
});

test('the developer tools are enabled without advanced settings', async () => {
  // Their panels need more of the app than this page alone: left out, as a deployment can.
  const panels = Object.fromEntries(settingsPanels.developer.map((panel) => [panel.id, 'hidden']));
  deploy({ pages: { media: 'advanced' }, panels });
  const { screen, nav } = await openPage('developer');
  const advanced = screen.getByRole('switch', { name: 'Advanced settings' });
  const developerTools = screen.getByRole('switch', { name: 'Enable developer tools' });

  await userEvent.click(developerTools);

  await expect.element(developerTools).toBeChecked();
  await expect.element(screen.getByRole('switch', { name: 'Show hidden events' })).toBeEnabled();
  await expect.element(advanced).not.toBeChecked();
  expect(nav.getByRole('link', { name: 'Media' }).query()).toBeNull();
});

test('the developer page is titled "Advanced" and shows the switch once something is filed as advanced', async () => {
  deploy({ settings: { highContrast: 'advanced' } });
  signIn();
  const screen = await render(SettingsSectionContent, { section: 'developer' });

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Advanced', exact: true }))
    .toBeVisible();
  await expect.element(screen.getByRole('switch', { name: 'Advanced settings' })).toBeVisible();
  expect(screen.getByRole('heading', { level: 1, name: 'Developer' }).query()).toBeNull();
});

test("the developer page is upstream's while the deployment files nothing as advanced", async () => {
  deploy({ settings: { highContrast: 'hidden' } });
  signIn();
  const screen = await render(SettingsSectionContent, { section: 'developer' });

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Developer', exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByRole('switch', { name: 'Enable developer tools' }))
    .toBeVisible();
  expect(screen.getByRole('switch', { name: 'Advanced settings' }).query()).toBeNull();
  expect(sectionTitles(screen.container)).toEqual(['Developer tools']);
});

test('the navigation calls the developer page "Developer" while the deployment files nothing as advanced', async () => {
  deploy({ settings: { highContrast: 'hidden' } });
  const { nav } = await openSettings();

  await expect.element(nav.getByRole('link', { name: 'Developer', exact: true })).toBeVisible();
  expect(nav.getByRole('link', { name: 'Advanced', exact: true }).query()).toBeNull();
});

test('a deployment that locks advanced settings shows their switch as managed', async () => {
  deploy({ settings: { highContrast: 'advanced' } });
  applyDeploymentLocks({ advancedSettings: false });
  const screen = await render(SettingsCategorySections, { category: category('developer') });

  await expect.element(screen.getByRole('switch', { name: 'Advanced settings' })).toBeDisabled();
  await expect.element(screen.getByText('Managed by your organization')).toBeVisible();
  await expect
    .element(screen.getByRole('switch', { name: 'Enable developer tools' }))
    .toBeEnabled();
});

test.each(['accessibility', 'no-such-page'])(
  'the address of a hidden page opens what the address of an unknown one opens: %s',
  async (section) => {
    deploy({ pages: { accessibility: 'hidden' } });
    signIn();
    const screen = await render(SettingsSectionContent, { section });

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Devices & encryption' }))
      .toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Accessibility' }).query()).toBeNull();
  }
);

test('the address of a page opens it while the deployment shows it', async () => {
  signIn();
  const screen = await render(SettingsSectionContent, { section: 'accessibility' });

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Accessibility' }))
    .toBeVisible();
});

test('the address of a hidden page opens another page when the deployment hides security too', async () => {
  deploy({
    pages: { accessibility: 'hidden', devices: 'hidden', account: 'hidden', emotes: 'hidden' },
  });
  signIn();
  const screen = await render(SettingsSectionContent, { section: 'accessibility' });

  await expect.element(screen.getByRole('heading', { level: 1 })).toBeVisible();
  expect(screen.getByRole('heading', { level: 1, name: 'Accessibility' }).query()).toBeNull();
  expect(
    screen.getByRole('heading', { level: 1, name: 'Devices & encryption' }).query()
  ).toBeNull();
});

const PRONOUN_SETTINGS = [
  'showPronouns',
  'showPronounPills',
  'filterPronounsByLanguage',
  'pronounPillLimit',
  'pronounPillLength',
];

function pronouns(level: string): Record<string, string> {
  return Object.fromEntries(PRONOUN_SETTINGS.map((key) => [key, level]));
}

/** The timeline page open in the settings: its last section, on the page and in the navigation. */
async function openTimeline() {
  const { screen } = await openPage('timeline');
  const sections = screen.getByRole('list', { name: 'On this page: Timeline' });
  const named = (name: string) => ({
    heading: screen.getByRole('heading', { name, exact: true }),
    link: sections.getByRole('link', { name, exact: true }),
  });
  return { screen, members: named('Members'), membersAndPronouns: named('Members & pronouns') };
}

test('the members section mentions pronouns while the deployment files nothing', async () => {
  const { screen, members, membersAndPronouns } = await openTimeline();

  await expect.element(membersAndPronouns.heading).toBeVisible();
  await expect.element(membersAndPronouns.link).toBeVisible();
  await expect.element(screen.getByRole('switch', { name: 'Show pronouns' })).toBeVisible();
  expect(members.heading.query()).toBeNull();
  expect(members.link.query()).toBeNull();
});

test('the members section drops pronouns from its name once every pronoun setting is hidden', async () => {
  deploy({ settings: pronouns('hidden') });
  const { screen, members, membersAndPronouns } = await openTimeline();

  await expect.element(members.heading).toBeVisible();
  await expect.element(members.link).toBeVisible();
  await expect
    .element(screen.getByRole('switch', { name: 'Group members by presence' }))
    .toBeVisible();
  expect(membersAndPronouns.heading.query()).toBeNull();
  expect(membersAndPronouns.link.query()).toBeNull();
  expect(screen.getByText(/pronoun/i).elements()).toHaveLength(0);
});

test('the members section mentions pronouns only while advanced settings show its advanced pronoun settings', async () => {
  deploy({ settings: pronouns('advanced') });
  const { screen, members, membersAndPronouns } = await openTimeline();
  const pronounSwitch = screen.getByRole('switch', { name: 'Show pronouns' });

  await expect.element(members.heading).toBeVisible();
  await expect.element(members.link).toBeVisible();
  expect(membersAndPronouns.heading.query()).toBeNull();
  expect(membersAndPronouns.link.query()).toBeNull();
  expect(pronounSwitch.query()).toBeNull();

  setPreference('advancedSettings', true);

  await expect.element(membersAndPronouns.heading).toBeVisible();
  await expect.element(membersAndPronouns.link).toBeVisible();
  await expect.element(pronounSwitch).toBeVisible();
  expect(members.heading.query()).toBeNull();
  expect(members.link.query()).toBeNull();

  setPreference('advancedSettings', false);

  await expect.element(members.heading).toBeVisible();
  await expect.element(members.link).toBeVisible();
  expect(membersAndPronouns.heading.query()).toBeNull();
  expect(membersAndPronouns.link.query()).toBeNull();
});
