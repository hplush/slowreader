import { persistentJSON } from '@nanostores/persistent'

import { getEnvironment } from './environment.ts'
import type {
  AccountCredentials,
  AccountService,
  AccountValue
} from './schema.ts'

/**
 * Telegram has own session on every device. For other services it has tokens,
 * when `tokensOnlyOnDevice` forbids to sync them.
 */
export type DeviceSession =
  | {
      credentials: AccountCredentials
      device?: undefined
      expired?: boolean
      service: AccountService
    }
  | { credentials?: undefined; device: string; service: AccountService }

export const deviceSessions = persistentJSON<Record<string, DeviceSession>>(
  'slowreader:device-sessions',
  {}
)

export function saveDeviceSession(
  accountId: string,
  session: DeviceSession
): void {
  deviceSessions.set({ ...deviceSessions.get(), [accountId]: session })
}

/**
 * Service ended the session by itself, like after user’s request
 * in the official app.
 */
export function forgetDeviceSession(device: string): void {
  deviceSessions.set(
    Object.fromEntries(
      Object.entries(deviceSessions.get()).filter(
        ([, session]) => session.device !== device
      )
    )
  )
}

/**
 * Loaders take tokens from the account. Other devices could still sync
 * their tokens and the mark that these tokens expired.
 */
export function useDeviceTokens(account: AccountValue): AccountValue {
  if (!getEnvironment().tokensOnlyOnDevice) return account
  let session = deviceSessions.get()[account.id]
  return {
    ...account,
    credentials: session?.credentials ?? null,
    expired: !!session?.credentials && !!session.expired
  }
}
