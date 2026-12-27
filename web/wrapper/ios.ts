// iOS app around the web client.

import { atom } from 'nanostores'

let app = window.webkit?.messageHandlers?.slowreader

export const isIos = atom(!!app)
