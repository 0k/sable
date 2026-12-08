<script lang="ts">
  import type { RoomListItemView } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import ActionMenuItem from '#lib/ui/primitives/ActionMenuItem.svelte';
  import ProhibitIcon from 'phosphor-svelte/lib/ProhibitIcon';
  import SignOutIcon from 'phosphor-svelte/lib/SignOutIcon';
  import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
  import { roomLeaveAction, type BridgeRoomAction } from './room-exit-actions.js';

  interface Props {
    room: RoomListItemView | null;
    onLeave: () => void;
    onBridgeAction: (action: BridgeRoomAction) => void;
  }

  let { room, onLeave, onBridgeAction }: Props = $props();
  let bridge = $derived(room?.bridge);
  let leave = $derived(roomLeaveAction(room));
</script>

{#if bridge?.features_known && bridge.block_user}
  <ActionMenuItem destructive onSelect={() => onBridgeAction('block')}>
    <ProhibitIcon />
    {i18n.t('room.menuBlockBridgeContact', { network: bridge.network })}
  </ActionMenuItem>
{/if}
{#if bridge?.features_known && bridge.delete_chat}
  <ActionMenuItem destructive onSelect={() => onBridgeAction('delete')}>
    <TrashIcon />
    {i18n.t('room.menuDeleteBridgeChat', { network: bridge.network })}
  </ActionMenuItem>
{/if}
<ActionMenuItem destructive={leave.destructive} onSelect={onLeave}>
  <SignOutIcon />
  {leave.label}
</ActionMenuItem>
