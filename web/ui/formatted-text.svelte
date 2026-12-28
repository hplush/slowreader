<script lang="ts">
  /* HTML is escaped and has XSS tests */

  import {
    downloadedMedia,
    getImageFile,
    getLinkPopup,
    isLoaderMedia,
    isMediaCached,
    type LoaderName,
    openPopup,
    openWarnings,
    router,
    sanitizeDOM,
    postMessages as t
  } from '@slowreader/core'
  import { mount, unmount, untrack } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { on } from 'svelte/events'

  import { waitImageDecoded } from '../lib/image.ts'
  import { mediaSrc, watchVideo } from '../lib/media.ts'
  import { VIEWER_ID } from '../lib/viewer.ts'
  import { getPopupLink } from '../stores/url-router.ts'
  import BrokenImage from './broken-image.svelte'
  import ClickToLoad from './click-to-load.svelte'

  let {
    html,
    lang,
    loader,
    onopen,
    published,
    scroll = true,
    simple = false
  }: {
    html: Element | string | undefined
    lang?: null | string
    loader?: LoaderName | null
    onopen?: (url: string, opener: HTMLElement) => void
    published?: null | number
    scroll?: boolean
    simple?: boolean
  } = $props()

  let renderHtml: Attachment = node => {
    // A node is already sanitized by `sanitizeDOM()` of the caller.
    // Cloned, because moving its children empties it for the next mount.
    let content =
      typeof html === 'object'
        ? (html.cloneNode(true) as Element)
        : sanitizeDOM(html ?? '')
    // Browser can’t load loader’s image by URL and would show it as broken
    // before the app loads the file
    let loaderUrls = new Map<Element, string>()
    let imageUrls = new Map<Element, string>()
    for (let image of content.querySelectorAll('img')) {
      let url = image.getAttribute('src') ?? image.getAttribute('data-src')
      let file = getImageFile(image)
      if (file) imageUrls.set(image, file.url)
      if (!url || !isLoaderMedia(url)) continue
      // RSS article must not ask for files by user’s Telegram account
      let own = url.startsWith(`${String(loader)}:`)
      if (own && image.hasAttribute('src')) loaderUrls.set(image, url)
      if (!own) image.removeAttribute('data-src')
      image.removeAttribute('src')
    }
    node.replaceChildren(...content.childNodes)
    let mounted = new Set<ReturnType<typeof mount>>()
    let cleanups = new Set<() => void>()
    function showBroken(image: HTMLImageElement): void {
      if (image.classList.contains('emoji')) {
        image.replaceWith(image.alt)
        return
      }
      let box = document.createElement('span')
      box.className = 'formatted-text_broken'
      let width = image.getAttribute('width')
      let height = image.getAttribute('height')
      if (width && height) {
        box.style.width = `${width}px`
        box.style.aspectRatio = `${width} / ${height}`
      }
      image.replaceWith(box)
      mounted.add(
        mount(BrokenImage, { props: { alt: image.alt }, target: box })
      )
    }
    let opens = untrack(() => !!onopen)
    function makeOpener(image: HTMLImageElement): void {
      let url = imageUrls.get(image)
      if (
        !opens ||
        !url ||
        image.classList.contains('emoji') ||
        image.closest('a') ||
        (image.naturalWidth <= 100 && image.naturalHeight <= 100)
      ) {
        return
      }
      image.classList.add('formatted-text_open')
      image.setAttribute('role', 'button')
      image.setAttribute('aria-controls', VIEWER_ID)
      image.setAttribute('aria-haspopup', 'dialog')
      image.setAttribute('aria-label', image.alt || untrack(() => $t.openImage))
      image.dataset.photo = ''
      image.dataset.viewerUrl = url
      image.tabIndex = 0
      function openImage(event: Event): void {
        // Card’s link is under the image
        event.preventDefault()
        event.stopPropagation()
        onopen?.(url!, image)
      }
      on(image, 'click', openImage)
      on(image, 'keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') openImage(event)
      })
    }
    function watchLoading(image: HTMLImageElement): void {
      let loaderUrl = loaderUrls.get(image)
      if (!loaderUrl && image.complete) {
        if (image.naturalWidth === 0) showBroken(image)
        else makeOpener(image)
        return
      }
      image.classList.add('formatted-text_placeholder')
      on(image, 'load', async () => {
        await waitImageDecoded(image)
        image.classList.remove('formatted-text_placeholder')
        image.style.aspectRatio = ''
        makeOpener(image)
      })
      on(image, 'error', () => {
        showBroken(image)
      })
      if (loaderUrl) {
        // Browsers make image without a file square
        let width = image.getAttribute('width')
        let height = image.getAttribute('height')
        if (width && height) image.style.aspectRatio = `${width} / ${height}`
        let stop = mediaSrc(loaderUrl, { published })(image)
        if (stop) cleanups.add(stop)
      }
    }
    function restoreSources(image: HTMLImageElement): void {
      let elements = [
        image,
        ...(image.closest('picture')?.querySelectorAll('source') ?? [])
      ]
      for (let element of elements) {
        for (let attr of ['src', 'srcset']) {
          let value = element.getAttribute(`data-${attr}`)
          if (value === null) continue
          element.removeAttribute(`data-${attr}`)
          if (attr === 'src' && isLoaderMedia(value)) {
            loaderUrls.set(element, value)
          } else {
            element.setAttribute(attr, value)
          }
        }
      }
      watchLoading(image)
    }
    function showClickToLoad(image: HTMLImageElement, url: string): void {
      let box = document.createElement('span')
      box.className = 'formatted-text_click-to-load'
      image.replaceWith(box)
      function showImage(): void {
        if (!box.isConnected) return
        mounted.delete(clickToLoad)
        void unmount(clickToLoad)
        box.replaceWith(image)
        restoreSources(image)
      }
      let clickToLoad = mount(ClickToLoad, {
        props: {
          alt: image.alt,
          height: Number(image.getAttribute('height')) || undefined,
          onload() {
            showImage()
            image.tabIndex = -1
            image.focus({ preventScroll: true })
          },
          url,
          width: Number(image.getAttribute('width')) || undefined
        },
        target: box
      })
      mounted.add(clickToLoad)
      void isMediaCached(url).then(cached => {
        if (cached) showImage()
      })
      cleanups.add(
        downloadedMedia.subscribe(downloaded => {
          if (downloaded.has(url)) showImage()
        })
      )
    }
    node.querySelectorAll('img').forEach(image => {
      let url = image.getAttribute('data-src')
      if (url) {
        showClickToLoad(image, url)
      } else {
        watchLoading(image)
      }
    })
    node.querySelectorAll('video').forEach(video => {
      let unwatch = watchVideo({ auto: false })(video)
      if (unwatch) cleanups.add(unwatch)
    })
    node.querySelectorAll('a').forEach(link => {
      let href = link.getAttribute('href')
      if (href?.startsWith('#')) {
        // Router keeps popups in the hash
        on(link, 'click', event => {
          event.preventDefault()
          let id = href.slice(1)
          Array.from(node.querySelectorAll('[id]'))
            .find(element => element.id === id)
            ?.scrollIntoView()
        })
      } else {
        let popup = href
          ? getLinkPopup(link.textContent, href, loader)
          : undefined
        if (href && popup) {
          // Link to the app itself, so a new tab opens the popup too
          let props = getPopupLink(router.get(), popup, href)
          for (let [name, value] of Object.entries(props)) {
            link.setAttribute(name, value)
          }
          on(link, 'click', event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey) return
            event.preventDefault()
            openPopup(popup, href)
          })
        } else {
          // Post could open app’s popup with own data by `#popup=param`
          if (link.origin === location.origin && link.hash.includes('=')) {
            link.hash = ''
          }
          link.setAttribute('target', '_blank')
          link.setAttribute('rel', 'noopener')
        }
      }
    })
    node.querySelectorAll<HTMLElement>('.spoiler').forEach(spoiler => {
      let cover = document.createElement('span')
      cover.className = 'formatted-text_spoiler'
      cover.setAttribute('role', 'button')
      cover.tabIndex = 0
      spoiler.replaceWith(cover)
      cover.append(spoiler)
      let open = $state(openWarnings.get())
      // Reading the translation outside would render the whole text again
      $effect(() => {
        cover.classList.toggle('is-open', open)
        if (open) {
          cover.removeAttribute('aria-label')
          cover.setAttribute('aria-description', $t.hideSpoiler)
        } else {
          cover.removeAttribute('aria-description')
          cover.setAttribute('aria-label', $t.showSpoiler)
        }
      })
      function toggle(event: Event): void {
        // Link or post’s card around the spoiler reacts to the click too
        event.preventDefault()
        event.stopPropagation()
        open = !open
      }
      on(cover, 'click', event => {
        if (open) {
          if (event.target instanceof Element && event.target.closest('a')) {
            return
          }
          if (getSelection()?.isCollapsed === false) return
        }
        toggle(event)
      })
      on(cover, 'keydown', event => {
        if (event.target !== cover) return
        if (event.key === 'Enter' || event.key === ' ') toggle(event)
      })
    })
    return () => {
      for (let component of mounted) void unmount(component)
      for (let cleanup of cleanups) cleanup()
    }
  }
