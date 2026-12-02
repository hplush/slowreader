<script lang="ts">
  import type { UsageCategory } from '@slowreader/core'

  let {
    compact = false,
    parts
  }: { compact?: boolean; parts: UsageCategory['parts'] } = $props()
</script>

<span
  class="usage-bar"
  class:is-compact={compact}
  aria-hidden={compact ? 'true' : undefined}
>
  {#each parts as part (part.type)}
    <span
      style:--usage-width="max({part.width}%, var(--min-size))"
      class="usage-bar_part"
      class:is-fast={part.type === 'fast'}
      class:is-slow={part.type === 'slow'}
      title={compact ? undefined : part.label}
    >
      {#if !compact}
        <span class="sr-only">{part.label}</span>
      {/if}
    </span>
  {/each}
</span>

<style>
  :global {
    .usage-bar {
      display: flex;
      height: 0.75rem;
      overflow: hidden;
      background: var(--border-color);
      border-radius: var(--base-radius);

      &.is-compact {
        height: 0.375rem;
      }
    }

    .usage-bar_part {
      position: relative;
      width: var(--usage-width);

      &.is-slow {
        background: var(--usage-slow-color);
      }

      &.is-fast {
        background: var(--usage-fast-color);
      }
    }
  }
</style>
