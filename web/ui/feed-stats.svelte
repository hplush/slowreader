<script lang="ts">
  import { mdiAlertOutline, mdiSleep } from '@mdi/js'
  import {
    type FeedPopup,
    type FeedStats,
    type FeedStatsType,
    formatPercent,
    formatStatsCount,
    getFeedStatsBar,
    i18nFormat,
    organizeMessages as t
  } from '@slowreader/core'
  import type { StoreValue } from 'nanostores'

  import { hotkeyHint } from '../lib/hotkeys.ts'
  import type { PopupLink } from '../stores/url-router.ts'
  import Icon from './icon.svelte'
  import Label from './label.svelte'

  let {
    activity,
    hotkey,
    simplified,
    stats,
    variant,
    ...link
  }: Partial<PopupLink> & {
    activity?: StoreValue<FeedPopup['activity']>
    hotkey?: string
    simplified?: boolean
    stats: FeedStats
    variant: 'legend' | 'stacked'
  } = $props()

  let bar = $derived(getFeedStatsBar(stats))
  let likedOrOpenedShare = $derived(
    formatPercent($i18nFormat, bar.likedOrOpenedShare)
  )
  let dislikedShare = $derived(formatPercent($i18nFormat, bar.dislikedShare))

  function getLabel(type: FeedStatsType, count: number): string {
    if (type === 'liked') {
      return $t.statsLiked({ count })
    } else if (type === 'opened') {
      return $t.statsOpened({ count })
    } else if (type === 'disliked') {
      return $t.statsDisliked({ count })
    } else {
      return $t.statsOther({ count })
    }
  }
</script>

