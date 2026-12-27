import type { FromWrapper, ToWrapper } from '../web/wrapper/api.ts'

export const BRIDGE = 1

export const MIN_BRIDGE = 1

export type IosTabName = 'fast' | 'menu' | 'slow'

export interface IosTab {
  dot: boolean
  name: string
  tab: IosTabName
}

export type IosMenu =
  | { current?: IosTabName; tabs: IosTab[]; visible: true }
  | { visible: false }

export type ToIos =
  | { inApp: boolean; type: 'link'; url: string }
  | { menu: IosMenu; type: 'menu' }
  | { type: 'linksSaved'; urls: string[] }
  | { returnUrl: string; type: 'signIn'; url: string }
  | ToWrapper

export type FromIos =
  | FromWrapper
  | { lockFun: boolean; type: 'focus' }
  | { tab: IosTabName; type: 'tab' }
  | { type: 'links'; urls: string[] }
