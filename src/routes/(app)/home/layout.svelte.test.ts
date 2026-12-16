// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { createRawSnippet, tick } from 'svelte';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));

import { goto } from '$app/navigation';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import { page } from '#lib/test-support/app-state.js';
import Layout from './+layout.svelte';

afterEach(() => {
  setPreference('showHome', false);
});

function renderHome() {
  return render(Layout, {
    children: createRawSnippet(() => ({ render: () => '<p>Home content</p>' })),
  });
}

test('redirects to rooms without rendering Home when disabled', async () => {
  setPreference('showHome', false);
  renderHome();
  await tick();

  expect(goto).toHaveBeenCalledWith('/rooms', { replace: true });
  expect(screen.queryByText('Home content')).not.toBeInTheDocument();
});

test('renders Home when enabled', async () => {
  setPreference('showHome', true);
  renderHome();
  await tick();

  expect(screen.getByText('Home content')).toBeInTheDocument();
  expect(goto).not.toHaveBeenCalled();
});

test('redirects when Home is disabled while open', async () => {
  setPreference('showHome', true);
  renderHome();
  await tick();

  setPreference('showHome', false);
  await tick();

  expect(goto).toHaveBeenCalledWith('/rooms', { replace: true });
  expect(screen.queryByText('Home content')).not.toBeInTheDocument();
});

test('moves to the rooms outside spaces under the settings open over Home, which stay open', async () => {
  setPreference('showHome', true);
  page.state.settings = { section: 'sidebar' };
  renderHome();
  await tick();

  setPreference('showHome', false);

  const state = { settings: { section: 'sidebar' } };
  await vi.waitFor(() => {
    expect(goto).toHaveBeenCalledTimes(2);
  });
  expect(goto).toHaveBeenNthCalledWith(1, '/rooms', { replace: true, reset: false, state });
  expect(goto).toHaveBeenNthCalledWith(2, '/settings/sidebar', {
    shallow: true,
    replace: true,
    state,
  });
});
