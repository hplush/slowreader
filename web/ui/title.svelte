<script lang="ts">
  import type { Snippet } from 'svelte'

  import Icon from './icon.svelte'

  let {
    action,
    center = false,
    children,
    icon
  }: {
    action?: Snippet
    center?: boolean
    children: Snippet
    icon?: string
  } = $props()
</script>

<div class={{ 'is-center': center, 'title': true }}>
  <h1 class={{ 'is-icon': !!icon, 'title_text': true }}>
    {#if icon}
      <Icon path={icon} />
    {/if}
    {@render children()}
  </h1>
  {@render action?.()}
</div>

<style>
  :global {
    .title {
      display: flex;
      flex-shrink: 1;
      gap: 0.625rem;
      align-items: center;
      align-self: stretch;
      justify-content: space-between;

      &.is-center {
        justify-content: center;
        text-align: center;
      }
    }

    .title_text {
      flex-shrink: 1;
      font: var(--app-title-font);
      overflow-wrap: anywhere;

      &.is-icon {
        --icon-size: 1.5rem;

        display: flex;
        gap: 0.5rem;
        align-items: center;
      }
    }
  }
</style>
