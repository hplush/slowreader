<script lang="ts">
  import type { Snippet } from 'svelte'

  import { trackKeyboard } from '../lib/keyboard.ts'
  import { pageTitle } from '../lib/page-title.ts'
  import ColumnArrow from './column-arrow.svelte'

  let {
    align = 'start',
    bottom = true,
    busy = false,
    children,
    padding,
    thin,
    title
  }: {
    align?: 'center' | 'start'
    bottom?: boolean
    busy?: boolean
    children: Snippet
    padding?: boolean
    thin?: boolean
    title: string | string[]
  } = $props()
</script>

<main
  id="page"
  class={{
    'is-center': align === 'center',
    'is-no-bottom': !bottom,
    'is-padding': padding,
    'is-thin': thin,
    'page': true
  }}
  {@attach pageTitle(title)}
  aria-busy={busy}
>
  <div class="page_center" {@attach trackKeyboard}>
    {@render children()}
  </div>
  <ColumnArrow border="menu" to="back" />
  <ColumnArrow border="popup" to="forward" />
</main>

<style>
  :global {
    .page {
      box-sizing: border-box;
      display: flex;
      width: calc(var(--safe-width) - var(--popup-size) - var(--navbar-width));
      min-height: var(--safe-height);
      padding: var(--navbar-padding) var(--page-padding) 1rem
        var(--page-padding);

      :root:has(:focus-visible) & {
        --hint-display: block;
      }

      &:has(:focus-visible) {
        --column-arrow-display: block;
      }

      &.is-padding {
        padding-top: 0.725rem;
      }

      &.is-center {
        width: auto;

        @media (--desktop) {
          align-items: center;
        }
      }

      @media (--no-desktop) {
        min-height: calc(100svh - var(--safe-top) - var(--bottom-panel-height));
      }

      @media (--mobile) {
        width: auto;
      }
    }

    .page_center {
      display: flex;
      flex-direction: column;
      width: stretch;
      max-width: var(--max-content-width);
      margin: 0 auto;

      .page.is-thin > & {
        max-width: var(--thin-content-width);
      }

      @media (--no-desktop) {
        .page:not(.is-no-bottom) > & {
          justify-content: flex-end;
        }

        &.is-keyboard {
          justify-content: flex-start;
        }
      }

      @media (--mobile) {
        max-width: none;
      }
    }
  }
</style>
