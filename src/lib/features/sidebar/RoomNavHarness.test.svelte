<script lang="ts">
  import { untrack } from 'svelte';
  import { provideSpaceSidebar, type SpaceSidebar } from '#lib/spaces/sidebar-layout.svelte.js';
  import TooltipProvider from '#lib/ui/primitives/TooltipProvider.svelte';
  import RoomNav from './RoomNav.svelte';

  interface Props {
    onNavigate?: (href: string) => void;
    width?: number;
    collapsed?: boolean;
    roomId?: string;
    height?: number;
    pinnedSpaceIds?: ReadonlySet<string>;
    onTogglePin?: (roomId: string) => void;
    rail?: SpaceSidebar;
  }

  let { onNavigate, width, collapsed, roomId, height, pinnedSpaceIds, onTogglePin, rail }: Props =
    $props();

  const providedRail = untrack(() => rail);
  if (providedRail) provideSpaceSidebar(providedRail);
</script>

<TooltipProvider>
  {#if height === undefined}
    <RoomNav {onNavigate} {width} {collapsed} {roomId} {pinnedSpaceIds} {onTogglePin} />
  {:else}
    <div style:display="flex" style:flex-direction="column" style:height="{height}px">
      <RoomNav {onNavigate} {width} {collapsed} {roomId} />
    </div>
  {/if}
</TooltipProvider>
