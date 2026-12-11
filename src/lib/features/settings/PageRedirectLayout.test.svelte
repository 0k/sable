<script lang="ts">
  import type { Snippet } from 'svelte';

  import { page } from '$app/state';

  import SettingsPanel from './SettingsPanel.svelte';

  let { children }: { children: Snippet } = $props();
</script>

<!-- The app layout opens the settings over its pages the same way. -->
{@render children()}
{#if page.state.settings}
  <SettingsPanel shallow section={page.state.settings.section} focus={page.state.settings.focus} />
{/if}
