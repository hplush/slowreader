<script lang="ts" module>
  import type { MediaSize } from '@slowreader/core'
  import { SvelteMap } from 'svelte/reactivity'

  let natural = new SvelteMap<string, MediaSize>()
</script>

<script lang="ts">
  import {
    mdiClose,
    mdiEyeOutline,
    mdiFileOutline,
    mdiMusicNote,
    mdiOpenInNew,
    mdiPlay,
    mdiVolumeOff
  } from '@mdi/js'
  import {
    canAutoplayVideos,
    commonMessages,
    downloadedMedia,
    everyVideoTakesHalf,
    formatSize,
    getMediaCollage,
    getMediaPreview,
    i18nFormat,
    isLoaderMedia,
    isMediaCached,
    isRoundVideo,
    isSensitiveHidden,
    isSticker,
    layoutType,
    type ReaderMedia,
    reportLoader,
    revealMedia,
    saveData,
    setMediaDownloaded,
    postMessages as t,
    waitsClick
  } from '@slowreader/core'
  import type { Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { SvelteSet } from 'svelte/reactivity'

  import { blurredBackground, waitImageDecoded } from '../../lib/image.ts'
  import {
    canStreamMedia,
    hiddenControls,
    mediaSrc,
    playIfVisible,
    watchVideo
  } from '../../lib/media.ts'
  import { VIEWER_ID } from '../../lib/viewer.ts'
  import BrokenImage from '../broken-image.svelte'
  import Button from '../button.svelte'
  import ClickToLoad from '../click-to-load.svelte'
  import Clickable from '../clickable.svelte'
  import Icon from '../icon.svelte'

  let {
    collage = false,
    media,
    onopen,
    postUrl,
    protect = false,
    published,
    videos = 'inline',
    warningClicked = false
  }: {
    collage?: boolean
    media: ReaderMedia[]
    onopen?: (url: string, opener: HTMLElement) => void
    postUrl?: string
    protect?: boolean | null
    published?: null | number
    videos?: 'inline' | 'viewer'
    warningClicked?: boolean
  } = $props()

  function blockSaving(event: Event): void {
    if (protect) event.preventDefault()
  }

  function playAfterClick(url: string, video: HTMLVideoElement): void {
    if (clicked === url && video.paused) playIfVisible(video)
  }

  function trackPlayback(url: string, video: HTMLVideoElement): void {
    if (video.paused) playback.set(url, 'paused')
    else playback.set(url, video.muted ? 'muted' : 'voiced')
  }

  function toggleRound(button: HTMLElement): void {
    let video = button.parentElement!.querySelector('video')!
    if (!video.paused && !video.muted) {
      video.pause()
      return
    }
    if (video.muted) {
      video.muted = false
      video.currentTime = 0
    }
    video.play().catch(() => {})
  }

  function loadClicked(item: ReaderMedia): void {
    if (item.sensitive) revealMedia(media)
    clicked = item.url
    stopped = undefined
    setMediaDownloaded(item.url, true)
  }

  function opensViewer(item: ReaderMedia): boolean {
    return videos === 'viewer' && !!onopen && !isRoundVideo(item)
  }

  function stopLoading(url: string): void {
    clicked = undefined
    stopped = url
    declined.add(url)
    setMediaDownloaded(url, false)
  }

  let broken = new SvelteSet<string>()
  let loaded = new SvelteSet<string>()
  let declined = new SvelteSet<string>()
  let autoloaded = new Set<string>()
  let playback = new SvelteMap<string, 'muted' | 'paused' | 'voiced'>()
  let clicked = $state<string>()
  let stopped = $state<string>()
  let frames = new Map<string, HTMLElement>()

  function focusClicked(url: string): Attachment<HTMLElement> {
    return element => {
      if (clicked !== url) return
      element.tabIndex = -1
      element.focus({ preventScroll: true })
    }
  }

  /**
   * Browser shows broken video icon in controls until video gets the file,
   * and loader’s file is ready only seconds after the click.
   */
  function waitsFile(item: ReaderMedia): boolean {
    return (
      isLoaderMedia(item.url) && !loaded.has(item.url) && !broken.has(item.url)
    )
  }

  function maxVideoWidth(item: ReaderMedia, cell: boolean): string | undefined {
    let { height, width } = item.size ?? {}
    if (cell || !width || !height) return undefined
    return `min(100%, var(--post-media-max-video-height) * ${width / height})`
  }

  function isSmall(item: ReaderMedia): boolean {
    let { size } = addNaturalSize(item)
    return (
      !!size?.width && !!size.height && size.width <= 100 && size.height <= 100
    )
  }

  function addNaturalSize(item: ReaderMedia): ReaderMedia {
    if (item.size?.width && item.size.height) return item
    let size = natural.get(item.url)
    return size ? { ...item, size: { ...item.size, ...size } } : item
  }

  let layout = $derived(
    collage
      ? getMediaCollage(media.map(addNaturalSize))
      : { other: media, rows: [] }
  )

  function isHidden(item: ReaderMedia): boolean {
    return !warningClicked && $isSensitiveHidden(item)
  }

  let hidden = $derived(
    media.some(
      item => isHidden(item) && !waitsClick(item, $saveData, $downloadedMedia)
    )
  )

  function canAutoplay(item: ReaderMedia, inCollage: boolean): boolean {
    return (
      $canAutoplayVideos &&
      (!inCollage ||
        ($layoutType === 'mobile' && everyVideoTakesHalf(layout))) &&
      (videos === 'viewer' || isRoundVideo(item)) &&
      !hidden &&
      !isHidden(item) &&
      clicked !== item.url &&
      !declined.has(item.url) &&
      !broken.has(item.url) &&
      (!waitsClick(item, $saveData, $downloadedMedia) || canStreamMedia())
    )
  }

  function autoplay(item: ReaderMedia, auto: boolean): Attachment<HTMLElement> {
    return watchVideo({
      auto,
      leave() {
        if (autoloaded.delete(item.url)) {
          loaded.delete(item.url)
          setMediaDownloaded(item.url, false)
        }
      },
      load() {
        autoloaded.add(item.url)
        setMediaDownloaded(item.url, true)
      }
    })
  }

  $effect(() => {
    if (!$saveData) return
    for (let item of media) {
      for (let url of [item.url, item.poster]) {
        if (!url) continue
        void isMediaCached(url).then(cached => {
          if (cached) setMediaDownloaded(url, true)
        })
      }
    }
  })
</script>

{#snippet sources(item: ReaderMedia)}
  {#each item.sources ?? [] as source, index (`${source.url}${index}`)}
    <source src={source.url} type={source.type} />
  {/each}
  {#if !isLoaderMedia(item.url)}
    <source src={item.url} />
  {/if}
{/snippet}

{#snippet image(item: ReaderMedia)}
  <!-- Firefox makes loader’s image square until it gets src -->
  <img
    style:aspect-ratio={
      !loaded.has(item.url) && item.size?.width && item.size.height
        ? `${item.size.width} / ${item.size.height}`
        : undefined
    }
    style:background-image={
      item.placeholder && !loaded.has(item.url)
        ? blurredBackground(
            item.placeholder,
            item.size?.width,
            item.size?.height
          )
        : undefined
    }
    class={{
      'is-loading': !loaded.has(item.url),
      'is-sticker': isSticker(item),
      'post-media_item': true
    }}
    {@attach focusClicked(item.url)}
    {@attach mediaSrc(item.url, {
      copies: item.copies,
      once: !!protect,
      published
    })}
    alt={item.alt ?? ''}
    decoding="async"
    height={item.size?.height}
    loading="lazy"
    onerror={() => {
      broken.add(item.url)
    }}
    onload={async event => {
      let img = event.currentTarget
      await waitImageDecoded(img)
      loaded.add(item.url)
      if (
        !(item.size?.width && item.size.height) &&
        img instanceof HTMLImageElement
      ) {
        natural.set(item.url, {
          height: img.naturalHeight,
          width: img.naturalWidth
        })
        if (natural.size > 1000) natural.delete(natural.keys().next().value!)
      }
    }}
    title={item.alt}
    width={item.size?.width}
  />
{/snippet}

{#snippet spinner()}
  <circle
    class="post-media_spinner"
    cx="28"
    cy="28"
    fill="none"
    r="25"
    stroke-dasharray="40 200"
    stroke-linecap="round"
    stroke-width="3.5"
  />
{/snippet}

{#snippet loader()}
  <svg
    class="post-media_loader"
    {@attach () => reportLoader('media')}
    aria-label={$commonMessages.loading}
    role="progressbar"
    viewBox="0 0 56 56"
  >
    {@render spinner()}
  </svg>
{/snippet}

{#snippet stop(url: string)}
  <Clickable
    class="post-media_stop"
    aria-label={$t.stopLoading}
    onclick={() => {
      stopLoading(url)
    }}
    title={$t.stopLoading}
  >
    <svg
      class="post-media_ring"
      {@attach () => reportLoader('media')}
      aria-hidden="true"
      viewBox="0 0 56 56"
    >
      {@render spinner()}
    </svg>
    <Icon path={mdiClose} />
  </Clickable>
{/snippet}

{#snippet toggle(item: ReaderMedia)}
  {let state = $derived(playback.get(item.url) ?? 'paused')}
  {let label = $derived(
    {
      muted: $t.playWithSound,
      paused: $t.playVideo,
      voiced: $t.pauseVideo
    }[state]
  )}
  <Clickable
    class="post-media_toggle"
    {@attach (button: HTMLElement) => {
      if (clicked === item.url) button.focus({ preventScroll: true })
    }}
    aria-label={label}
    data-photo
    onclick={(event: { currentTarget: HTMLElement }) => {
      toggleRound(event.currentTarget)
    }}
    title={label}
  >
    {#if state === 'paused'}
      <span class="post-media_play">
        <Icon path={mdiPlay} />
      </span>
    {:else if state === 'muted'}
      <span class="post-media_muted">
        <Icon path={mdiVolumeOff} />
      </span>
    {/if}
  </Clickable>
{/snippet}

{#snippet video(item: ReaderMedia)}
  <!-- svelte-ignore a11y_media_has_caption: feeds have no captions -->
  <!-- svelte-ignore a11y_autoplay: plays only after user’s click -->
  <video
    class={{ 'is-round': isRoundVideo(item), 'post-media_item': true }}
    {@attach focusClicked(item.url)}
    {@attach mediaSrc(item.url, { published, stream: true, web: false })}
    {@attach mediaSrc(getMediaPreview(item, $saveData, $downloadedMedia), {
      attribute: 'poster'
    })}
    aria-busy={waitsFile(item)}
    aria-label={item.alt}
    autoplay={clicked === item.url && !isLoaderMedia(item.url)}
    controls={!isRoundVideo(item) && !opensViewer(item) && !waitsFile(item)}
    controlslist={hiddenControls(item.url, !!protect)}
    disablepictureinpicture={!!protect}
    height={item.size?.height}
    onerror={() => {
      broken.add(item.url)
    }}
    onloadstart={event => {
      loaded.add(item.url)
      playAfterClick(item.url, event.currentTarget)
    }}
    onpause={event => {
      trackPlayback(item.url, event.currentTarget)
    }}
    onplay={event => {
      trackPlayback(item.url, event.currentTarget)
    }}
    onvolumechange={event => {
      trackPlayback(item.url, event.currentTarget)
    }}
    playsinline
    preload={isLoaderMedia(item.url) ? 'metadata' : 'none'}
    title={item.alt}
    width={item.size?.width}
  >
    {@render sources(item)}
  </video>
{/snippet}

{#snippet click(item: ReaderMedia, fill: boolean, onload: () => void)}
  {let scale = $derived(
    isSticker(item)
      ? 192 / Math.max(item.size?.width ?? 0, item.size?.height ?? 0, 192)
      : 1
  )}
  <ClickToLoad
    alt={item.alt}
    bytes={item.size?.approximate ? undefined : item.size?.bytes}
    {fill}
    focus={stopped === item.url}
    height={item.size?.height && item.size.height * scale}
    {onload}
    placeholder={isHidden(item) ? undefined : item.placeholder}
    play={item.type.startsWith('video') && !item.type.endsWith(';mode=gif')}
    poster={
      isHidden(item)
        ? undefined
        : getMediaPreview(item, $saveData, $downloadedMedia)
    }
    round={isRoundVideo(item)}
    sensitive={isHidden(item)}
    url={item.url}
    video={!item.type.startsWith('image')}
    width={item.size?.width && item.size.width * scale}
  />
{/snippet}

{#snippet entry(item: ReaderMedia, cell: boolean)}
  {let auto = $derived(canAutoplay(item, cell))}
  {#if item.type.startsWith('video') && opensViewer(item)}
    {#if waitsClick(item, $saveData, $downloadedMedia)}
      <span
        style:max-width={maxVideoWidth(item, cell)}
        class="post-media_frame"
        {@attach frame => {
          frames.set(item.url, frame)
        }}
        {@attach autoplay(item, auto)}
      >
        {@render click(item, cell, () => {
          if (item.sensitive) revealMedia(media)
          onopen?.(item.url, frames.get(item.url)!)
        })}
      </span>
    {:else}
      {#snippet preview()}
        <span
          style:max-width={maxVideoWidth(item, cell)}
          class="post-media_frame"
          {@attach autoplay(item, auto)}
        >
          {@render video(item)}
          {#if waitsFile(item)}
            {@render loader()}
          {:else if (playback.get(item.url) ?? 'paused') === 'paused'}
            <span class="post-media_cue" aria-hidden="true">
              <span class="post-media_play">
                <Icon path={mdiPlay} />
              </span>
            </span>
          {/if}
        </span>
      {/snippet}
      {@render opener(item, preview)}
    {/if}
  {:else if item.type.startsWith('video') && !item.type.endsWith(';mode=gif')}
    <span
      style:max-width={maxVideoWidth(item, cell)}
      class="post-media_frame"
      {@attach autoplay(item, auto)}
    >
      {#if waitsClick(item, $saveData, $downloadedMedia)}
        {@render click(item, cell, () => {
          loadClicked(item)
        })}
      {:else}
        {@render video(item)}
        {#if waitsFile(item)}
          {@render stop(item.url)}
        {:else if isRoundVideo(item)}
          {@render toggle(item)}
        {/if}
      {/if}
    </span>
  {:else if waitsClick(item, $saveData, $downloadedMedia)}
    {@render click(item, cell, () => {
      loadClicked(item)
    })}
  {:else if item.type.startsWith('image') && broken.has(item.url)}
    <span
      style:width={
        !cell && item.size?.width ? `${item.size.width}px` : undefined
      }
      style:aspect-ratio={
        !cell && item.size?.width && item.size.height
          ? `${item.size.width} / ${item.size.height}`
          : undefined
      }
      class={{
        'is-broken': true,
        'is-sticker': isSticker(item),
        'post-media_item': true
      }}
    >
      <BrokenImage
        alt={item.alt}
        height={item.size?.height}
        placeholder={isHidden(item) ? undefined : item.placeholder}
        width={item.size?.width}
      />
    </span>
  {:else if item.type.startsWith('image') && isLoaderMedia(item.url)}
    {#snippet frame()}
      <span class="post-media_frame">
        {@render image(item)}
        {#if !loaded.has(item.url)}
          {@render loader()}
        {/if}
      </span>
    {/snippet}
    {@render opener(item, frame)}
  {:else if item.type.startsWith('image')}
    {#snippet plain()}
      {@render image(item)}
    {/snippet}
    {@render opener(item, plain)}
  {:else if item.type.endsWith(';mode=gif')}
    {#snippet gif()}
      {@render gifVideo(item, cell)}
    {/snippet}
    {@render opener(item, gif)}
  {:else if item.type.startsWith('audio') && !isLoaderMedia(item.url)}
    <audio
      class="post-media_audio"
      {@attach mediaSrc(item.url)}
      aria-label={item.alt}
      controls
      preload="none"
      title={item.alt}
    ></audio>
  {:else}
    {@render file(item)}
  {/if}
{/snippet}

{#snippet opener(item: ReaderMedia, content: Snippet)}
  {#if onopen && !isSticker(item) && !isSmall(item)}
    <button
      class="post-media_open"
      aria-controls={VIEWER_ID}
      aria-haspopup="dialog"
      aria-label={
        item.alt ||
        (item.type.startsWith('video') && !item.type.endsWith(';mode=gif')
          ? $t.openVideo
          : $t.openImage)
      }
      data-photo
      data-viewer-url={item.url}
      onclick={event => {
        onopen(item.url, event.currentTarget)
      }}
      type="button"
    >
      {@render content()}
    </button>
  {:else}
    {@render content()}
  {/if}
{/snippet}

{#snippet gifVideo(item: ReaderMedia, cell: boolean)}
  <video
    style:max-width={maxVideoWidth(item, cell)}
    class="post-media_item"
    {@attach focusClicked(item.url)}
    {@attach mediaSrc(item.url, { published, stream: true, web: false })}
    {@attach mediaSrc(item.poster, { attribute: 'poster' })}
    aria-label={item.alt}
    autoplay
    disablepictureinpicture
    height={item.size?.height}
    loop
    muted
    playsinline
    title={item.alt}
    width={item.size?.width}
  >
    {@render sources(item)}
  </video>
{/snippet}

{#snippet file(item: ReaderMedia)}
  <a
    class="post-media_file"
    href={isLoaderMedia(item.url) ? postUrl : item.url}
    rel="noopener"
    target="_blank"
  >
    <Icon
      path={item.type.startsWith('audio') ? mdiMusicNote : mdiFileOutline}
    />
    <span class="post-media_name">
      {item.name ?? (item.type.startsWith('audio') ? $t.audioFile : $t.file)}
    </span>
    {#if item.size?.bytes}
      <span class="post-media_bytes">
        {formatSize($i18nFormat, item.size.bytes)}
      </span>
    {/if}
    {#if isLoaderMedia(item.url)}
      <span class="sr-only">{$t.openInApp}</span>
    {/if}
    <Icon path={mdiOpenInNew} />
  </a>
{/snippet}

{#if media.length > 0}
  <div
    class={{ 'is-hidden': hidden, 'is-protected': protect, 'post-media': true }}
    oncontextmenu={blockSaving}
    ondragstart={blockSaving}
    role="presentation"
  >
    <div class="post-media_list" inert={hidden}>
      {#if layout.rows.length > 0}
        <div class="post-media_collage">
          {#each layout.rows as row, rowIndex (rowIndex)}
            <div style:aspect-ratio={row.shape} class="post-media_row">
              {#each
                row.blocks as block (block.type === 'column'
                  ? `column${block.cells[0]!.index}`
                  : block.index)
              }
                {#if block.type === 'column'}
                  <div style:flex-grow={block.shape} class="post-media_column">
                    {#each block.cells as cell (cell.index)}
                      <div
                        style:flex-grow={1 / cell.shape}
                        class="post-media_cell"
                      >
                        {@render entry(cell.media, true)}
                      </div>
                    {/each}
                  </div>
                {:else}
                  <div style:flex-grow={block.shape} class="post-media_cell">
                    {@render entry(block.media, true)}
                  </div>
                {/if}
              {/each}
            </div>
          {/each}
        </div>
      {/if}
      {#each layout.other as item, index (`${item.url}${index}`)}
        {@render entry(item, false)}
      {/each}
    </div>
    {#if hidden}
      <div class="post-media_cover">
        <Button
          data-photo
          icon={mdiEyeOutline}
          onclick={() => {
            revealMedia(media)
          }}
        >
          {$t.showSensitive}
        </Button>
      </div>
    {/if}
  </div>
{/if}

<style lang="postcss">
  :global {
    .post-media {
      --post-media-max-video-height: var(--safe-height);

      position: relative;
      max-width: 100%;
      overflow: hidden;
      border-radius: var(--base-radius);

      @media (--no-desktop) {
        --post-media-max-video-height: calc(
          100svh - var(--safe-top) - var(--bottom-panel-height)
        );
      }
    }

    .post-media_list {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      align-items: center;

      .post-media.is-hidden & {
        filter: blur(2rem);
      }
    }

    .post-media_collage {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      width: 100%;
      overflow: hidden;
      border-radius: var(--base-radius);
    }

    .post-media_row {
      display: flex;
      gap: 0.125rem;
      min-height: 0;
    }

    .post-media_column {
      display: flex;
      flex-direction: column;
      flex-basis: 0;
      gap: 0.125rem;
      min-width: 0;
    }

    .post-media_cell {
      display: grid;
      grid-template: minmax(0, 1fr) / minmax(0, 1fr);
      flex-basis: 0;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
    }

    .post-media_item {
      max-width: 100%;
      height: auto;
      overflow: hidden;
      border-radius: var(--base-radius);

      .post-media.is-protected & {
        -webkit-touch-callout: none;
      }

      .post-media.is-protected &:is(img) {
        pointer-events: none;
      }

      &:is(video) {
        max-height: var(--post-media-max-video-height);
      }

      &.is-loading {
        background: --tune-background(--image-placeholder);
        background-position: center;
        background-size: cover;

        &:not([width][height]) {
          width: 100%;
          aspect-ratio: auto 16 / 9;
        }
      }

      &.is-broken {
        display: block;
        width: 100%;
        aspect-ratio: 16 / 9;
      }

      &.is-sticker {
        max-width: 12rem;
        max-height: 12rem;
        object-fit: contain;
        background: none;
        border-radius: 0;
      }
    }

    .post-media_frame {
      display: grid;
      max-width: 100%;

      &:has(.post-media_item.is-loading:not([width][height])) {
        width: 100%;
      }
    }

    .post-media_frame .post-media_item {
      grid-area: 1 / 1;
    }

    .post-media_open {
      position: relative;
      z-index: 2;
      display: grid;
      max-width: 100%;
      padding: 0;
      margin: 0;
      font: inherit;
      color: inherit;
      background: none;
      border: none;
      border-radius: var(--base-radius);

      /* Wins over the pointer cursor of all buttons */
      html:not(.is-quiet-cursor) &:not(:disabled) {
        cursor: zoom-in;
      }

      &:hover {
        opacity: 92%;
      }

      &:active {
        scale: 0.99;
      }

      &:focus-visible {
        outline-offset: -3px;
      }

      .post-media_cell > & {
        grid-template: minmax(0, 1fr) / minmax(0, 1fr);
        width: 100%;
        height: 100%;
        border-radius: 0;
      }
    }

    .post-media_cell .post-media_frame {
      grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    }

    .post-media_cell .post-media_frame,
    .post-media_cell .post-media_item {
      width: 100%;
      max-width: none;
      height: 100%;
      max-height: none;
      object-fit: cover;
      border-radius: 0;
    }

    .post-media_item.is-round {
      aspect-ratio: 1;
      object-fit: cover;
      border-radius: 50%;
    }

    .post-media_toggle {
      @mixin clickable;

      position: relative;
      z-index: 2;
      display: flex;
      grid-area: 1 / 1;
      align-items: center;
      justify-content: center;
      padding: 0;
      border-radius: 50%;

      &:focus-visible {
        outline-offset: -5px;
      }

      html:not(.is-quiet-cursor) & {
        cursor: pointer;
      }
    }

    .post-media_play {
      --icon-size: 1.75rem;

      display: flex;
      align-items: center;
      justify-content: center;
      width: 3.5rem;
      height: 3.5rem;
      color: var(--media-loader-color);
      background: var(--media-loader-background);
      border-radius: 50%;

      .post-media_toggle:hover &,
      .post-media_toggle:focus-visible &,
      .post-media_open:hover & {
        background: var(--media-loader-hover-background);
      }
    }

    .post-media_cue {
      position: relative;
      z-index: 2;
      display: flex;
      grid-area: 1 / 1;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }

    .post-media_muted {
      --icon-size: 1rem;

      display: flex;
      align-items: center;
      align-self: flex-end;
      justify-content: center;
      width: 1.5rem;
      height: 1.5rem;
      margin-bottom: 0.5rem;
      color: var(--media-loader-color);
      background: var(--media-loader-background);
      border-radius: 50%;

      .post-media_toggle:hover &,
      .post-media_toggle:focus-visible & {
        background: var(--media-loader-hover-background);
      }
    }

    /* Own colors to be visible on white and black images in any theme */
    .post-media_loader {
      grid-area: 1 / 1;
      place-self: center;
      width: 3.5rem;
      height: 3.5rem;
      background: var(--media-loader-background);
      border-radius: 50%;

      /* Cached image should not blink by the loader */
      animation: --post-media-appear var(--simple-time) 300ms backwards;
    }

    .post-media_stop {
      @mixin clickable;

      --icon-size: 1.5rem;

      position: relative;
      z-index: 2;
      display: flex;
      grid-area: 1 / 1;
      place-self: center;
      align-items: center;
      justify-content: center;
      width: 3.5rem;
      height: 3.5rem;
      padding: 0;
      color: var(--media-loader-color);
      background: var(--media-loader-background);
      border-radius: 50%;
      animation: --post-media-appear var(--simple-time) 300ms backwards;

      &:hover,
      &:focus-visible {
        background: var(--media-loader-hover-background);
      }

      html:not(.is-quiet-cursor) & {
        cursor: pointer;
      }
    }

    .post-media_ring {
      position: absolute;
      inset: 0;
    }

    .post-media_spinner {
      stroke: var(--media-loader-color);
      transform-box: fill-box;
      transform-origin: center;
      animation: --post-media-spin 1.5s linear infinite;

      @media (prefers-reduced-motion: reduce) {
        animation: none;
      }
    }

    @keyframes --post-media-appear {
      from {
        opacity: 0%;
      }
    }

    @keyframes --post-media-spin {
      to {
        transform: rotate(1turn);
      }
    }

    video.post-media_item,
    video.post-media_item + .post-media_loader,
    .post-media_audio {
      position: relative;
      z-index: 2;
    }

    .post-media_audio {
      width: 100%;
    }

    .post-media_file {
      @mixin clickable;

      --icon-size: 1.25rem;

      position: relative;
      z-index: 2;
      box-sizing: border-box;
      display: flex;
      gap: 0.5rem;
      align-items: center;
      width: 100%;
      min-height: var(--control-height);
      padding: 0.375rem 0.625rem;
      border: calc(var(--min-size) / 2) solid var(--flat-border-color);
      border-radius: var(--base-radius);

      &:hover .post-media_name,
      &:focus-visible .post-media_name {
        text-decoration: underline;
      }

      &:focus-visible {
        outline-offset: -3px;
      }
    }

    .post-media_name {
      flex: 1 1 0;
      min-width: 0;
      overflow-wrap: anywhere;
      font: var(--secondary-title-font);
    }

    .post-media_bytes {
      font: var(--secondary-font);
      color: var(--secondary-text-color);
      white-space: nowrap;
    }

    .post-media_cover {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
    }
  }
</style>
