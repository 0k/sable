<script lang="ts">
  import { page } from '$app/state';

  import { openSettingsOver } from './settings-navigation.js';

  const LISTS: Record<string, string> = {
    home: 'Home',
    rooms: 'Rooms outside spaces',
    direct: 'Direct messages',
    inbox: 'Inbox',
  };

  // `/(app)/home/[roomId]` is a page of the Home list.
  let list = $derived(LISTS[page.route.id?.split('/')[2] ?? ''] ?? '');
</script>

<!-- Each route has a page of its own in the app: one that replaces another is built anew. -->
{#key page.route.id}
  <main>
    <h1>{list}</h1>
    {#if page.params.roomId}
      <h2>{page.params.roomId}</h2>
    {/if}
    <output aria-label="Address">{page.url.pathname}{page.url.search}</output>
    <button
      type="button"
      onclick={(event) => {
        openSettingsOver(event, 'sidebar');
      }}>Settings</button
    >
  </main>
{/key}
