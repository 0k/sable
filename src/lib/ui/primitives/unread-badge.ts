import type { RoomUnreadView } from '#src/generated/protocol';

export type UnreadBadgeMode = 'dot' | 'count';

export type UnreadBadgeCounts = Pick<RoomUnreadView, 'unread' | 'highlight'> &
  Partial<Pick<RoomUnreadView, 'marked' | 'notifying'>> & {
    room_mentions?: number | null;
  };

export interface UnreadBadgeSettings {
  showUnreadCounts: boolean;
  badgeCountDMsOnly: boolean;
  showPingCounts: boolean;
}

export interface UnreadBadgeView {
  mode: UnreadBadgeMode;
  count: number;
  highlight: boolean;
  tone: 'neutral' | 'room' | 'personal';
}

export function resolveUnreadBadge(
  counts: UnreadBadgeCounts | undefined,
  settings: UnreadBadgeSettings,
  dm = false
): UnreadBadgeView | null {
  if (counts === undefined) return null;

  const mention = counts.highlight > 0;
  const tone = !mention
    ? 'neutral'
    : counts.highlight > (counts.room_mentions ?? 0)
      ? 'personal'
      : 'room';
  if (counts.unread <= 0 && !mention) {
    return counts.marked ? { mode: 'dot', count: 0, highlight: false, tone } : null;
  }

  const all = dm ? settings.badgeCountDMsOnly : settings.showUnreadCounts;
  const notifying = counts.notifying ?? 0;
  const numeric = all || (mention ? settings.showPingCounts : notifying > 0);
  const count = all
    ? Math.max(counts.unread, counts.highlight)
    : mention
      ? counts.highlight
      : notifying || counts.unread;
  if (!numeric) return { mode: 'dot', count, highlight: mention, tone };
  return { mode: 'count', count, highlight: mention, tone };
}

export function hideQuietDot(
  badge: UnreadBadgeView | null,
  showUnreadDots: boolean
): UnreadBadgeView | null {
  if (showUnreadDots || badge === null) return badge;
  return badge.mode === 'dot' && !badge.highlight && badge.count > 0 ? null : badge;
}

export function formatUnreadCount(count: number, showEasterEggs = false): string {
  if (count <= 999) return String(count);
  if (count === 1000) return '1k';

  return showEasterEggs ? ':3' : '1k+';
}
