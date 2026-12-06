import { expect, test, vi } from 'vitest';

// Sable served under a sub-path: every route sits below `/sub`.
vi.mock('$app/paths', () => ({
  resolve: (route: string) => `/sub${route.replace('/(app)', '') || '/'}`,
}));

import { navSectionKind } from './nav-section.js';

test('the section is found under the base path the app is served from', () => {
  expect(navSectionKind('/sub/direct/!room:example.org')).toBe('direct');
  expect(navSectionKind('/sub/rooms')).toBe('unspaced');
  expect(navSectionKind('/sub/space/!s:example.org/lobby')).toBe('space');
  expect(navSectionKind('/sub/home')).toBe('home');
});
