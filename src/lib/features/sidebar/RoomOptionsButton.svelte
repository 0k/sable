<script lang="ts">
  import DotsThreeVerticalIcon from 'phosphor-svelte/lib/DotsThreeVerticalIcon';

  import { i18n } from '#lib/i18n.js';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';

  interface Props {
    open: boolean;
    label?: string;
    onToggle: (trigger: HTMLElement) => void;
  }

  let { open, label = i18n.t('room.menuLabel'), onToggle }: Props = $props();

  /* The menu may dismiss itself on the pointerdown of this very press, before the click:
     a press that started on an open menu only closes it. */
  let pressedOpen = false;
</script>

<IconButton
  variant="ghost"
  size="small"
  class="room-options-trigger room-menu-trigger selection-open"
  tabindex={-1}
  aria-hidden="true"
  {label}
  aria-haspopup="menu"
  aria-expanded={open}
  data-state={open ? 'open' : 'closed'}
  onpointerdown={() => {
    pressedOpen = open;
  }}
  onclick={(event) => {
    const wasOpen = pressedOpen;
    pressedOpen = false;
    if (wasOpen && !open) return;
    onToggle(event.currentTarget);
  }}
>
  <DotsThreeVerticalIcon />
</IconButton>
