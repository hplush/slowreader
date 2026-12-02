<script lang="ts">
  import { mdiImageOffOutline } from '@mdi/js'

  import { blurredBackground } from '../lib/image.ts'
  import Icon from './icon.svelte'

  let {
    alt,
    height,
    placeholder,
    width
  }: {
    alt?: null | string
    height?: null | number
    placeholder?: null | string
    width?: null | number
  } = $props()
</script>

<span
  style:background-image={placeholder
    ? blurredBackground(placeholder, width, height)
    : undefined}
  class="broken-image"
  aria-label={alt || undefined}
  role={alt ? 'img' : undefined}
  title={alt || undefined}
>
  {#if placeholder}
    <span class="broken-image_badge">
      <Icon path={mdiImageOffOutline} />
    </span>
  {:else}
    <Icon path={mdiImageOffOutline} />
  {/if}
</span>

<style>
  :global {
    .broken-image {
      --icon-size: min(1.5rem, 66cqmin);

      container-type: size;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
      color: var(--secondary-text-color);
      background: --tune-background(--image-placeholder);
      background-position: center;
      background-size: cover;
    }

    .broken-image_badge {
      display: flex;
      padding: min(1rem, 20cqmin);
      color: var(--media-loader-color);
      background: var(--media-loader-background);
      border-radius: 50%;
    }
  }
</style>
