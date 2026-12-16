// @vitest-environment happy-dom

import { render, screen } from '@testing-library/svelte';
import { createRawSnippet, tick } from 'svelte';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('$app/state', () => import('#lib/test-support/app-state.js'));
vi.mock('$app/navigation', () => import('#lib/test-support/app-navigation.js'));

import { goto } from '$app/navigation';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import { page, visit } from '#lib/test-support/app-state.js';
import Layout from './+layout.svelte';

afterEach(() => {
  setPreference('showHome', false);
  setPreference('showDirect', true);
});

function renderDirect(path: string) {
  visit(path);
  return render(Layout, {
    children: createRawSnippet(() => ({ render: () => '<p>Direct content</p>' })),
  });
}

test('renders the direct messages while their rail entry is shown', async () => {
  setPreference('showHome', true);
  renderDirect('/direct/!dm%3Aexample.org');
  await tick();

  expect(screen.getByText('Direct content')).toBeInTheDocument();
  expect(goto).not.toHaveBeenCalled();
});

test('opens the same chat in Home while the rail hides the direct messages', async () => {
  setPreference('showHome', true);
  setPreference('showDirect', false);
  renderDirect('/direct/!dm%3Aexample.org?event=%24abc');
  await tick();

  expect(goto).toHaveBeenCalledWith('/home/!dm%3Aexample.org?event=%24abc', { replace: true });
  expect(screen.queryByText('Direct content')).not.toBeInTheDocument();
});

test('opens Home instead of the list of direct messages the rail hides', async () => {
  setPreference('showHome', true);
  setPreference('showDirect', false);
  renderDirect('/direct');
  await tick();

  expect(goto).toHaveBeenCalledWith('/home', { replace: true });
});

test('renders the direct messages while Home is off, whatever their entry is set to', async () => {
  setPreference('showDirect', false);
  renderDirect('/direct/!dm%3Aexample.org');
  await tick();

  expect(screen.getByText('Direct content')).toBeInTheDocument();
  expect(goto).not.toHaveBeenCalled();
});

test('moves to Home when the rail entry is hidden while a chat is open', async () => {
  setPreference('showHome', true);
  renderDirect('/direct/!dm%3Aexample.org');
  await tick();

  setPreference('showDirect', false);
  await tick();

  expect(goto).toHaveBeenCalledWith('/home/!dm%3Aexample.org', { replace: true });
  expect(screen.queryByText('Direct content')).not.toBeInTheDocument();
});

test('moves to Home under the settings open over a chat, which stay open', async () => {
  setPreference('showHome', true);
  setPreference('showDirect', false);
  page.state.settings = { section: 'sidebar' };
  renderDirect('/direct/!dm%3Aexample.org');

  const state = { settings: { section: 'sidebar' } };
  await vi.waitFor(() => {
    expect(goto).toHaveBeenCalledTimes(2);
  });
  expect(goto).toHaveBeenNthCalledWith(1, '/home/!dm%3Aexample.org', {
    replace: true,
    reset: false,
    state,
  });
  expect(goto).toHaveBeenNthCalledWith(2, '/settings/sidebar', {
    shallow: true,
    replace: true,
    state,
  });
});
