import type { FromWrapper, ToWrapper } from '../web/wrapper/api.ts'

export const BRIDGE = 1

export const MIN_BRIDGE = 1

export type ToAndroid = { type: 'leave' } | { type: 'ping' } | ToWrapper

export type FromAndroid =
  | FromWrapper
  | { reason: string; type: 'stopped' }
  | { type: 'pong' }
