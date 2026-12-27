import type { WrapperStep } from '../core/request.ts'
import type { FromWrapper, ToWrapper } from '../web/wrapper/api.ts'

export const BRIDGE = 1

export const MIN_BRIDGE = 1

export type ToAndroid = { type: 'leave' } | { type: 'ping' } | ToWrapper

export type FromAndroid =
  | FromWrapper
  | { reason: string; type: 'stopped' }
  | { steps: WrapperStep[]; type: 'steps' }
  | { type: 'pong' }
