// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

import { parseRuntimeConfig } from '#lib/config/runtime-config.js';
import { applySettingsLevels } from '#lib/settings/levels.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';

import ProfileCard from './ProfileCard.svelte';

test('Enter in a field continues, and a save error is shown in the status line', async () => {
  const user = userEvent.setup();
  const onContinue = vi.fn();
  const props = {
    userId: '@new:example.org',
    displayName: 'New',
    pronouns: '',
    nameColor: '',
    status: '',
    bannerPreview: null,
    avatarPreview: null,
    isSaving: false,
    error: 'Could not save',
    onDisplayName: vi.fn(),
    onPronouns: vi.fn(),
    onNameColor: vi.fn(),
    onStatus: vi.fn(),
    onBanner: vi.fn(),
    onAvatar: vi.fn(),
    onContinue,
  };
  render(ProfileCard, props);

  await user.type(screen.getByRole('textbox', { name: 'Display name' }), '{Enter}');

  expect(onContinue).toHaveBeenCalledOnce();
  expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
});

/** The profile step of the setup, as someone who has just made an account gets it. */
function newAccount() {
  return {
    userId: '@new:example.org',
    displayName: 'New',
    pronouns: '',
    nameColor: '',
    status: '',
    bannerPreview: null,
    avatarPreview: null,
    isSaving: false,
    error: null,
    onDisplayName: vi.fn(),
    onPronouns: vi.fn(),
    onNameColor: vi.fn(),
    onStatus: vi.fn(),
    onBanner: vi.fn(),
    onAvatar: vi.fn(),
    onContinue: vi.fn(),
  };
}

/** The level a deployment gives to the pronouns of the setup, and the "Advanced settings" switch. */
function deploy(parts: Record<string, string>, advanced = false): void {
  applySettingsLevels(parseRuntimeConfig({ settingsLevels: { parts } }).settingsLevels);
  setPreference('advancedSettings', advanced);
}

afterEach(() => {
  deploy({});
});

test('asks for pronouns while the deployment does not file them', () => {
  render(ProfileCard, newAccount());

  expect(screen.getByRole('textbox', { name: 'Pronouns' })).toBeInTheDocument();
});

test.each([
  { level: 'shown', advanced: false, visible: true },
  { level: 'shown', advanced: true, visible: true },
  { level: 'advanced', advanced: false, visible: false },
  { level: 'advanced', advanced: true, visible: true },
  { level: 'hidden', advanced: false, visible: false },
  { level: 'hidden', advanced: true, visible: false },
])(
  'pronouns filed as $level, advanced settings on: $advanced, are asked for: $visible',
  ({ level, advanced, visible }) => {
    deploy({ 'setup.pronouns': level }, advanced);
    render(ProfileCard, newAccount());
    const pronouns = screen.queryByRole('textbox', { name: 'Pronouns' });

    if (visible) expect(pronouns).toBeInTheDocument();
    else expect(pronouns).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Display name' })).toBeInTheDocument();
  }
);
