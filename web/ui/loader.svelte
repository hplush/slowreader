<script lang="ts" module>
  // On the app start this component replaces the loader from index.html.
  // New element starts the animation from the beginning and the bar jumps,
  // so every loader takes the phase of the first one.
  let phase: number | undefined

  function getBouncing(loader: Element): Animation[] {
    return loader
      .getAnimations({ subtree: true })
      .filter(
        i =>
          i instanceof CSSAnimation && i.animationName === '--loader-bouncing'
      )
  }

  function syncPhase(loader: Element): void {
    if (phase === undefined) {
      let previous = document.querySelector('#loader') ?? loader
      let start = getBouncing(previous)[0]?.startTime
      if (start === null || start === undefined) return
      phase = Number(start)
    }
    for (let animation of getBouncing(loader)) {
      animation.startTime = phase
    }
  }
</script>

<script lang="ts">
  import { reportLoader, commonMessages as t } from '@slowreader/core'

  let {
    align = 'center',
    delayed = false,
    finished = false,
    label = $t.loading,
    size = 'normal',
    track = 'unnamed',
    value,
    variant = 'auto'
  }: {
    align?: 'center' | 'end'
    delayed?: boolean
    finished?: boolean
    label?: string
    size?: 'normal' | 'wide'
    track?: string
    value?: boolean | number
    variant?: 'accent' | 'auto'
  } = $props()
</script>

<progress
  class={{
    'is-accent': variant === 'accent',
    'is-delayed': delayed,
    'is-end': align === 'end',
    'is-finished': finished,
    'is-wide': size === 'wide',
    'loader': true
  }}
  {@attach syncPhase}
  {@attach progress => {
    if (typeof value === 'number') {
      progress.value = value
    } else {
      progress.removeAttribute('value')
    }
  }}
  {@attach () => reportLoader(track)}
  aria-label={label}
></progress>

<style>
  /* Styles are in main/loader.css */
  :global {
    .loader.is-accent {
      --loader-background: oklch(1 0 0 / 20%);
      --loader-bar: oklch(1 0 0);
    }

    .loader.is-end {
      margin-inline-end: 0;
    }

    .loader.is-wide {
      min-width: 100%;
    }

    /* Fast loading finishes before the loader flashes */
    .loader.is-delayed {
      animation: --loader-delayed 200ms step-end;
    }

    @keyframes --loader-delayed {
      from {
        visibility: hidden;
      }
    }

    /* Keeps the space to not move the content after the loading */
    .loader.is-finished {
      visibility: hidden;
    }

    @media (prefers-reduced-motion: reduce) {
      .loader {
        background: repeating-linear-gradient(
          -45deg,
          var(--loader-bar),
          var(--loader-bar) 0.625rem,
          var(--loader-background) 0.625rem,
          var(--loader-background) 1.25rem
        );
      }

      .loader::after {
        display: none;
      }

      .loader::-webkit-progress-value {
        background: transparent;
        animation: none !important;
      }

      .loader::-moz-progress-bar {
        background: transparent;
        animation: none !important;
      }
    }
  }
</style>
