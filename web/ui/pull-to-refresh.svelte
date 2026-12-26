<script lang="ts">
  import { mdiAlertCircleOutline, mdiRefresh } from '@mdi/js'
  import {
    getGestureDirection,
    getPullProgress,
    isRefreshing,
    openRefresh,
    refreshOrOpenPopup,
    refreshTotalProgress
  } from '@slowreader/core'
  import { flushSync, onMount } from 'svelte'
  import { on } from 'svelte/events'

  import { isMotionReduced } from '../stores/media-queries.ts'
  import Icon from './icon.svelte'
  import NavbarProgress from './navbar/progress.svelte'

  let shown = $state(false)
  let ready = $state(false)
  let indicator: HTMLElement | undefined = $state()
  let arrow: HTMLElement | undefined = $state()

  onMount(() => {
    let page = document.querySelector<HTMLElement>('#page')
    let main = page?.closest<HTMLElement>('.main')
    if (!page || !main) return
    let forget: (() => void) | undefined

    // Native apps do not stretch the page together with the pulled icon
    let stretchOnlyBottom = (): void => {
      main.style.overscrollBehaviorY = main.scrollTop > 0 ? '' : 'none'
    }

    function hide(): void {
      shown = false
      ready = false
    }

    stretchOnlyBottom()
    let unbindScroll = on(main, 'scroll', stretchOnlyBottom, { passive: true })

    let unbind = on(
      page,
      'touchstart',
      start => {
        forget?.()
        let first = start.touches[0]
        if (!first || shown || start.touches.length > 1 || main.scrollTop > 0) {
          return
        }
        let x = 0
        let progress = 0
        let unbinds = [
          on(
            page,
            'touchmove',
            event => {
              let touch = event.touches[0]
              if (!touch) return
              let dy = touch.clientY - first.clientY
              if (!indicator) {
                let direction = getGestureDirection(
                  touch.clientX - first.clientX,
                  dy
                )
                if (!direction) return
                if (direction !== 'down') {
                  forget?.()
                  return
                }
                let rect = page.getBoundingClientRect()
                x = Math.round(
                  rect.left + rect.width / 2 - window.innerWidth / 2
                )
                shown = true
                flushSync()
              }
              if (!indicator) return
              progress = getPullProgress(dy)
              indicator.style.translate = `${x}px ${Math.round(progress * 64)}px`
              indicator.style.opacity = `${progress}`
              if (arrow) arrow.style.rotate = `${progress}turn`
              if (ready !== (progress === 1)) ready = progress === 1
            },
            { passive: true }
          ),
          on(page, 'touchend', () => {
            if (progress === 1) refreshOrOpenPopup()
            forget?.()
          }),
          on(page, 'touchcancel', () => {
            forget?.()
          })
        ]
        forget = () => {
          forget = undefined
          for (let i of unbinds) i()
          if (!indicator) return
          if (isMotionReduced()) {
            hide()
          } else {
            indicator
              .animate(
                { opacity: 0, translate: `${x}px 0` },
                { duration: 200, easing: 'ease-in', fill: 'forwards' }
              )
              .finished.then(hide, hide)
          }
        }
      },
      { passive: true }
    )

    return () => {
      unbind()
      unbindScroll()
      main.style.overscrollBehaviorY = ''
      forget?.()
    }
  })
</script>

{#if shown}
  <div bind:this={indicator} class="pull-to-refresh" aria-hidden="true">
    {#if ready && $isRefreshing}
      <NavbarProgress {...$refreshTotalProgress} />
    {:else if ready && $openRefresh}
      <div class="pull-to-refresh_error">
        <Icon path={mdiAlertCircleOutline} />
      </div>
    {:else}
      <div bind:this={arrow}>
        <Icon path={mdiRefresh} />
      </div>
    {/if}
  </div>
{/if}

<style lang="postcss">
  :global {
    .pull-to-refresh {
      position: fixed;
      top: var(--safe-top);
      inset-inline: 0;
      z-index: 5;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 2.5rem;
      height: 2.5rem;
      margin: -2.5rem auto 0 auto;
      pointer-events: none;
      background: --tune-background(--current);
      border-radius: 50%;
      box-shadow: var(--soft-button-shadow);
      will-change: translate, opacity;
    }

    .pull-to-refresh_error {
      color: var(--dangerous-text-color);
    }
  }
</style>
