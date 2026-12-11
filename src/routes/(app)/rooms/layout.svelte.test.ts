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
  setPreference('showUnspaced', true);
});

function renderRooms(path: string) {
  visit(path);
  return render(Layout, {
    children: createRawSnippet(() => ({ render: () => '<p>Rooms content</p>' })),
  });
}

test('renders the rooms outside spaces while their rail entry is shown', async () => {
  setPreference('showHome', true);
  renderRooms('/rooms/!general%3Aexample.org');
  await tick();

  expect(screen.getByText('Rooms content')).toBeInTheDocument();
  expect(goto).not.toHaveBeenCalled();
});

test('opens the same room in Home while the rail hides the rooms outside spaces', async () => {
  setPreference('showHome', true);
  setPreference('showUnspaced', false);
  renderRooms('/rooms/%23general%3Aexample.org?timeline=events');
  await tick();

  expect(goto).toHaveBeenCalledWith('/home/%23general%3Aexample.org?timeline=events', {
    replace: true,
  });
  expect(screen.queryByText('Rooms content')).not.toBeInTheDocument();
});

test('opens Home instead of the list of rooms outside spaces the rail hides', async () => {
  setPreference('showHome', true);
  setPreference('showUnspaced', false);
  renderRooms('/rooms');
  await tick();

  expect(goto).toHaveBeenCalledWith('/home', { replace: true });
});

test('renders the rooms outside spaces while Home is off, whatever their entry is set to', async () => {
  setPreference('showUnspaced', false);
  renderRooms('/rooms/!general%3Aexample.org');
  await tick();

  expect(screen.getByText('Rooms content')).toBeInTheDocument();
  expect(goto).not.toHaveBeenCalled();
});

test('moves to Home when the rail entry is hidden while a room is open', async () => {
  setPreference('showHome', true);
  renderRooms('/rooms/!general%3Aexample.org');
  await tick();

  setPreference('showUnspaced', false);
  await tick();

  expect(goto).toHaveBeenCalledWith('/home/!general%3Aexample.org', { replace: true });
  expect(screen.queryByText('Rooms content')).not.toBeInTheDocument();
});

test('moves to Home under the settings open over a room, which stay open', async () => {
  setPreference('showHome', true);
  setPreference('showUnspaced', false);
  page.state.settings = { section: 'sidebar' };
  renderRooms('/rooms/!general%3Aexample.org');

  const state = { settings: { section: 'sidebar' } };
  await vi.waitFor(() => {
    expect(goto).toHaveBeenCalledTimes(2);
  });
  expect(goto).toHaveBeenNthCalledWith(1, '/home/!general%3Aexample.org', {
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
