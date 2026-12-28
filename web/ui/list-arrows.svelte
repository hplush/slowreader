<script lang="ts">
  import {
    mdiArrowDownBold,
    mdiArrowLeftBold,
    mdiArrowLeftRightBold,
    mdiArrowRightBold,
    mdiArrowUpBold,
    mdiArrowUpDownBold
  } from '@mdi/js'

  import Icon from './icon.svelte'
</script>

{#snippet arrow(variant: string, icon: string)}
  <span class={['list-arrows_arrow', variant]}><Icon path={icon} /></span>
{/snippet}

<div class="list-arrows" aria-hidden="true">
  {@render arrow('is-up', mdiArrowUpBold)}
  {@render arrow('is-down', mdiArrowDownBold)}
  {@render arrow('is-vertical', mdiArrowUpDownBold)}
  {@render arrow('is-left', mdiArrowLeftBold)}
  {@render arrow('is-right', mdiArrowRightBold)}
  {@render arrow('is-horizontal', mdiArrowLeftRightBold)}
</div>

<style lang="postcss">
  :global {
    .list-arrows {
      pointer-events: none;
    }

    .list-arrows_arrow {
      @mixin focus-hint;

      --icon-size: 0.625rem;

      display: none;
      height: 0.75rem;
      padding: 0.0625rem 0 0.0625rem 0.125rem;
      border-start-start-radius: 0;
      border-end-start-radius: 0;

      [data-keyux-arrows~='up']:not([data-keyux-arrows~='down']) &.is-up,
      [data-keyux-arrows~='down']:not([data-keyux-arrows~='up']) &.is-down,
      [data-keyux-arrows~='up'][data-keyux-arrows~='down'] &.is-vertical,
      :root:has([aria-orientation='vertical'] [type='radio']:focus-visible)
        &.is-vertical,
      [data-keyux-arrows~='left']:not([data-keyux-arrows~='right']) &.is-left,
      [data-keyux-arrows~='right']:not([data-keyux-arrows~='left']) &.is-right,
      [data-keyux-arrows~='left'][data-keyux-arrows~='right'] &.is-horizontal,
      :root:has([aria-orientation='horizontal'] [type='radio']:focus-visible)
        &.is-horizontal {
        display: block;
      }
    }
  }
</style>
