/// <reference types="vite/client" />

interface FileSystemFileHandle {
  createSyncAccessHandle(): Promise<{
    close(): Promise<void>
    flush(): void
    truncate(size: number): void
    write(buffer: AllowSharedBufferSource, options?: { at?: number }): number
  }>
}

interface Navigator {
  userAgentData:
    | {
        brands: { brand: string; version: string }[]
        platform: string
      }
    | undefined
  connection:
    | ({
        saveData?: boolean
        type?:
          | 'bluetooth'
          | 'cellular'
          | 'ethernet'
          | 'none'
          | 'other'
          | 'unknown'
          | 'wifi'
          | 'wimax'
      } & EventTarget)
    | undefined
}

interface Performance {
  memory:
    | {
        usedJSHeapSize: number
      }
    | undefined
}

interface StorageEstimate {
  usageDetails:
    | {
        indexedDB?: number
      }
    | undefined
}

declare module '*.svelte' {
  import type { Component } from 'svelte'
  let component: Component
  export default component
}

declare module '*.jsonc' {
  import type { TranslationsJSON } from '@nanostores/i18n'
  let messages: TranslationsJSON
  export default messages
}

declare module '*.avif'
declare module '*.png'

declare module '*.svg?path' {
  let path: string
  export default path
}

interface Window {
  slowreaderLocale: string | undefined
  webkit:
    | {
        messageHandlers?: {
          slowreader?: { postMessage(message: unknown): void }
        }
      }
    | undefined
  PasswordCredential:
    | {
        new (data: { id: string; password: string }): Credential
      }
    | undefined
}

interface CredentialCreationOptions {
  mediation?: CredentialMediationRequirement
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface HTMLElementEventMap {
  hold: CustomEvent
}

interface WindowEventMap {
  beforeinstallprompt: BeforeInstallPromptEvent
}
