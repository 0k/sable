<script lang="ts">
  import type { Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import { redirectPage } from '#lib/features/settings/page-redirect.svelte.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';

  let { children }: { children: Snippet } = $props();

  $effect(() => {
    if (!preferences.showHome) {
      void redirectPage(resolve('/(app)/rooms'));
    }
  });
</script>

{#if preferences.showHome}
  {@render children()}
{/if}
