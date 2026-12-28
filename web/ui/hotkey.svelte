<script lang="ts">
  import { getHint } from '../lib/hotkeys.ts'

  let { hotkey }: { hotkey: string } = $props()
</script>

<kbd class="hotkey">{getHint(hotkey)}</kbd>

<style lang="postcss">
  :global {
    .hotkey {
      box-sizing: border-box;
      min-width: 1.375rem;
      padding-inline: 0.375rem;
      font: var(--secondary-font);
      font-weight: var(--bold-weight);
      color: var(--text-color);
      text-align: center;
      white-space: nowrap;
      background: var(--hotkey-background);
      border-radius: 0.25rem;
    }
  }
</style>
