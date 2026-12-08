import type { RoomListItemView } from '#src/generated/protocol';
import { i18n } from '#lib/i18n.js';

export type BridgeRoomAction = 'delete' | 'block';

export function roomLeaveAction(room: RoomListItemView | null) {
  const bridge = room?.bridge;
  if (bridge?.features_known) {
    const { network } = bridge;
    if (bridge.leave_supported) {
      return {
        label: i18n.t('room.menuLeaveBridgeGroup', { network }),
        title: i18n.t('room.leaveBridgeGroupTitle', { network }),
        body: i18n.t('room.leaveBridgeGroupBody', { network }),
        confirm: i18n.t('room.leaveBridgeGroupConfirm'),
        destructive: true,
      };
    }
    const label = i18n.t('room.menuHideBridgeChat');
    return {
      label,
      title: i18n.t('room.hideBridgeChatTitle'),
      body: i18n.t('room.hideBridgeChatBody', { network }),
      confirm: label,
      destructive: false,
    };
  }
  return {
    label: room?.room_kind === 'space' ? i18n.t('room.menuLeaveSpace') : i18n.t('room.menuLeave'),
    title: i18n.t('room.leaveTitle', { name: room?.name ?? room?.room_id ?? '' }),
    body: i18n.t('room.leaveBody'),
    confirm: i18n.t('room.leaveConfirm'),
    destructive: true,
  };
}
