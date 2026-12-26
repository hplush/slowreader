<script lang="ts">
  import { mdiAlertCircleOutline, mdiRefresh } from '@mdi/js'
  import {
    getGestureDirection,
    getPull,
    isRefreshing,
    openRefresh,
    PULL_REST_OFFSET,
    refreshOrOpenPopup,
    refreshTotalProgress
  } from '@slowreader/core'
  import { flushSync, onMount } from 'svelte'
  import { on } from 'svelte/events'

  import { isMotionReduced } from '../stores/media-queries.ts'
  import { playHaptic } from '../wrapper/index.ts'
  import Icon from './icon.svelte'
  import NavbarProgress from './navbar/progress.svelte'

  let shown = $state(false)
  let ready = $state(false)
  let indicator: HTMLElement | undefined = $state()
  let arrow: HTMLElement | undefined = $state()

  function animate(
    element: HTMLElement,
    keyframe: PropertyIndexedKeyframes,
    duration: number
  ): Promise<unknown> {
    return element.animate(keyframe, {
      duration: isMotionReduced() ? 0 : duration,
      easing: 'cubic-bezier(0.17, 0.84, 0.44, 1)',
      fill: 'forwards'
    }).finished
  }

  // Refresh can take minutes, but the icon covers the page
  function refreshedOrTimeout(): Promise<void> {
    return new Promise(resolve => {
      let unbind = isRefreshing.listen(finish)
      let timeout = setTimeout(finish, 1500)
      function finish(): void {
        clearTimeout(timeout)
        unbind()
        resolve()
      }
      if (!isRefreshing.get()) finish()
    })
  }

  onMount(() => {
    let page = document.querySelector<HTMLElement>('#page')
    let main = page?.closest<HTMLElement>('.main')
    if (!page || !main) return
    let forget: (() => void) | undefined

    // Native apps do not stretch the page together with the pulled icon
    let stretchOnlyBottom = (): void => {
      main.style.overscrollBehaviorY = main.scrollTop > 0 ? '' : 'none'
    }

    async function release(x: number, started: boolean): Promise<void> {
      if (!indicator) return
      if (started) {
        await animate(
          indicator,
          { translate: `${x}px ${PULL_REST_OFFSET}px` },
          200
        )
        await refreshedOrTimeout()
      }
      if (ready) {
        await animate(indicator, { scale: 0 }, 150)
      } else {
        await animate(indicator, { translate: `${x}px 0` }, 200)
      }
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
        let startY = 0
        let started = false
        let unbinds = [
          on(
            page,
            'touchmove',
            event => {
              let touch = event.touches[0]
              if (!touch) return
              if (!indicator) {
                let direction = getGestureDirection(
                  touch.clientX - first.clientX,
                  touch.clientY - first.clientY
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
                startY = touch.clientY
                shown = true
                flushSync()
              }
              if (!indicator) return
              let pull = getPull(touch.clientY - startY)
              indicator.style.translate = `${x}px ${pull.offset}px`
              if (arrow) {
                arrow.style.rotate = `${pull.turn}turn`
                arrow.style.opacity = `${pull.opacity}`
              }
              if (pull.ready && !ready) playHaptic('refresh')
              if (ready !== pull.ready) ready = pull.ready
            },
            { passive: true }
          ),
          on(page, 'touchend', () => {
            if (ready) {
              started = !openRefresh.get()
              refreshOrOpenPopup()
            }
            forget?.()
          }),
          on(page, 'touchcancel', () => {
            forget?.()
          })
        ]
        forget = () => {
          forget = undefined
          for (let i of unbinds) i()
          void release(x, started)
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
      will-change: translate;
    }

    .pull-to-refresh_error {
      color: var(--dangerous-text-color);
    }
  }
</style>
