<script lang="ts">
  import { readingWarmth } from '@slowreader/core'
  import type { Snippet } from 'svelte'

  let {
    align = 'start',
    children,
    controls,
    gap = 'm',
    height = 'auto',
    justify = 'start',
    padding,
    reading,
    role,
    row = false,
    width = 'stretch',
    wrap = false
  }: {
    align?: 'baseline' | 'center' | 'end' | 'start' | 'stretch'
    children: Snippet
    controls?: string
    gap?: 'l' | 'm' | 'none' | 's' | 'xl' | 'xs' | 'xxl'
    height?: 'auto' | 'stretch'
    justify?: 'center' | 'end' | 'space-between' | 'start'
    padding?: 'xl'
    reading?: 'fast' | 'slow'
    role?: 'menu' | 'menuitem'
    row?: 'half-end' | 'half-if-fits' | 'if-fits' | boolean
    width?: 'auto' | 'stretch'
    wrap?: boolean
  } = $props()
</script>

<!-- tabindex on <div> makes focus to edit/delete simpler -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class={{
    'is-align-baseline': align === 'baseline',
    'is-align-center': align === 'center',
    'is-align-end': align === 'end',
    'is-align-start': align === 'start',
    'is-align-stretch': align === 'stretch',
    'is-gap-l': gap === 'l',
    'is-gap-m': gap === 'm',
    'is-gap-s': gap === 's',
    'is-gap-xl': gap === 'xl',
    'is-gap-xs': gap === 'xs',
    'is-gap-xxl': gap === 'xxl',
    'is-height-stretch': height === 'stretch',
    'is-justify-center': justify === 'center',
    'is-justify-end': justify === 'end',
    'is-justify-space-between': justify === 'space-between',
    'is-justify-start': justify === 'start',
    'is-neutral': reading && $readingWarmth[reading] === 'neutral',
    'is-padding-xl': padding === 'xl',
    'is-row': row === true,
    'is-row-half-end': row === 'half-end',
    'is-row-half-if-fits': row === 'half-if-fits',
    'is-row-if-fits': row === 'if-fits',
    'is-warm': reading && $readingWarmth[reading] === 'warm',
    'is-width-auto': width === 'auto',
    'is-width-stretch': width === 'stretch',
    'is-wrap': wrap,
    'stack': true
  }}
  aria-controls={controls}
  {role}
  tabindex={controls ? 0 : null}
>
  {@render children()}
</div>

<style>
  :global {
    .stack {
      display: flex;
      flex-direction: column;

      &[aria-controls] {
        border-radius: var(--base-radius);
      }

      &.is-align-start {
        align-items: flex-start;
      }

      &.is-align-center {
        align-items: center;
      }

      &.is-align-end {
        align-items: flex-end;
      }

      &.is-align-baseline {
        align-items: baseline;
      }

      &.is-align-stretch {
        align-items: stretch;
      }

      &.is-justify-center {
        justify-content: center;
      }

      &.is-justify-end {
        justify-content: flex-end;
      }

      &.is-justify-space-between {
        justify-content: space-between;
      }

      &.is-justify-start {
        justify-content: flex-start;
      }

      &.is-width-auto {
        width: auto;
      }

      &.is-width-stretch {
        width: stretch;
      }

      &.is-height-stretch {
        flex-grow: 1;
      }

      &.is-row {
        flex-direction: row;
        padding: 0 var(--stack-padding);
      }

      &.is-row-if-fits {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      }

      &.is-row-half-end {
        display: grid;
        grid-template-columns: 1fr 1fr;

        > * {
          grid-column: 2;
        }
      }

      &.is-row-half-if-fits {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
      }

      &.is-padding-xl {
        padding-block: 1.5rem;
      }

      &.is-wrap {
        flex-wrap: wrap;
      }

      &.is-gap-xxl {
        gap: 3rem;
      }

      &.is-gap-xl {
        gap: 1.5rem;
      }

      &.is-gap-l {
        gap: 1rem;
      }

      &.is-gap-m {
        gap: 0.625rem;
      }

      &.is-gap-xs {
        gap: 0.125rem;
      }

      &.is-gap-s {
        gap: 0.375rem;
      }
    }
  }
</style>
