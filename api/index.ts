/**
 * Client’s protocol version
 */
export const SUBPROTOCOL = 5

/**
 * Project’s version to use in UI.
 */
export const VERSION = '0.20261224.0'

/**
 * Official languages of the app, landings, and docs.
 */
export const LOCALES = ['en', 'ru'] as const

export type Locale = (typeof LOCALES)[number]

export * from './events.ts'
export * from './http/common.ts'
export * from './http/events.ts'
export * from './http/metrics.ts'
export * from './http/new-password.ts'
export * from './http/passkey-challenge.ts'
export * from './http/password-locked-key.ts'
export * from './http/server-info.ts'
export * from './http/sign-in.ts'
export * from './http/sign-out.ts'
export * from './http/sign-up.ts'
export type { Endpoint, Requester } from './http/utils.ts'
export * from './logux/db.ts'
export * from './logux/passkeys.ts'
export * from './logux/refresh.ts'
export * from './logux/sessions.ts'
export * from './logux/users.ts'
export * from './telegram-app.ts'
export * from './types/auth.ts'
export * from './validators/auth.ts'
export * from './validators/webauthn.ts'
