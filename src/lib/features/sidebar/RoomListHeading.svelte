<script lang="ts">
  import '#lib/ui/primitives/group-heading.css';
  import type { UnreadCount } from '#lib/rooms/unread.js';
  import CategoryCaret from '#lib/ui/primitives/CategoryCaret.svelte';

  import RoomRowStatus from './RoomRowStatus.svelte';

  interface Props {
    label: string;
    closed: boolean;
    controls: string;
    onToggle: () => void;
    /** What the rooms of the group hold unread, when the heading stands for rooms it hides. */
    unread?: UnreadCount;
  }

  let { label, closed, controls, onToggle, unread }: Props = $props();
</script>

<button
  type="button"
  role="treeitem"
  aria-level="1"
  aria-selected="false"
  class="rooms-heading group-heading selection-layer"
  aria-expanded={!closed}
  data-state={closed ? 'closed' : 'open'}
  aria-controls={controls}
  onclick={onToggle}
>
  <CategoryCaret {closed} />
  <span class="rooms-heading-label group-heading-label">{label}</span>
  {#if unread}
    <RoomRowStatus
      counts={unread}
      dm={false}
      typing={false}
      collapsed={false}
      notifyMode={null}
      dotHidden={false}
    />
  {/if}
</button>

<style>
  .rooms-heading {
    height: var(--control-height-medium);
  }

  /* In the column of the badges of the rows, which end closer to the edge than a heading does. */
  .rooms-heading :global(.room-status) {
    margin-inline: auto calc(var(--space-100) - var(--space-200));
  }

  @media (--app-layout) {
    .rooms-heading {
      height: var(--control-height-small);
    }
  }
</style>
