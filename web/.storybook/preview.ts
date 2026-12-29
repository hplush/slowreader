// Must run before the app binds to the environment
import '../stories/environment.ts'
import '../main/browser.ts'

import '../main/index.css'
import '../main/loader.css'

import { LOCALES } from '@slowreader/api'
import { i18n, loadLocale } from '@slowreader/core'
import { withThemeByClassName } from '@storybook/addon-themes'
import type { Preview } from '@storybook/svelte'
import { INITIAL_VIEWPORTS, MINIMAL_VIEWPORTS } from 'storybook/viewport'

import { translationLoader } from '../stores/locale.ts'
import { resetScene, sceneReady } from '../stories/scene-loading.ts'

type Text = { [key: string]: Text } | string

let markedMessages: string[] | undefined

function addMark(text: Text, mark: string): Text {
  if (typeof text === 'string') return text + mark
  return Object.fromEntries(
    Object.entries(text).map(([key, value]) => [key, addMark(value, mark)])
  )
}

// scripts/scan-stories.ts finds messages in the story by these invisible
// numbers from Unicode tag characters
function markMessages(): void {
  if (markedMessages) return
  markedMessages = []
  let blocks = i18n.cache.en as unknown as Record<string, Record<string, Text>>
  for (let [name, block] of Object.entries(blocks)) {
    for (let [key, text] of Object.entries(block)) {
      let digits = Array.from(String(markedMessages.length), digit =>
        String.fromCodePoint(0xe0030 + Number(digit))
      )
      block[key] = addMark(text, `\u{E0001}${digits.join('')}\u{E007F}`)
      markedMessages.push(`${name}.${key}`)
    }
  }
  Object.assign(window, { markedMessages })
}

export default {
  async beforeEach({ globals }) {
    if (globals.marks === 'on') markMessages()
    await loadLocale(String(globals.locale), translationLoader)
  },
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
  globalTypes: {
    locale: {
      toolbar: { dynamicTitle: true, icon: 'globe', items: [...LOCALES] }
    }
  },
  initialGlobals: { locale: 'en', marks: 'off' },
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
