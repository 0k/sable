<script lang="ts">
  import { Dialog } from 'bits-ui';

  import type { SettingsCategory } from '#lib/settings/registry.js';
  import TooltipProvider from '#lib/ui/primitives/TooltipProvider.svelte';

  import SettingsCategorySections from './SettingsCategorySections.svelte';
  import SettingsNavigator from './SettingsNavigator.svelte';

  let { category }: { category: SettingsCategory } = $props();
</script>

<!-- The settings open on one page, without the preview some pages dock under their rows. -->
<TooltipProvider>
  <Dialog.Root open>
    <SettingsNavigator
      section={category.id}
      onSelect={() => {}}
      onBack={() => {}}
      onClose={() => {}}
    >
      {#snippet content()}
        <SettingsCategorySections {category} />
      {/snippet}
    </SettingsNavigator>
  </Dialog.Root>
</TooltipProvider>
