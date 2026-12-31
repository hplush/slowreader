import type { StorybookConfig } from '@storybook/svelte-vite'
import { join } from 'node:path'
import type { InlineConfig } from 'vite'

export default {
  addons: ['@storybook/addon-themes', '@storybook/addon-a11y'],
  core: {
    // Dev Container exposes Storybook by --host 0.0.0.0
    allowedHosts: true,
    disableTelemetry: true
  },
  features: {
    sidebarOnboardingChecklist: false
  },
  framework: '@storybook/svelte-vite',
  stories: ['../stories/**/*.stories.svelte'],
  storySorts: [{ method: 'alphabetical' }],
  viteFinal(config: InlineConfig) {
    config.publicDir = 'public'
    config.plugins = [
      ...(config.plugins ?? []),
      {
        enforce: 'pre',
        name: 'mock-environment',
        resolveId(source, importer) {
          if (
            source === './environment.ts' &&
            importer?.endsWith('/main/browser.ts')
          ) {
            return join(import.meta.dirname, '../stories/environment.ts')
          }
          return undefined
        }
      },
      {
        enforce: 'pre',
        name: 'mock-version',
        transform(code, id) {
          if (id.endsWith('/api/index.ts')) {
            return code.replace(/VERSION = '[^']+'/, "VERSION = '0.20260101.0'")
          }
          return undefined
        }
      }
    ]
    return config
  }
} satisfies StorybookConfig
