import { getAbortSignal } from 'svelte';
import { useCoreClient } from '#lib/core/context.js';
import type { BridgeView, RoomListItemView } from '#src/generated/protocol';

/** Hold the lookup result only while this room's exit actions are open. */
export function useRoomExitView(
  getRoom: () => RoomListItemView | null,
  isOpen: () => boolean
): () => RoomListItemView | null {
  const core = useCoreClient();
  const roomId = $derived.by(() => {
    const room = getRoom();
    return isOpen() && room?.state === 'joined' && room.bridge && !room.bridge.features_known
      ? room.room_id
      : null;
  });
  let loaded = $state.raw<{ roomId: string; bridge: BridgeView } | null>(null);

  $effect(() => {
    loaded = null;
    if (!roomId) return;
    const target = roomId;
    const signal = getAbortSignal();
    void core.rpc.rooms
      .listItem({ room_id: target, include_bridge_features: true })
      .then((result) => {
        if (!signal.aborted && result.room_id === target && result.bridge?.features_known) {
          loaded = { roomId: target, bridge: result.bridge };
        }
      })
      .catch((error: unknown) => {
        if (!signal.aborted) console.debug('[sable room] bridge capabilities unavailable', error);
      });
  });

  return () => {
    const room = getRoom();
    return room &&
      loaded &&
      loaded.roomId === roomId &&
      loaded.bridge.network === room.bridge?.network
      ? { ...room, bridge: loaded.bridge }
      : room;
  };
}
