import { computed } from 'nanostores'

import { fatal } from './errors.ts'
import { router } from './router.ts'
import { themeWarmth, type ThemeWarmth } from './settings.ts'

/**
 * Colors of the app’s background:
 *
 * - `comfort`: yellow-ish “better to eyes” theme for the reading.
 * - `fast`: theme on fast pages to force people read them more rare.
 * - `error`: dangerous hue.
 */
export type ThemeMode = 'comfort' | 'error' | 'fast'

export const themeMode = computed(
  [router, fatal],
  (route, error): ThemeMode => {
    if (error || route.route === 'fatal') {
      return 'error'
    } else if (route.route === 'fast') {
      return 'fast'
    } else {
      return 'comfort'
    }
  }
)

type Warmth = Exclude<ThemeWarmth, 'auto'>

/**
 * Colors for popups and links, which can be about Fun on Useful page
 * and vice versa.
 */
export const readingWarmth = computed(
  themeWarmth,
  (warmth): Record<'fast' | 'slow', Warmth> => ({
    fast: warmth === 'warm' ? 'warm' : 'neutral',
    slow: warmth === 'neutral' ? 'neutral' : 'warm'
  })
)

/**
 * Colors for the whole page and for controls floating above it.
 */
export const pageWarmth = computed(
  [themeMode, readingWarmth],
  (mode, warmth): Warmth => {
    if (mode === 'error') {
      // Error colors replace only a part of warm ones
      return 'warm'
    } else {
      return mode === 'fast' ? warmth.fast : warmth.slow
    }
  }
)
