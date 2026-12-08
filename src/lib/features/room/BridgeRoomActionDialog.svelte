<script lang="ts">
  import { page } from '$app/state';
  import type { RoomListItemView } from '#src/generated/protocol';
  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import { findRoomByPathId } from '#lib/rooms/room-list.svelte.js';
  import ConfirmDialog from '#lib/ui/primitives/ConfirmDialog.svelte';
  import { leaveRoomView } from './room-navigation.js';
  import type { BridgeRoomAction } from './room-exit-actions.js';

  interface Props {
    room: RoomListItemView;
    action: BridgeRoomAction;
    onClose: () => void;
  }

  let { room, action, onClose }: Props = $props();
  const core = useCoreClient();
  let busy = $state(false);
  let error = $state<string | null>(null);
  let bridge = $derived(room.bridge);
  let network = $derived(bridge?.network ?? '');
  let deleting = $derived(action === 'delete');

  async function confirm(): Promise<void> {
    if (busy || !bridge?.features_known || !(deleting ? bridge.delete_chat : bridge.block_user))
      return;
    const target = room;
    const deleteChat = deleting;
    busy = true;
    error = null;
    try {
      await core.rpc.messages.sendRawEvent({
        room_id: target.room_id,
        event_type: deleteChat ? 'com.beeper.delete_chat' : 'com.beeper.block_user',
        content: deleteChat ? {} : { block: true },
      });
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      error = i18n.t('room.bridgeActionFailed', { detail });
      return;
    } finally {
      busy = false;
    }
    onClose();
    if (deleteChat && findRoomByPathId([target], page.params.roomId)) {
      await leaveRoomView();
    }
  }
</script>

<ConfirmDialog
  open
  title={deleting
    ? i18n.t('room.deleteBridgeChatTitle', { network })
    : i18n.t('room.blockBridgeContactTitle', { network })}
  description={deleting
    ? bridge?.leave_supported
      ? i18n.t('room.deleteBridgeGroupBody', { network })
      : i18n.t('room.deleteBridgeChatBody', { network })
    : i18n.t('room.blockBridgeContactBody', { network })}
  confirmLabel={deleting
    ? i18n.t('room.deleteBridgeChatConfirm')
    : i18n.t('room.blockBridgeContactConfirm')}
  confirmDisabled={!bridge?.features_known || !(deleting ? bridge.delete_chat : bridge.block_user)}
  {busy}
  {error}
  onConfirm={confirm}
  onOpenChange={(open) => {
    if (!open) onClose();
  }}
/>
