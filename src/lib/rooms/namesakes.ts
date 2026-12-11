import type { RoomListItemView } from '#src/generated/protocol';

import { layoutSpaceIds } from '#lib/spaces/sidebar-layout.js';
import { useSpaceSidebar, type SpaceSidebar } from '#lib/spaces/sidebar-layout.svelte.js';

import { useRoomList } from './room-list.svelte.js';
import { listsRoom } from './spaces.js';

/** A room under the name one list shows it by. */
type ListedRoom = Pick<RoomListItemView, 'room_id' | 'display_name'>;

/**
 * The space to show after each room of one list whose name another room of that list also shows.
 * It is the space listing the room, the first on the rail when several do; a room in no space
 * gets none.
 */
export function namesakeSpaces(
  listed: Iterable<ListedRoom>,
  rooms: readonly RoomListItemView[],
  spaceOrder: readonly string[] = []
): Map<string, string> {
  const sharing = new Map<string, Set<string>>();
  for (const room of listed) {
    const roomIds = sharing.get(room.display_name) ?? new Set<string>();
    sharing.set(room.display_name, roomIds.add(room.room_id));
  }
  const namesakes = [...sharing.values()].flatMap((roomIds) =>
    roomIds.size > 1 ? [...roomIds] : []
  );
  const spaceNames = new Map<string, string>();
  if (namesakes.length === 0) return spaceNames;

  const spaces = rooms.filter(
    (room) => room.room_kind === 'space' && room.state === 'joined' && !room.is_tombstoned
  );
  const spacesListing = (roomId: string): RoomListItemView[] =>
    spaces.filter((space) =>
      space.space_children.some((edge) => edge.room_id === roomId && listsRoom(edge))
    );

  /** A subspace has the place of the nearest space above it that the rail holds. */
  function railPlace(spaceId: string): number {
    const seen = new Set<string>();
    let level = [spaceId];
    while (level.length > 0) {
      const places = level.map((id) => spaceOrder.indexOf(id)).filter((place) => place >= 0);
      if (places.length > 0) return Math.min(...places);
      for (const id of level) seen.add(id);
      level = level
        .flatMap((id) => spacesListing(id).map((space) => space.room_id))
        .filter((id) => !seen.has(id));
    }
    return Infinity;
  }

  for (const roomId of namesakes) {
    const listing = spacesListing(roomId);
    if (listing.length === 0) continue;
    const space = listing.reduce((best, other) =>
      railPlace(other.room_id) < railPlace(best.room_id) ? other : best
    );
    spaceNames.set(roomId, space.display_name);
  }
  return spaceNames;
}

/** A list can be shown where no rail is provided, and the getter of the rail throws there. */
function providedRail(): Pick<SpaceSidebar, 'items'> | null {
  try {
    return useSpaceSidebar();
  } catch (error) {
    if (error instanceof Error && error.message.includes('missing_context')) return null;
    throw error;
  }
}

/**
 * `namesakeSpaces` over the rooms of the client and the order of its rail, for the lists of a
 * component. Call it while the component initialises.
 */
export function useNamesakeSpaces(): (listed: Iterable<ListedRoom>) => Map<string, string> {
  const roomList = useRoomList();
  const rail = providedRail();
  return (listed) =>
    namesakeSpaces(listed, roomList.rooms, rail === null ? [] : layoutSpaceIds(rail.items));
}
