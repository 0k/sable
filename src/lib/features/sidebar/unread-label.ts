import { i18n } from '#lib/i18n.js';
import type { UnreadCount } from '#lib/rooms/unread.js';

export function unreadLabel(count: UnreadCount | undefined): string | undefined {
  if (!count) return undefined;
  const unread = Math.max(count.unread, count.highlight);
  if (unread > 0) {
    // The badge can show either number, so the label names both.
    const messages = i18n.t('nav.unreadMessages', { count: unread });
    return count.highlight > 0
      ? `${messages}, ${i18n.t('nav.unreadMentions', { count: count.highlight })}`
      : messages;
  }
  return count.marked ? i18n.t('nav.markedUnread') : undefined;
}
