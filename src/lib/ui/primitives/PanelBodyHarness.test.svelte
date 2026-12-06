<script lang="ts">
  import PanelBody from './PanelBody.svelte';

  let { rows }: { rows: number } = $props();
</script>

<aside
  style="display: flex; flex-direction: column; height: 300px; position: relative; width: 240px"
>
  <PanelBody>
    {#each { length: rows }, index (index)}
      <div class="row" style="height: 24px">Row {index}</div>
    {/each}
  </PanelBody>
</aside>
