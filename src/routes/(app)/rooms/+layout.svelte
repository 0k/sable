<script lang="ts">
  import type { Snippet } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { homePathFor } from '#lib/rooms/permalink.js';

  let { children }: { children: Snippet } = $props();

  let home = $derived(homePathFor('unspaced', page.url));

  $effect(() => {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- homePathFor() resolves the route itself
    if (home !== null) void goto(home, { replace: true });
  });
</script>

{#if home === null}
  {@render children()}
{/if}
