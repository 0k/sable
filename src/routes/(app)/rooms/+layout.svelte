<script lang="ts">
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import { redirectPage } from '#lib/features/settings/page-redirect.svelte.js';
  import { homePathFor } from '#lib/rooms/permalink.js';

  let { children }: { children: Snippet } = $props();

  let home = $derived(homePathFor('unspaced', page.url));

  $effect(() => {
    if (home !== null) void redirectPage(home);
  });
</script>

{#if home === null}
  {@render children()}
{/if}
