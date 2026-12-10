import { expect, test } from 'vitest';

import { DEFAULTS } from '#lib/settings/definitions.js';

test('names are coloured by default', () => {
  expect(DEFAULTS.colorNames).toBe(true);
});
