import { untrack } from 'svelte';

import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';

/** Tells a redirect that another one started while it was under way. */
let redirects = 0;
let stopWatching: (() => void) | undefined;

function address({ pathname, search, hash }: Pick<URL, 'pathname' | 'search' | 'hash'>): string {
  return `${pathname}${search}${hash}`;
}

/**
 * The entry under the settings still has the address of the page they were opened over. Going
 * back to it only closes the settings for SvelteKit, which keeps the page it shows and reports
 * the address of the entry for it. The entry gets the address of that page instead.
 */
function restoreAddressOnClose(shown: string): void {
  // The `page.route` of the page at `shown` while the settings are open over it, whether they
  // were kept open or history returned to them. Any navigation of the page replaces it.
  let behind: typeof page.route | null = null;
  stopWatching?.();
  stopWatching = $effect.root(() => {
    $effect(() => {
      if (page.state.settings !== undefined) {
        behind = address(page.url) === shown ? page.route : null;
        return;
      }

      const kept = behind !== null && page.route === behind;
      behind = null;
      if (kept && address(page.url) !== shown) {
        // eslint-disable-next-line svelte/no-navigation-without-resolve -- an address SvelteKit resolved
        void goto(shown, { replace: true, reset: false, state: page.state });
      }
    });
  });
}

/**
 * Sends the page a layout renders to `path`, in place of its history entry.
 *
 * Settings opened over that page hold the entry a navigation replaces, which would close them.
 * They stay open instead, as they are: the page behind them becomes the one at `path`, then their
 * entry gets its address back.
 */
export async function redirectPage(path: string): Promise<void> {
  const state = untrack(() => page.state);
  const redirect = ++redirects;
  // eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller resolved `path`
  await goto(path, state.settings ? { replace: true, reset: false, state } : { replace: true });

  // A redirect started since puts the settings back itself, over the page it sends this one to.
  const { settings } = page.state;
  if (state.settings === undefined || settings === undefined || redirect !== redirects) return;

  const shown = address(page.url);
  const query = settings.focus === undefined ? '' : `?focus=${encodeURIComponent(settings.focus)}`;
  await goto(resolve(`settings/${settings.section}${query}`), {
    shallow: true,
    replace: true,
    state: page.state,
  });
  restoreAddressOnClose(shown);
}
