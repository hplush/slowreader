import type { FromWrapper, ToWrapper } from '../web/wrapper/api.ts'

export const BRIDGE = 1

export const MIN_BRIDGE = 1

export type ToIos =
  | { inApp: boolean; type: 'link'; url: string }
  | { type: 'linksSaved'; urls: string[] }
  | { returnUrl: string; type: 'signIn'; url: string }
  | ToWrapper

export type FromIos =
  | FromWrapper
  | { lockFun: boolean; type: 'focus' }
  | { type: 'links'; urls: string[] }
