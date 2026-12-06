<script lang="ts">
  import '#lib/ui/primitives/group-heading.css';
  import CategoryCaret from '#lib/ui/primitives/CategoryCaret.svelte';

  interface Props {
    label: string;
    closed: boolean;
    controls: string;
    onToggle: () => void;
  }

  let { label, closed, controls, onToggle }: Props = $props();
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
</button>

<style>
  .rooms-heading {
    height: var(--control-height-medium);
  }

  @media (--app-layout) {
    .rooms-heading {
      height: var(--control-height-small);
    }
  }
</style>
