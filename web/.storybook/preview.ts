// Runs first, so the app binds to the test environment
// oxlint-disable-next-line import/no-duplicates
import '../stories/environment.ts'
import '../main/browser.ts'

import '../main/index.css'
import '../main/loader.css'

import { withThemeByClassName } from '@storybook/addon-themes'
import type { Preview } from '@storybook/svelte'
import { INITIAL_VIEWPORTS, MINIMAL_VIEWPORTS } from 'storybook/viewport'

import { resetScene, sceneReady } from '../stories/environment.ts'

export default {
  decorators: [
    story => {
      document.getElementById('warnings')?.remove()
      return story()
    },
    withThemeByClassName({
      defaultTheme: 'light',
      themes: {
        dark: 'is-dark-theme',
        light: 'is-light-theme'
      }
    })
  ],
  // Storybook marks the story as rendered only after `mount()`,
  // so screenshot tools and `play()` wait for the scene’s data
  mount: context => async () => {
    resetScene()
    // Invisible while the data loads, so the browser paints the story once.
    // Repainting only the changed parts leaves 1px anti-aliasing noise
    // on borders and icons, which changes between screenshots.
    // Not `visibility: hidden`, since a hidden input can not get focus.
    context.canvasElement.style.opacity = '0'
    try {
      // Storybook types `renderToCanvas` on the mount context as `any`
      // oxlint-disable-next-line typescript/no-unsafe-call
      await context.renderToCanvas()
      await sceneReady()
    } finally {
      context.canvasElement.style.opacity = ''
    }
    return context.canvas
  },
  parameters: {
    viewport: {
      options: {
        ...INITIAL_VIEWPORTS,
        ...MINIMAL_VIEWPORTS,
        big: {
          name: 'Big screen',
          styles: {
            height: '1000px',
            width: '1873px'
          },
          type: 'desktop'
        }
      }
    }
  }
} satisfies Preview