{#snippet number(text: string, label: string, type?: string)}
  <li
    class={{
      'feed-stats_number': true,
      'is-disliked': type === 'disliked',
      'is-liked': type === 'liked'
    }}
    title={label}
  >
    <span class="feed-stats_value" aria-hidden="true">{text}</span>
    <span class="sr-only">{label}</span>
  </li>
{/snippet}

<svelte:element
  this={link.href ? 'a' : 'div'}
  {...link}
  class={{
    'feed-stats': true,
    'is-link': !!link.href,
    'is-simplified': simplified,
    'is-stacked': variant === 'stacked'
  }}
  aria-keyshortcuts={hotkey}
  {...$hotkeyHint(hotkey, 'below')}
>
  {#if variant === 'legend'}
    <div class="feed-stats_title">
      <Label hint={$t.statsSeen(bar.total)} tag="h2">{$t.stats}</Label>
    </div>
  {/if}
  <div
    class={{ 'feed-stats_bar': true, 'is-thin': variant !== 'legend' }}
    aria-hidden="true"
  >
    <div style:--feed-stats-width="{bar.width}%" class="feed-stats_fill">
      {#each bar.parts as part (part.type)}
        <span
          style:flex-grow={part.count}
          class={{
            'feed-stats_part': true,
            'is-disliked': part.type === 'disliked',
            'is-liked': part.type === 'liked',
            'is-opened': part.type === 'opened'
          }}
          title={getLabel(part.type, part.count)}
        ></span>
      {/each}
    </div>
  </div>
  {#if variant === 'legend'}
    {#if bar.parts.length > 0 || activity}
      <ul class="feed-stats_legend" role="list">
        {#each bar.parts as part (part.type)}
          <li
            class={{
              'feed-stats_item': true,
              'is-other': part.type === 'other'
            }}
          >
            <span
              class={{
                'feed-stats_mark': true,
                'is-disliked': part.type === 'disliked',
                'is-liked': part.type === 'liked',
                'is-opened': part.type === 'opened'
              }}
            ></span>
            {getLabel(part.type, part.count)}
          </li>
        {/each}
        {#if activity}
          <li
            class={{
              'feed-stats_activity': true,
              'is-dangerous': activity.silence === 'twoYears',
              'is-warning': !!activity.warning
            }}
            title={activity.warning}
          >
            {#if activity.warning}
              <Icon path={activity.silence ? mdiSleep : mdiAlertOutline} />
              <span class="sr-only">{activity.warning}</span>
            {/if}
            {activity.hint}
          </li>
        {/if}
      </ul>
    {/if}
  {:else}
    <ul class="feed-stats_numbers" role="list">
      {@render number(
        formatStatsCount($t, $i18nFormat, bar.total),
        $t.statsSeen(bar.total)
      )}
      {@render number(
        likedOrOpenedShare,
        $t.statsLikedOrOpened({ share: likedOrOpenedShare }),
        'liked'
      )}
      {@render number(
        dislikedShare,
        $t.statsDislikedShare({ share: dislikedShare }),
        'disliked'
      )}
    </ul>
  {/if}
</svelte:element>

<style lang="postcss">
  :global {
    .feed-stats {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      width: stretch;

      &.is-stacked {
        flex-shrink: 0;
        gap: 0.25rem;
        width: 5.625rem;
      }

      &.is-link {
        @mixin clickable;

        position: relative;
        box-sizing: border-box;
        padding-block: 0.5rem;
        border-radius: calc(var(--base-radius) + var(--slider-padding));

        &.is-stacked {
          box-sizing: content-box;
          justify-content: center;
          height: var(--control-height);
          padding: 0 0.5rem;
          margin-inline-end: -0.5rem;
        }

        &:hover,
        &:active,
        &:focus-visible {
          background: --tune-background(--flat-button --flat-button-hover);
        }

        &:active {
          box-shadow: var(--pressed-shadow);
        }
      }
    }

    .feed-stats_bar {
      height: 0.75rem;
      overflow: hidden;
      background: var(--border-color);
      border-radius: var(--base-radius);

      &.is-thin {
        height: 0.375rem;
      }

      .feed-stats.is-link:not(.is-stacked) & {
        margin-inline: var(--control-padding);
      }
    }

    .feed-stats_fill {
      display: flex;
      gap: var(--min-size);

      /* Feed with a few posts next to a popular one still shows its parts */
      width: max(var(--feed-stats-width), 0.5rem);
      height: 100%;
    }

    .feed-stats_part,
    .feed-stats_mark {
      background: var(--text-color);

      &.is-liked {
        background: var(--stats-liked-color);
      }

      &.is-opened {
        background: var(--stats-opened-color);
      }

      &.is-disliked {
        background: var(--stats-disliked-color);
      }
    }

    .feed-stats_part {
      position: relative;
      flex-basis: 0;
      min-width: var(--min-size);
    }

    .feed-stats_title,
    .feed-stats_bar,
    .feed-stats_numbers,
    .feed-stats_legend {
      .feed-stats.is-link:active & {
        translate: 0 1px;
      }
    }

    .feed-stats_numbers {
      overflow: hidden;
      text-overflow: ellipsis;
      font: var(--badge-font);
      font-variant-numeric: tabular-nums;
      color: var(--text-color);
      word-spacing: 0.1875rem;
      white-space: nowrap;
      list-style: none;
    }

    .feed-stats_number {
      display: inline;

      &.is-liked {
        color: var(--success-text-color);
      }

      &.is-disliked {
        color: var(--dangerous-text-color);
      }
    }

    .feed-stats_value {
      word-spacing: 0;
    }

    .feed-stats_legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
      padding-inline: var(--control-padding);
      font: var(--secondary-font);
      color: var(--secondary-text-color);
      list-style: none;
    }

    .feed-stats_item {
      display: flex;
      gap: 0.375rem;
      align-items: center;

      &.is-other {
        @media (--no-desktop) {
          .feed-stats.is-simplified & {
            display: none;
          }
        }
      }
    }

    .feed-stats_mark {
      flex-shrink: 0;
      width: 0.625rem;
      height: 0.625rem;
      border-radius: 0.125rem;
    }

    .feed-stats_activity {
      display: flex;
      gap: 0.25rem;
      align-items: center;
      margin-inline-start: auto;

      &.is-warning {
        color: var(--warning-text-color);
      }

      &.is-dangerous {
        color: var(--dangerous-text-color);
      }
    }
  }
</style>
