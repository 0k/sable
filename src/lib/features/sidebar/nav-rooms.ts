import type { RoomListItemView, Rpc } from '#src/generated/protocol';
import { listsRoom } from '#lib/rooms/spaces.js';
import type { UnreadBadgeCounts } from '#lib/ui/primitives/unread-badge.js';

export function claimedRoomIds(rooms: readonly RoomListItemView[]): Set<string> {
  return new Set(
    rooms
      .filter(isActiveSpace)
      .flatMap((space) => space.space_children.filter(listsRoom).map((child) => child.room_id))
  );
}

export function isActiveSpace(room: RoomListItemView): boolean {
  return room.room_kind === 'space' && room.state === 'joined' && !room.is_tombstoned;
}

/** The unread of several rooms as one badge shows it, each already under its own level. */
export function totalUnread(counts: Iterable<UnreadBadgeCounts>): Required<UnreadBadgeCounts> {
  const total = { unread: 0, notifying: 0, highlight: 0, room_mentions: 0, marked: false };
  for (const count of counts) {
    total.unread += count.unread;
    total.notifying += count.notifying ?? 0;
    total.highlight += count.highlight;
    total.room_mentions += count.room_mentions ?? 0;
    total.marked ||= count.marked ?? false;
  }
  return total;
}

export function markRoomsRead(
  rooms: Iterable<RoomListItemView | null | undefined>,
  timeline: Pick<Rpc['timeline'], 'markRead'>
): void {
  for (const room of rooms) {
    if (!room) continue;
    if (room.unread === 0 && room.notifying === 0 && room.highlight === 0 && !room.marked_unread)
      continue;
    if (!room.latest_event) continue;

    void timeline
      .markRead({
        room_id: room.room_id,
        event_id: null,
        thread_root: null,
        subscription: null,
        fully_read: true,
      })
      .catch((error: unknown) => {
        console.warn('[sable nav] mark as read failed', error);
      });
  }
}

export function markRoomUnread(
  roomId: string,
  timeline: Pick<Rpc['timeline'], 'markUnread'>
): void {
  void timeline.markUnread({ room_id: roomId, read_marker: null }).catch((error: unknown) => {
    console.warn('[sable nav] mark as unread failed', error);
  });
}
