<script lang="ts">
  import type { Snippet } from 'svelte'

  import Icon from './icon.svelte'

  let {
    children,
    color,
    icon
  }: {
    children: Snippet
    color?: 'dangerous' | 'success' | 'warning'
    icon: string
  } = $props()
</script>

<strong
  class={{
    'iconed-text': true,
    'is-dangerous': color === 'dangerous',
    'is-success': color === 'success',
    'is-warning': color === 'warning'
  }}
>
  <Icon path={icon} />
  {@render children()}
</strong>

<style>
  :global {
    .iconed-text {
      display: inline-flex;
      gap: 0.125rem;
      align-items: center;
      font-weight: var(--bold-weight);
      white-space: nowrap;
      vertical-align: bottom;

      &.is-dangerous {
        color: var(--dangerous-text-color);
      }

      &.is-success {
        color: var(--success-text-color);
      }

      &.is-warning {
        color: var(--warning-text-color);
      }
    }
  }
</style>