</script>

<div
  class={{ 'formatted-text': true, 'is-scroll': scroll, 'is-simple': simple }}
  {@attach renderHtml}
  {lang}
></div>

<style lang="postcss">
  :global {
    .formatted-text {
      flex-shrink: 1;
      width: stretch;
      text-wrap: pretty;

      &.is-scroll {
        touch-action: var(--formatted-text-touch-action, auto);
        overflow: auto hidden;
      }

      &:not(.is-scroll) {
        overflow-wrap: anywhere;
      }
    }

    .formatted-text figure {
      max-width: 100%;
      margin-bottom: 0.75lh;
    }

    .formatted-text img {
      max-width: 100%;
      height: auto;
      padding: 0.625em 0;
      margin: 0 auto;
      object-fit: scale-down;

      &.formatted-text_placeholder {
        background: --tune-background(--image-placeholder);
        background-clip: content-box;

        &:not(.emoji, [width][height]) {
          width: 100%;
          aspect-ratio: auto 16 / 9;
        }
      }

      & + & {
        padding-top: 0;
      }

      &[align='left'] {
        margin-inline-end: 1em;
      }

      &[align='right'] {
        margin-inline-start: 1em;
      }

      &.emoji {
        display: inline;
        width: auto;
        height: 1.2em;
        padding: 0;
        margin: 0;
        vertical-align: -0.25em;
      }
    }

    .formatted-text post-marker {
      display: inline-block;
      padding: 0.25rem 0.5rem;
      font: var(--badge-font);
      color: var(--secondary-text-color);
      white-space: nowrap;
      background: --tune-background(--gutter);
      border-radius: 1rem;
    }

    .formatted-text_click-to-load {
      display: flex;
      justify-content: center;
      margin: 0.625em auto;
    }

    .formatted-text_broken {
      display: block;
      width: 100%;
      max-width: 100%;
      aspect-ratio: 16 / 9;
      margin: 0.625em auto;
    }

    .formatted-text_open {
      position: relative;
      z-index: 2;

      html:not(.is-quiet-cursor) & {
        cursor: zoom-in;
      }

      &:hover {
        opacity: 95%;
      }

      &:active {
        scale: 0.99;
      }
    }

    .formatted-text_spoiler {
      position: relative;
      background: --tune-background(--gutter);
      border-radius: 0.25em;
      box-decoration-break: clone;

      html:not(.is-quiet-cursor) & {
        cursor: pointer;
      }

      &:hover,
      &:active,
      &:focus-visible {
        background: --tune-background(--gutter --gutter-hover);
      }

      /* Inline element can not be moved by translate */
      &:active {
        top: var(--min-size);
      }

      /* Firefox selects the whole hidden text on click */
      &:not(.is-open) {
        user-select: none;
      }
    }

    .formatted-text_spoiler:not(.is-open) > * {
      visibility: hidden;
    }

    .formatted-text .hashtag {
      &,
      &:visited {
        color: var(--secondary-text-color);
      }
    }

    .formatted-text p {
      margin-bottom: 0.5lh;

      &:last-child {
        margin-bottom: 0;
      }
    }

    .formatted-text :is(h1, h2, h3, h4, h5, h6) {
      --heading-scale: 1;

      margin: 1.6em 0 0 0;
      font-size: calc(var(--heading-scale) * 1em);
      font-weight: var(--bold-weight);
      line-height: calc(var(--post-line-height) / var(--heading-scale));
    }

    .formatted-text > :is(h1, h2, h3, h4, h5, h6):first-child {
      margin-top: 0;
    }

    .formatted-text h1 {
      --heading-scale: 1.25;
    }

    .formatted-text h2 {
      --heading-scale: 1.175;
    }

    .formatted-text h3 {
      --heading-scale: 1.1;
    }

    .formatted-text h4 {
      --heading-scale: 1.05;
    }

    .formatted-text a {
      color: var(--url-color);
      overflow-wrap: break-word;
      text-decoration: underline;
      opacity: 100%;
    }

    .formatted-text a:visited {
      color: var(--url-visited-color);
    }

    .formatted-text a:hover {
      text-decoration: none;
    }

    .formatted-text em {
      font-style: italic;
      font-weight: var(--semibold-weight);
    }

    .formatted-text ul {
      padding-inline-start: 1.25em;
      list-style-type: disc;
    }

    .formatted-text ol {
      padding-inline-start: 1.25em;
      list-style-type: decimal;
    }

    .formatted-text li {
      margin-bottom: 0.4lh;
    }

    .formatted-text blockquote {
      padding: 0.375em 0.75em;
      margin-bottom: 0.75lh;
      border-inline-start: 0.25em solid var(--border-color);
    }

    .formatted-text hr {
      height: 0.125em;
      margin-block: 0.625lh;
      background: var(--border-color);
      border: none;
    }

    .formatted-text caption {
      padding: 0.625em;
      font-style: italic;
      text-align: center;
    }

    .formatted-text figcaption {
      font-style: italic;
      text-align: center;
    }

    .formatted-text dd {
      margin-inline-start: 2.5em;
    }

    .formatted-text video {
      display: block;
      max-width: 100%;
      height: auto;
      margin: 0 auto;
    }

    .formatted-text audio {
      display: block;
      width: 100%;
      margin: 0.625lh 0;
    }

    .formatted-text pre {
      padding: 1em;
      margin: 0.8em 0;
      overflow-x: auto;
      font: var(--mono-font);
      background-color: --tune-background(--current);
      border-radius: var(--base-radius);
      box-shadow: var(--field-shadow);
    }

    .formatted-text code {
      padding: 0 0.3em;
      font: var(--mono-font);
      line-height: inherit;
      border-radius: var(--base-radius);
    }

    .formatted-text pre code {
      max-width: 100%;
      padding: 0.1em 0.25em;
      font-size: 90%;
      line-height: 1.8;
      background: transparent;
    }

    .formatted-text p code {
      padding: 0 0.4em;
      font-size: 90%;
      white-space: break-spaces;
      background-color: --tune-background(--current);
      border-radius: 0.375em;
    }

    .formatted-text kbd {
      padding: 0 0.25em;
      font: var(--mono-font);
      font-size: 80%;
      background-color: --tune-background(--current);
      border: 0 solid var(--border-color);
      border-width: 0.125em 0.125em 0.25em 0.125em;
      border-radius: 0.25em;
    }

    .formatted-text table {
      width: 100%;
      margin: 1em 0;
      border-collapse: collapse;
    }

    .formatted-text td {
      padding: 0.75em;
      border: var(--min-size) solid var(--border-color);
    }

    .formatted-text th {
      padding: 0.75em;
      border: var(--min-size) solid var(--border-color);
    }

    .formatted-text tr {
      border-bottom: var(--min-size) solid var(--border-color);
    }

    .formatted-text col {
      border: var(--min-size) solid var(--border-color);
    }

    .formatted-text colgroup {
      border: var(--min-size) solid var(--border-color);
    }

    .formatted-text.is-simple * {
      font-size: 1em;
    }
  }
</style>
