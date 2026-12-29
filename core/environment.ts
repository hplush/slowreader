// Dependency Injection to change behavior in different environment
// (web, mobile native, tests, etc).

import type { TestServer } from '@logux/server'
import type { ComponentsJSON } from '@nanostores/i18n'
import {
  type PersistentEvents,
  type PersistentStore,
  setPersistentEngine
} from '@nanostores/persistent'
import type { Database } from '@nanostores/sql'
import type {
  AuthenticationResponse,
  RegistrationResponse
} from '@slowreader/api'
import { atom, type ReadableAtom, type StoreValue } from 'nanostores'

import type { BaseRouter, HistoryChange, Route, Routes } from './router.ts'

interface DatabaseCreator {
  (): Database
}

export type NetworkType = 'free' | 'paid' | 'unknown' | undefined

export interface Network {
  online: boolean
  saveData: boolean | undefined
  type: NetworkType
}

type NormalizeParams<Params> = {
  [K in keyof Params]: Params[K] extends number ? Params[K] : string
}

type RouterRoutes<Router extends BaseRouter> = {
  [R in Exclude<StoreValue<Router>, undefined> as R['route']]: R['params']
}

type ExactType<Good, A, B> = A extends B ? (B extends A ? Good : never) : never

type ValidateRouter<Router extends BaseRouter> = ExactType<
  Router,
  NormalizeParams<RouterRoutes<Router>>,
  NormalizeParams<Routes>
>

interface EnvironmentListener {
  (env: Environment): (() => void) | (() => void)[] | void
}

interface ErrorEvents {
  addEventListener(
    event: 'error' | 'unhandledrejection',
    listener: (event: {
      error?: unknown
      message?: string
      preventDefault?: () => void
      reason?: unknown
    }) => void
  ): void
}

export interface SavedPassword {
  password: string
  userId: string
}

export interface PasskeyCredential {
  id: string
  transports: string[]
}

export interface PasskeyCreation {
  challenge: string
  conditional?: boolean
  excludeCredentials: PasskeyCredential[]
  prfSalt: Uint8Array<ArrayBuffer>
  rpId: string
  userId: string
}

export interface PasskeyRequest {
  allowCredentials: PasskeyCredential[]
  challenge: string
  conditional?: boolean
  prfSalt: Uint8Array<ArrayBuffer>
  rpId: string
  signal?: AbortSignal
}

/**
 * PRF output is outside of `response`, so it will never be sent
 * to the server by mistake.
 */
export interface PasskeyResult<Response> {
  prf: ArrayBuffer | undefined
  response: Response
}

export interface CachedMedia {
  bytes: number
  height?: number
  width?: number
}

export interface ClipboardReader {
  /**
   * Call it right in the click handler, since browsers allow it only
   * on user action. Returns `undefined` if user or browser denied access.
   */
  read(): Promise<string | undefined>

  /**
   * `false` if user blocked access or the client asks user on every read,
   * like Firefox and Safari. Then paste to the input is faster.
   */
  readable: ReadableAtom<boolean>
}

export interface MediaCache {
  clear(): Promise<void>
  delete(urls: string[]): Promise<void>
  get(url: string): Promise<Blob | undefined>
  has(url: string): Promise<boolean>
  keys(): Promise<string[]>
  put(url: string, response: Response): Promise<CachedMedia>
  size(): Promise<number>
}

/**
 * TDLib speaks JSON on every platform: `@type` is function or object name.
 */
export interface TelegramObject {
  '@type': string
  [field: string]: unknown
}

export type TelegramRequest = TelegramObject

export interface TelegramClient {
  /**
   * Stop TDLib and keep its database.
   */
  close(): Promise<void>

  /**
   * Stop TDLib and delete its database and files.
   */
  destroy(): Promise<void>

  onUpdate(listener: (update: TelegramObject) => void): () => void

  /**
   * Part of the file, which TDLib already downloaded.
   */
  readFile(fileId: number, offset: number, count: number): Promise<Blob>

  /**
   * Answer of TDLib, or `TelegramError` from its `error` object.
   */
  send(request: TelegramRequest): Promise<TelegramObject>
}

export interface TelegramOptions {
  apiHash: string
  apiId: number
  /**
   * Name of TDLib database on this device.
   */
  name: string
}

