import type { Component } from 'svelte';

import { goto } from '$app/navigation';
// @ts-expect-error -- SvelteKit's client runtime comes without types
import { start } from '../../../../node_modules/@sveltejs/kit/src/runtime/client/client.js';

import DirectLayout from '../../../routes/(app)/direct/+layout.svelte';
import HomeLayout from '../../../routes/(app)/home/+layout.svelte';
import RoomsLayout from '../../../routes/(app)/rooms/+layout.svelte';
import Layout from './PageRedirectLayout.test.svelte';
import List from './PageRedirectList.test.svelte';

interface RouterApp {
  nodes: (() => Promise<{ component: Component<never>; universal: object }>)[];
  server_loads: number[];
  dictionary: Record<string, [leaf: number, layouts: number[]]>;
  matchers: object;
  hooks: {
    handleError: (input: { error: unknown }) => void;
    reroute: () => void;
    transport: object;
  };
  decode: () => undefined;
  decoders: object;
  encoders: object;
  hash: boolean;
  get_error_template: () => Promise<() => string>;
}

const [HOME, ROOMS, DIRECT, PAGE] = [2, 3, 4, 5];

// What SvelteKit generates from `src/routes`, for the three lists alone: each under its real
// layout, all under a layout that opens the settings over them the way the app layout does.
const app: RouterApp = {
  // The first two are the root layout and the error page.
  nodes: [Layout, List, HomeLayout, RoomsLayout, DirectLayout, List].map(
    (component) => () =>
      Promise.resolve({ component: component as Component<never>, universal: {} })
  ),
  server_loads: [],
  dictionary: {
    // The address the test runner loads the tests at.
    '/': [PAGE, []],
    '/(app)/inbox': [PAGE, []],
    '/(app)/home': [PAGE, [HOME]],
    '/(app)/home/[roomId]': [PAGE, [HOME]],
    '/(app)/rooms': [PAGE, [ROOMS]],
    '/(app)/rooms/[roomId]': [PAGE, [ROOMS]],
    '/(app)/direct': [PAGE, [DIRECT]],
    '/(app)/direct/[roomId]': [PAGE, [DIRECT]],
    '/(app)/settings/[section]': [PAGE, []],
  },
  matchers: {},
  hooks: {
    handleError: ({ error }) => {
      console.error(error);
    },
    reroute: () => {},
    transport: {},
  },
  decode: () => undefined,
  decoders: {},
  encoders: {},
  hash: false,
  get_error_template: () => Promise.resolve(() => ''),
};

/**
 * Starts SvelteKit's own router on these routes, once for the page: only it tells what closing
 * the settings and Back then show.
 */
export async function startApp(): Promise<void> {
  const target = document.createElement('div');
  document.body.append(target);
  await (start as (app: RouterApp, target: HTMLElement) => Promise<void>)(app, target);
}

export function visit(path: string, replace = false): Promise<void> {
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- the app has no base path
  return goto(path, { replace });
}
