<script lang="ts">
  import type { Snippet } from 'svelte'

  let { children }: { children: Snippet } = $props()
</script>

<div class="status-line" role="status">
  {@render children()}
</div>

<style>
  :global {
    .status-line {
      padding-inline-start: var(--control-padding);
      font: var(--control-secondary-font);
      color: var(--secondary-text-color);
    }
  }
</style>
