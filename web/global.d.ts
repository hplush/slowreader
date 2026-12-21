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

declare module '*.avif'
declare module '*.png'

declare module '*.svg?path' {
  let path: string
  export default path
}

interface Window {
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

interface WindowEventMap {
  beforeinstallprompt: BeforeInstallPromptEvent
}
