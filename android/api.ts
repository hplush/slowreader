import type { FetchRequest } from '../extension/api.ts'

export const BRIDGE = 1

export const MIN_BRIDGE = 1

export type HapticPrimitive =
  | 'click'
  | 'lowTick'
  | 'quickFall'
  | 'quickRise'
  | 'slowRise'
  | 'spin'
  | 'thud'
  | 'tick'

export interface HapticStep {
  delay: number
  primitive: HapticPrimitive
  scale: number
}

export type ToWrapper =
  | { bridge: number; type: 'hello' }
  | { id: number; request: FetchRequest; type: 'fetch' }
  | { id: number; type: 'abort' }
  | { steps: HapticStep[]; type: 'haptic' }
  | { type: 'leave' }
  | { type: 'ping' }

export type WrapperAnswer =
  | { base64: string; id: number; type: 'chunk' }
  | { error: string; id: number; type: 'error' }
  | {
      headers: [string, string][]
      id: number
      redirected: boolean
      status: number
      type: 'head'
      url: string
    }
  | { id: number; type: 'end' }

export type FromWrapper =
  | WrapperAnswer
  | {
      bridge: number
      primitives: HapticPrimitive[]
      type: 'hello'
      version?: string
    }
  | { type: 'pong' }
  | { reason: string; type: 'stopped' }
