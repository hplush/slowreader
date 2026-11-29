<script lang="ts">
  import { mdiPencilOutline } from '@mdi/js'
  import {
    addMessages as add,
    hasPersonAvatar,
    type LoaderName
  } from '@slowreader/core'

  import CopyButton from './copy-button.svelte'
  import FeedAvatar from './feed-avatar.svelte'
  import Icon from './icon.svelte'

  let {
    avatar,
    controls,
    edit,
    feedId,
    href,
    loader,
    title,
    url
  }: {
    avatar: null | string | undefined
    feedId?: string
    loader: LoaderName
    title: string
    url: string
  } & (
    | { controls: string; edit?: string; href: string }
    | { controls?: undefined; edit?: undefined; href?: undefined }
  ) = $props()
</script>

{#snippet content()}
  <FeedAvatar {avatar} {feedId} round={hasPersonAvatar(loader)} size="large" />
  <div class="feed-info_text">
    {#if href && edit}
      <a class="feed-info_edit" aria-controls={controls} {href}>
        {title}
        <Icon path={mdiPencilOutline} />
        <span class="sr-only">{edit}</span>
      </a>
    {:else}
      <div class="feed-info_title">{title}</div>
    {/if}
    <div class="feed-info_secondary">{$add[`${loader}Loader`]}</div>
    <div class="feed-info_url">
      <span class="feed-info_secondary is-url">{url}</span>
      {#if !href || edit}
        <span class="feed-info_copy">
          <CopyButton text={url} variant="plain" />
        </span>
      {/if}
    </div>
  </div>
{/snippet}

{#if href && !edit}
  <a class="feed-info is-link" aria-controls={controls} {href}>
    {@render content()}
  </a>
{:else}
  <div class="feed-info">{@render content()}</div>
{/if}

<style lang="postcss">
  :global {
    .feed-info {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      width: stretch;
      min-width: 0;

      &.is-link {
        padding: 0.5rem;
        margin: -0.5rem;
      }
    }

    .feed-info_text {
      display: flex;
      flex-direction: column;
      flex-shrink: 1;
      align-items: flex-start;
      min-width: 0;
    }

    .feed-info_title,
    .feed-info_edit {
      font: var(--text-font);
      font-weight: var(--semibold-weight);
      overflow-wrap: anywhere;
    }

    .feed-info.is-link,
    .feed-info_edit {
      @mixin clickable;

      color: var(--text-color);
      border-radius: var(--base-radius);

      &:hover,
      &:active,
      &:focus-visible {
        background: --tune-background(--flat-button --flat-button-hover);
      }

      &:active {
        box-shadow: var(--pressed-shadow);
        translate: 0 1px;
      }
    }

    .feed-info_edit {
      --icon-size: 1rem;

      display: flex;
      gap: 0.5rem;
      align-items: center;
      padding-inline: 0.5rem;
      margin-inline-start: -0.5rem;
    }

    .feed-info_url {
      display: flex;
      align-items: center;
      min-width: 0;
      font: var(--secondary-font);
      line-height: 1.4;
    }

    .feed-info_copy {
      display: flex;
      align-items: center;
      height: 1lh;
    }

    .feed-info_secondary {
      font: var(--secondary-font);
      line-height: 1.4;
      color: var(--secondary-text-color);

      &.is-url {
        flex-shrink: 1;
        min-width: 0;
        overflow-wrap: anywhere;
      }
    }
  }
</style>
