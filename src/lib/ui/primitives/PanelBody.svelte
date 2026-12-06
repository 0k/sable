<script lang="ts">
  import type { Snippet } from 'svelte';

  import { overlayScrollbar } from '#lib/ui/overlay-scrollbar.js';
  import { scrollHint } from '#lib/ui/scroll-hint.js';

  interface Props {
    padded?: boolean;
    toolbar?: Snippet;
    children: Snippet;
  }

  let { padded = false, toolbar, children }: Props = $props();
  let thumb = $state<HTMLElement>();
</script>

{#if toolbar}
  <div class="panel-toolbar">{@render toolbar()}</div>
{/if}
<div
  class={['panel-body', 'scrollbar-hidden', { padded }]}
  {@attach scrollHint}
  {@attach overlayScrollbar(thumb)}
>
  {@render children()}
</div>
<div class="overlay-scrollbar-thumb" aria-hidden="true" bind:this={thumb}></div>

<style>
  .panel-toolbar {
    display: grid;
    flex: none;
    gap: var(--space-200);
    padding: var(--space-300) var(--space-300) var(--space-200);
  }

  .panel-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .panel-body.padded {
    padding: var(--space-300);
  }
</style>
