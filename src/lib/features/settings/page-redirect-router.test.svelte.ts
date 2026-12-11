import { vi } from 'vitest';

interface GotoOptions {
  shallow?: boolean;
  replace?: boolean;
  reset?: boolean;
  state?: App.PageState;
}

const at = (path: string): URL => new URL(path, 'http://localhost');

/** What a redirect reads of SvelteKit's page, in the same reactive fields. */
export const page = new (class {
  url = $state.raw(at('/'));
  route = $state.raw<{ id: string | null }>({ id: null });
  state = $state.raw<App.PageState>({});
})();

let held: Promise<void> | null = null;

/** Keeps the next navigation under way until the returned function is called. */
export function holdNextNavigation(): () => void {
  let release!: () => void;
  held = new Promise((resolve) => {
    release = resolve;
  });
  return release;
}

/** A navigation shows another page; a shallow one only sets the state of the page shown. */
export const goto = vi.fn(async (href: string, options: GotoOptions = {}): Promise<void> => {
  const arriving = held;
  held = null;
  await arriving;
  if (!options.shallow) {
    page.url = at(href);
    page.route = { id: null };
  }
  page.state = options.state ?? {};
});

export function show(path: string, state: App.PageState = {}): void {
  page.url = at(path);
  page.route = { id: null };
  page.state = state;
}

/** Back onto an entry of the page shown: SvelteKit reports its address and state, and stays. */
export function returnTo(path: string, state: App.PageState = {}): void {
  page.url = at(path);
  page.state = state;
}

export function reset(): void {
  held = null;
  goto.mockClear();
  show('/');
}
