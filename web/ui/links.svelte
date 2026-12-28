<script lang="ts" module>
  import type { PopupLink } from '../stores/url-router.ts'

  export interface Link<ItemValue> extends Partial<PopupLink> {
    avatar?: { icon: string; round?: boolean; url: null | string }
    hint?: string
    href: string
    id: string
    item: ItemValue
    mark?: string
    markTitle?: string
    reading?: 'fast' | 'slow'
    variant?: 'dangerous' | 'normal' | 'read'
  }

  export interface LinkNote<ItemValue> {
    id: string
    item: ItemValue
    note: true
  }
</script>

<script generics="Value extends object" lang="ts">
  import { readingWarmth } from '@slowreader/core'
  import type { Snippet } from 'svelte'

  import { tabStop } from '../lib/tab-stop.ts'
  import Clickable from './clickable.svelte'
  import FeedAvatar from './feed-avatar.svelte'
  import Icon from './icon.svelte'

  let {
    anchor,
    current,
    id,
    item,
    jump = false,
    label,
    links,
    nested = false,
    note
  }: {
    anchor: string
    current?: string
    id?: string
    item: Snippet<[Value]>
    jump?: boolean
    label?: string
    links: (Link<Value> | LinkNote<Value>)[]
    nested?: boolean
    note?: Snippet<[Value]>
  } = $props()

  // Svelte crashes the whole app on equal keys, and some IDs are from
  // outside, like feed’s URL
  let keys = $derived.by(() => {
    let used = new Set<string>()
    return links.map((link, index) => {
      if (used.has(link.id)) return index
      used.add(link.id)
      return link.id
    })
  })
</script>

<ul
  {id}
  class="links"
  {@attach !nested && tabStop()}
  aria-label={label}
  data-keyux-jump={jump ? '' : null}
  role="menu"
>
  {#each links as i, index (keys[index])}
    <li role="none">
      {#if 'note' in i}
        <div class="links_note">
          {@render note?.(i.item)}
        </div>
      {:else}
        {let warmth = $derived(
          i.reading && i.variant !== 'dangerous'
            ? $readingWarmth[i.reading]
            : undefined
        )}
        <Clickable
          class={{
            'is-dangerous': i.variant === 'dangerous',
            'is-neutral': warmth === 'neutral',
            'is-read': i.variant === 'read',
            'is-warm': warmth === 'warm',
            'links_item': true
          }}
          aria-controls={i['aria-controls']}
          aria-current={current === i.id ? 'page' : null}
          aria-haspopup={i['aria-haspopup']}
          data-anchor={anchor}
          href={i.href}
          onblur={e => {
            if (nested) e.currentTarget.tabIndex = -1
          }}
          role="menuitem"
          tabindex={-1}
        >
          <span class="links_text">
            <span class="links_main">
              {#if i.avatar}
                <FeedAvatar
                  avatar={i.avatar.url}
                  icon={i.avatar.icon}
                  round={i.avatar.round}
                />
              {/if}
              {@render item(i.item)}
            </span>
            {#if i.hint}
              <span class="links_hint">{i.hint}</span>
            {/if}
          </span>
          {let icon = $derived(i.mark)}
          {#if icon}
            <div class="links_mark" title={i.markTitle}>
              <Icon path={icon} />
            </div>
          {/if}
        </Clickable>
      {/if}
    </li>
  {/each}
</ul>

<style lang="postcss">
  :global {
    .links {
      width: stretch;
      list-style: none;
    }

    .links_item {
      @mixin clickable;

      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.875rem var(--control-padding);
      margin-top: calc(-1 * var(--min-size));
      font: var(--control-font);
      overflow-wrap: anywhere;
      background: --tune-background(--flat-button);
      border: calc(var(--min-size) / 2) solid var(--flat-border-color);

      li:first-child & {
        margin-top: 0;
      }

      li:not(:last-child) > & {
        border-bottom: none;
      }

      @media (--mobile) {
        margin-inline: calc(-1 * var(--page-padding));
        padding-inline: var(--page-padding);
        border-inline: none;
      }

      @media (--no-mobile) {
        li:first-child & {
          margin-top: 0;
          border-radius: var(--base-radius) var(--base-radius) 0 0;
        }

        li:last-child & {
          border-radius: 0 0 var(--base-radius) var(--base-radius);
        }

        li:last-child:first-child & {
          border-radius: var(--base-radius);
        }
      }

      &:hover,
      &:active,
      &:focus-visible {
        background: --tune-background(--flat-button --flat-button-hover);
      }

      &:is(.is-neutral, .is-warm) {
        --current-background: var(--land-color);
      }

      &.is-read {
        color: var(--secondary-text-color);
        background: var(--current-background);

        &:not([aria-current='page']) {
          &:hover,
          &:active,
          &:focus-visible {
            background: --tune-background(--flat-button-hover);
          }
        }
      }

      &.is-dangerous:not([aria-current='page']) {
        background: --tune-background(--flat-button --colorize, --dangerous);

        &:hover,
        &:active,
        &:focus-visible {
          background: --tune-background(
            --flat-button --flat-button-hover --colorize,
            --dangerous
          );
        }
      }

      &:not([aria-current='page']):active {
        z-index: 1;
        padding-block: calc(0.875rem + var(--min-size))
          calc(0.875rem - var(--min-size));
        border-color: transparent;
        box-shadow: var(--pressed-shadow);
      }

      &[aria-current='page'] {
        z-index: 1;
        cursor: default;
        background: --tune-background(--current);
        border-color: transparent;
        box-shadow: var(--current-shadow);
      }
    }

    /* Same box as one-line link, so the list does not jump on replace */
    .links_note {
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: center;
      min-height: calc(1lh + 2 * 0.875rem - 2 * 0.25rem);
      padding: 0.25rem var(--control-padding);
      margin-top: calc(-1 * var(--min-size));
      font: var(--control-font);
      border-top: calc(var(--min-size) / 2) solid var(--flat-border-color);

      li:first-child & {
        margin-top: 0;
        border-block-start-color: transparent;
      }

      li:last-child & {
        border-bottom: calc(var(--min-size) / 2) solid transparent;
      }

      @media (--mobile) {
        margin-inline: calc(-1 * var(--page-padding));
        padding-inline: var(--page-padding);
      }
    }

    .links_text {
      display: flex;
      flex: 1 1 auto;
      gap: 0.25rem 0.5rem;
      align-items: center;
      justify-content: space-between;
      min-width: 0;

      @media (--mobile) {
        flex-wrap: wrap-reverse;
      }
    }

    .links_main {
      display: flex;
      flex: 1 1 auto;
      gap: 0.5rem;
      align-items: center;
      min-width: 0;
    }

    .links_hint {
      flex-shrink: 0;
      max-width: 50%;
      overflow: hidden;
      font: var(--secondary-font);
      line-height: 1.2;
      color: var(--secondary-text-color);
      text-overflow: ellipsis;
      white-space: nowrap;

      @media (--mobile) {
        max-width: 100%;
      }

      .links_item.is-dangerous & {
        color: var(--dangerous-text-color);
      }
    }

    .links_mark {
      display: flex;
      align-items: center;
      margin-inline-end: -0.625rem;

      .links_item:not([aria-current='page']):active & {
        translate: 0 1px;
      }

      .links_item:not([aria-current='page'], .is-read) & {
        opacity: 20%;
      }
    }
  }
</style>
