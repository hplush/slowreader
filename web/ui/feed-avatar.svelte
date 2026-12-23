<script lang="ts" module>
  import { mdiHeadHeartOutline, mdiRss } from '@mdi/js'
  import { COACH_FEED, updateFeedData } from '@slowreader/core'

  const APP_FEED_ICONS: Record<string, string> = {
    [COACH_FEED]: mdiHeadHeartOutline
  }
</script>

<script lang="ts">
  import { waitImageDecoded } from '../lib/image.ts'
  import { mediaSrc } from '../lib/media.ts'
  import Icon from './icon.svelte'

  let {
    avatar,
    feedId,
    icon = mdiRss,
    round,
    size = 'small'
  }: {
    avatar: null | string | undefined
    feedId?: string
    icon?: string
    round?: boolean
    size?: 'large' | 'medium' | 'small'
  } = $props()

  let broken = $state<string>()
  let loaded = $state<string>()

  $effect(() => {
    if (!avatar && feedId && !APP_FEED_ICONS[feedId]) {
      void updateFeedData(feedId)
    }
  })
</script>

{#if feedId && APP_FEED_ICONS[feedId]}
  <span
    class={{
      'feed-avatar': true,
      'is-large': size === 'large',
      'is-medium': size === 'medium'
    }}
  >
    <Icon path={APP_FEED_ICONS[feedId]} />
  </span>
{:else if avatar && broken !== avatar}
  <img
    class={{
      'feed-avatar': true,
      'is-large': size === 'large',
      'is-loading': loaded !== avatar,
      'is-medium': size === 'medium',
      'is-raster': !/^data:image\/svg|\.svg($|[?#])/i.test(avatar),
      'is-round': round
    }}
    {@attach mediaSrc(avatar, { keep: true })}
    alt=""
    decoding="async"
    loading="lazy"
    onerror={() => {
      broken = avatar
      if (feedId) void updateFeedData(feedId)
    }}
    onload={async event => {
      let src = avatar
      await waitImageDecoded(event.currentTarget)
      loaded = src
    }}
    referrerpolicy="no-referrer"
  />
{:else}
  <span
    class={{
      'feed-avatar': true,
      'is-large': size === 'large',
      'is-medium': size === 'medium',
      'is-missed': true,
      'is-round': round
    }}
  >
    <Icon path={icon} />
  </span>
{/if}

<style>
  :global {
    .feed-avatar {
      --icon-size: 1rem;

      display: block;
      flex-shrink: 0;
      width: var(--icon-size);
      height: var(--icon-size);
      object-fit: cover;
      border-radius: 0.1875rem;

      &.is-medium,
      &.is-large {
        border-radius: var(--base-radius);

        &.is-raster {
          object-fit: scale-down;
        }
      }

      &.is-medium {
        --icon-size: 2.5rem;
      }

      &.is-large {
        --icon-size: 3.25rem;
      }

      &.is-round {
        border-radius: 50%;

        &.is-raster {
          object-fit: cover;
        }
      }

      &.is-loading {
        background: --tune-background(--image-placeholder);
      }

      &.is-missed {
        color: var(--secondary-text-color);
      }
    }
  }
</style>
