// Must run before the app binds to the environment
import '../stories/environment.ts'
import '../main/browser.ts'

import '../main/index.css'
import '../main/loader.css'

import { withThemeByClassName } from '@storybook/addon-themes'
import type { Preview } from '@storybook/svelte'
import { INITIAL_VIEWPORTS, MINIMAL_VIEWPORTS } from 'storybook/viewport'

import { resetScene, sceneReady } from '../stories/scene-loading.ts'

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
  // Screenshot and play() wait for mount()
  mount: context => async () => {
    resetScene()
    // To fix anti-aliasing noise from partial rendering
    context.canvasElement.style.opacity = '0'
    try {
      await (context.renderToCanvas as () => Promise<void>)()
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
        },
        duoClosed: {
          name: 'iPhone Duo closed',
          styles: {
            height: '678px',
            width: '466px'
          },
          type: 'mobile'
        },
        duoOpened: {
          name: 'iPhone Duo opened',
          styles: {
            height: '669px',
            width: '951px'
          },
          type: 'tablet'
        }
      }
    }
  }
} satisfies Preview
