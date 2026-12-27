import type { FromWrapper, ToWrapper } from '../web/wrapper/api.ts'

export const BRIDGE = 1

export const MIN_BRIDGE = 1

export type IosTabName = 'fast' | 'menu' | 'slow'

export interface IosTab {
  dot: boolean
  name: string
  tab: IosTabName
}

export interface IosButton {
  color?: 'accent' | 'dangerous' | 'success'
  disabled: boolean
  group: number
  hideFirst: boolean
  holdName?: string
  id: string
  loading: boolean
  name: string
  pngBase64: string
  pressed: boolean
}

export type IosMenu =
  | { current?: IosTabName; tabs: IosTab[]; visible: true }
  | { visible: false }

export type IosToolbar =
  | {
      backName: string
      buttons: IosButton[]
      moreName: string
      visible: true
      wholeScreen: boolean
    }
  | { visible: false }

export type ToIos =
  | { inApp: boolean; type: 'link'; url: string }
  | { menu: IosMenu; type: 'menu' }
  | { toolbar: IosToolbar; type: 'toolbar' }
  | { type: 'linksSaved'; urls: string[] }
  | { returnUrl: string; type: 'signIn'; url: string }
  | ToWrapper

export type FromIos =
  | FromWrapper
  | { id: string; type: 'hold' }
  | { id: string; type: 'press' }
  | { lockFun: boolean; type: 'focus' }
  | { tab: IosTabName; type: 'tab' }
  | { type: 'back' }
  | { type: 'links'; urls: string[] }
