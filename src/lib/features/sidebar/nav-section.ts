import { resolve } from '$app/paths';

export type NavSectionKind = 'direct' | 'unspaced' | 'space' | 'home';

export interface NavSectionLabels {
  list: string;
  empty: string;
  title: string;
}

const LABELS: Record<NavSectionKind, NavSectionLabels> = {
  direct: { list: 'nav.chats', empty: 'nav.chatsEmpty', title: 'common.directMessages' },
  unspaced: { list: 'nav.rooms', empty: 'nav.unspacedEmpty', title: 'nav.unspaced' },
  space: { list: 'nav.rooms', empty: 'nav.roomsUnavailable', title: 'nav.space' },
  home: { list: 'nav.rooms', empty: 'nav.roomsUnavailable', title: 'nav.home' },
};

/** `pathname` is the page's full path, including the base path the app is served from. */
export function navSectionKind(pathname: string): NavSectionKind {
  if (pathname.startsWith(resolve('/(app)/direct'))) return 'direct';
  if (pathname.startsWith(resolve('/(app)/rooms'))) return 'unspaced';
  if (pathname.startsWith(`${resolve('/(app)').replace(/\/$/, '')}/space`)) return 'space';

  return 'home';
}

export function navSectionLabels(kind: NavSectionKind): NavSectionLabels {
  return LABELS[kind];
}