export type PasskeySignal =
  | { credentialId: string; type: 'unknown' }
  | { ids: string[]; type: 'accepted'; userId: string }
  | { type: 'details'; userId: string }

export interface Environment {
  /**
   * Smart store with current URL (or similar abstraction in your environment).
   */
  baseRouter: BaseRouter

  /**
   * Delete all user data from the device on exit or profile deletion.
   * Rejects when something was not deleted.
   */
  cleanStorage(): Promise<void>

  /**
   * Text from the clipboard to add a link by one click.
   */
  clipboard: ClipboardReader

  /**
   * Create passkey by WebAuthn. Returns `undefined` if user cancelled it.
   */
  createPasskey(
    options: PasskeyCreation
  ): Promise<PasskeyResult<RegistrationResponse> | undefined>

  /**
   * SQL database engine. Like SQLite in Web Worker in Web, in-memory SQLite
   * in Node.js, Expo for mobile, etc. It keeps both Logux log and app’s tables.
   */
  databaseCreator: DatabaseCreator

  /**
   * Read the database file as is to save it for a bug report. Only clients,
   * which can read the file of the working database (like web), have it.
   */
  dumpDatabase?(): Promise<Blob>

  /**
   * `window` in web or `process` in Node.js to track unhandled errors.
   */
  errorEvents: ErrorEvents

  /**
   * Keep welcome page even after user created own feeds,
   * like until PWA install in Safari.
   */
  forceWelcome?: ReadableAtom<boolean>

  /**
   * Sign in or re-auth by passkey. Returns `undefined` if user cancelled it.
   */
  getPasskey(
    options: PasskeyRequest
  ): Promise<PasskeyResult<AuthenticationResponse> | undefined>

  /**
   * Restore server’s session token saved by `saveSession()`.
   */
  getSession(): string | undefined

  /**
   * Restore non-extractable key, saved by `saveEncryptionKey()`.
   */
  loadEncryptionKey(): Promise<CryptoKey | undefined>

  /**
   * Smart store taking user’s language from system.
   */
  locale: ReadableAtom<string>

  /**
   * Post media files for offline reading. It is per-device and is not synced.
   */
  mediaCache: MediaCache

  /**
   * Call the listener with the current network and on every change
   * to not download images over expensive tariff or with Save Data,
   * and to drop connections, which were opened in the previous network.
   */
  onNetwork(listener: (network: Network) => void): () => void

  /**
   * URL of the Accounts page, where OAuth returns after the sign in.
   */
  oauthRedirect: string

  /**
   * Call the listener before the page will be closed or unloaded.
   */
  onExit(listener: () => void): () => void

  /**
   * Call the listener with the current visibility of the app
   * and on every change, like on switching to another tab.
   */
  onVisibilityChange(listener: (visible: boolean) => void): () => void

  /**
   * Open OAuth sign in page of the service and return the fragment
   * of the callback URL or `undefined` if user closed the page.
   */
  openOAuthPage(url: string): Promise<string | undefined>

  /**
   * Change current URL.
   *
   * `back` returns to the previous history entry, if it is this page,
   * so the Back button will not open the closed popup again.
   * Otherwise it replaces the current entry.
   */
  openRoute(page: Route, history: HistoryChange): void

  /**
   * Does the environment support WebAuthn passkeys.
   */
  passkeySupport: boolean

  /**
   * Web `storage` event like API to subscribe for settings changes.
   */
  persistentEvents: PersistentEvents

  /**
   * `localStorage`-like API to keep per-client persistent settings
   * and Logux reducers’ data.
   */
  persistentStore: PersistentStore

  /**
   * Restart app after sign-out to be sure that all in-memory caches are clean.
   */
  restartApp(): void

  /**
   * Ask user to save file to their file system.
   */
  saveFile(filename: string, content: Blob): void

  /**
   * Keep non-extractable encryption key in storage, where scripts can’t
   * read key’s bytes.
   */
  saveEncryptionKey(key: CryptoKey | undefined): Promise<void>

  /**
   * Save credentials to system's password manager.
   */
  savePassword(fields: SavedPassword): Promise<void>

  /**
   * Save server's session token to some secure storage,
   * like httpOnly cookie in web, which scripts can't read.
   */
  saveSession(session: string | undefined): void

  /**
   * Hostname (without protocol) of default Slow Reader server.
   *
   * For test purposes can be also TestServer instance or `"NO_SERVER"`.
   */
  server: string | TestServer

