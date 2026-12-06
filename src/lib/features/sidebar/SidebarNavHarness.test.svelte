<script lang="ts">
  import { untrack } from 'svelte';
  import type { CoreClient } from '#lib/core/client.svelte.js';
  import { provideRoomList, RoomList } from '#lib/rooms/room-list.svelte.js';
  import TooltipProvider from '#lib/ui/primitives/TooltipProvider.svelte';
  import { provideAlertProviders, type PriorityProvider } from './alerts';
  import SidebarNav from './SidebarNav.svelte';

  interface Props {
    mobile?: boolean;
    alerts?: PriorityProvider<unknown>[];
    core?: CoreClient;
  }

  let { mobile, alerts = [], core }: Props = $props();
  let roomNavWidth = $state(18);

  untrack(() => {
    if (core) provideRoomList(new RoomList(core));
    provideAlertProviders(alerts);
  });
</script>

<TooltipProvider>
  <div style:--room-nav-width={`${roomNavWidth}rem`}>
    <SidebarNav {mobile} bind:roomNavWidth />
  </div>
</TooltipProvider>
