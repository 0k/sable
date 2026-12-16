// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

import type { PersonaView } from '#src/generated/protocol';

vi.mock('#lib/core/context.js');

import PersonaEditor from './PersonaEditor.svelte';
import { parseRuntimeConfig } from '#lib/config/runtime-config.js';
import { testPersona } from '#lib/personas/persona.ts';
import { applySettingsLevels } from '#lib/settings/levels.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';

const persona: PersonaView = {
  ...testPersona,
  id: 'kris',
  display_name: 'Kris',
  triggers: [
    { prefix: 'k:', suffix: null, keep_trigger: false, alternate_avatar_id: null },
    { prefix: null, suffix: '-kr', keep_trigger: true, alternate_avatar_id: null },
  ],
};

test('removing a trigger keeps the remaining rows and saves them unchanged', async () => {
  const onSave = vi.fn(() => Promise.resolve());
  const user = userEvent.setup();
  render(PersonaEditor, { open: true, persona, onSave, onOpenChange: vi.fn() });

  const after = await screen.findAllByRole('textbox', { name: 'After' });
  const kept = after[1];
  expect(kept).toHaveValue('-kr');

  await user.click(screen.getAllByRole('button', { name: 'Remove this trigger' })[0]);

  expect(screen.getAllByRole('textbox', { name: 'After' })).toEqual([kept]);
  expect(kept).toHaveValue('-kr');

  await user.click(screen.getByRole('button', { name: 'Save' }));

  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({
      triggers: [{ prefix: null, suffix: '-kr', keep_trigger: true, alternate_avatar_id: null }],
    }),
    'kris',
    persona
  );
});

test('spaces inside a trigger survive saving while the outer edges are trimmed', async () => {
  const onSave = vi.fn(() => Promise.resolve());
  const user = userEvent.setup();
  render(PersonaEditor, { open: true, persona, onSave, onOpenChange: vi.fn() });

  const before = await screen.findAllByRole('textbox', { name: 'Before' });
  const after = await screen.findAllByRole('textbox', { name: 'After' });
  await user.clear(before[0]);
  await user.type(before[0], '  kr: ');
  await user.clear(after[1]);
  await user.type(after[1], ' -kr  ');
  await user.click(screen.getByRole('button', { name: 'Save' }));

  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({
      triggers: [
        { prefix: 'kr: ', suffix: null, keep_trigger: false, alternate_avatar_id: null },
        { prefix: null, suffix: ' -kr', keep_trigger: true, alternate_avatar_id: null },
      ],
    }),
    'kris',
    persona
  );
});

/** The level a deployment gives to the pronouns of a profile, and the "Advanced settings" switch. */
function deploy(parts: Record<string, string>, advanced = false): void {
  applySettingsLevels(parseRuntimeConfig({ settingsLevels: { parts } }).settingsLevels);
  setPreference('advancedSettings', advanced);
}

afterEach(() => {
  deploy({});
});

test('the pronouns of a profile show while the deployment does not file them', async () => {
  render(PersonaEditor, { open: true, persona, onSave: vi.fn(), onOpenChange: vi.fn() });

  expect(await screen.findByRole('textbox', { name: 'Pronouns' })).toBeInTheDocument();
});

test.each([
  { level: 'shown', advanced: false, visible: true },
  { level: 'shown', advanced: true, visible: true },
  { level: 'advanced', advanced: false, visible: false },
  { level: 'advanced', advanced: true, visible: true },
  { level: 'hidden', advanced: false, visible: false },
  { level: 'hidden', advanced: true, visible: false },
])(
  'the pronouns of a profile filed as $level, advanced settings on: $advanced, show: $visible',
  async ({ level, advanced, visible }) => {
    deploy({ 'personas.pronouns': level }, advanced);
    render(PersonaEditor, { open: true, persona, onSave: vi.fn(), onOpenChange: vi.fn() });
    await screen.findByRole('button', { name: 'Save' });
    const pronouns = screen.queryByRole('textbox', { name: 'Pronouns' });

    if (visible) expect(pronouns).toBeInTheDocument();
    else expect(pronouns).not.toBeInTheDocument();
    expect(screen.getAllByRole('textbox', { name: 'After' })).toHaveLength(2);
  }
);

test('the pronouns the deployment hides are saved as they were', async () => {
  // Read by the pronouns field as "they", in a language called "plural".
  const pronouns = [{ summary: 'they (plural)', language: null }];
  deploy({ 'personas.pronouns': 'hidden' });
  const onSave = vi.fn(() => Promise.resolve());
  const user = userEvent.setup();
  render(PersonaEditor, {
    open: true,
    persona: { ...persona, pronouns },
    onSave,
    onOpenChange: vi.fn(),
  });

  await user.click(await screen.findByRole('button', { name: 'Save' }));

  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ display_name: 'Kris', pronouns }),
    'kris',
    expect.anything()
  );
});