  /**
   * Tell passkey provider about changes in passkeys on the server.
   */
  signalPasskeys(signal: PasskeySignal): void

  /**
   * User asked focus mode of the system, like Work or Sleep, to lock Fun.
   * Missing, if the system does not tell it to apps.
   */
  systemFocusLock?: ReadableAtom<boolean>

  /**
   * Start TDLib, Telegram’s own library. Environment
   * sends `setTdlibParameters` itself, everything after it is on the core.
   *
   * Missing, if the client has no TDLib. Telegram is hidden then.
   */
  telegramCreator?(options: TelegramOptions): TelegramClient

  /**
   * Apple forbids to store tokens of social networks outside of the device.
   * User signs in to them on every device then.
   */
  tokensOnlyOnDevice?: boolean

  /**
   * Load all messages in the language, when user changes it.
   */
  translationLoader: (locale: string) => Promise<ComponentsJSON>

  /**
   * Reload page or open app store page to get latest version.
   */
  updateClient(): Promise<void>

  /**
   * Print warning to help in debugging. Should be not visible by regular user.
   */
  warn(error: unknown): void
}

let currentEnvironment: Environment | undefined

let listeners: EnvironmentListener[] = []
let unbinds: (() => void)[] = []

function runEnvListener(listener: EnvironmentListener): void {
  unbinds = unbinds.concat(listener(currentEnvironment!) ?? [])
}

/**
 * Wait for environment being set and re-run on every environment change.
 */
export function onEnvironment(cb: EnvironmentListener): void {
  /* node:coverage ignore next 3 */
  if (currentEnvironment) {
    runEnvListener(cb)
  }
  listeners.push(cb)
}

/**
 * `onEnvironment()` for listeners, which create the database and the client.
 * They run before other listeners, since those read them.
 */
export function onBoot(cb: EnvironmentListener): void {
  /* node:coverage ignore next 3 */
  if (currentEnvironment) {
    runEnvListener(cb)
  }
  listeners.unshift(cb)
}

export function setupEnvironment<Router extends BaseRouter>(
  env: {
    baseRouter: ValidateRouter<Router>
  } & Environment
): void {
  for (let unbind of unbinds) unbind()

  setPersistentEngine(env.persistentStore, env.persistentEvents)
  currentEnvironment = {
    baseRouter: env.baseRouter,
    cleanStorage: env.cleanStorage,
    clipboard: env.clipboard,
    createPasskey: env.createPasskey,
    databaseCreator: env.databaseCreator,
    dumpDatabase: env.dumpDatabase,
    errorEvents: env.errorEvents,
    forceWelcome: env.forceWelcome,
    getPasskey: env.getPasskey,
    getSession: env.getSession,
    loadEncryptionKey: env.loadEncryptionKey,
    locale: env.locale,
    mediaCache: env.mediaCache,
    oauthRedirect: env.oauthRedirect,
    onExit: env.onExit,
    onNetwork: env.onNetwork,
    onVisibilityChange: env.onVisibilityChange,
    openOAuthPage: env.openOAuthPage,
    openRoute: env.openRoute,
    passkeySupport: env.passkeySupport,
    persistentEvents: env.persistentEvents,
    persistentStore: env.persistentStore,
    restartApp: env.restartApp,
    saveEncryptionKey: env.saveEncryptionKey,
    saveFile: env.saveFile,
    savePassword: env.savePassword,
    saveSession: env.saveSession,
    server: env.server,
    signalPasskeys: env.signalPasskeys,
    systemFocusLock: env.systemFocusLock,
    telegramCreator: env.telegramCreator,
    tokensOnlyOnDevice: env.tokensOnlyOnDevice,
    translationLoader: env.translationLoader,
    updateClient: env.updateClient,
    warn: env.warn
  }

  for (let listener of listeners) {
    runEnvListener(listener)
  }
}

export function getEnvironment(): Environment {
  /* node:coverage ignore next 3 */
  if (!currentEnvironment) {
    throw new Error('No Slow Reader environment')
  }
  return currentEnvironment
}

export type LayoutType = 'desktop' | 'mobile' | 'tablet'

export const layoutType = atom<LayoutType>('desktop')

export function setLayoutType(type: LayoutType): void {
  layoutType.set(type)
}
