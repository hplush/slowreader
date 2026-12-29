// Dependency Injection of unique behavior for web client.

import { windowPersistentEvents } from '@nanostores/persistent'
import {
  loadLocale,
  localeSetting,
  type Network,
  type NetworkType,
  printWarning,
  setLayoutType,
  setProxyAsRequestMethod,
  setRequestMethod,
  setupEnvironment,
  usedRequestMethod
} from '@slowreader/core'
import { effect } from 'nanostores'

import { clipboardReadable, readClipboard } from '../lib/clipboard.ts'
import {
  loadEncryptionKey,
  saveEncryptionKey,
  waitKeySaving
} from '../lib/encryption-key.ts'
import { mediaCache } from '../lib/media-cache.ts'
import {
  createPasskey,
  getPasskey,
  passkeySupport,
  signalPasskeys
} from '../lib/passkey.ts'
import { savePassword } from '../lib/password.ts'
import { updateClient } from '../stores/client-update.ts'
import { safariNeedsInstall } from '../stores/install.ts'
import { locale, translationLoader } from '../stores/locale.ts'
import { mobileMedia, tabletMedia } from '../stores/media-queries.ts'
import { restarting } from '../stores/restart.ts'
import { getURL, openRoute, urlRouter } from '../stores/url-router.ts'
import { detectAndroid, leaveToAnotherSite } from '../wrapper/android.ts'
import { wrapperRequest } from '../wrapper/index.ts'
import {
  detectIos,
  isIos,
  openIosSignIn,
  systemFocusLock
} from '../wrapper/ios.ts'
import { storage } from './check-storage.ts'
import { createDatabase, deleteLocalData, dumpDatabase } from './database.ts'
import { detectExtension, extensionRequest } from './extension.ts'
import { createTelegram } from './telegram.ts'

try {
  await loadLocale(localeSetting.get() ?? locale.get(), translationLoader)
} catch (e) {
  // eslint-disable-next-line no-console
  console.error(e)
}

let server = location.hostname
let proxy = '/proxy/'
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  proxy = 'http://127.0.0.1:2554/proxy/'
  server = '127.0.0.1:2554'
} else if (location.hostname === 'slowreader.app') {
  proxy = 'https://proxy.slowreader.app/'
} else if (location.hostname === 'dev.slowreader.app') {
  proxy = 'https://proxy.dev.slowreader.app/'
}

detectExtension()
detectAndroid()
detectIos()

effect(usedRequestMethod, method => {
  if (method === 'extension') {
    setRequestMethod(extensionRequest)
  } else if (method === 'wrapper') {
    setRequestMethod(wrapperRequest)
  } else {
    setProxyAsRequestMethod(proxy)
  }
})

function detectNetwork(): Network {
  let type: NetworkType
  let saveData: boolean | undefined

  if (navigator.connection) {
    saveData = navigator.connection.saveData
    if (navigator.connection.type === 'cellular') {
      type = 'paid'
    } else if (
      navigator.connection.type === 'wifi' ||
      navigator.connection.type === 'ethernet'
    ) {
      type = 'free'
    } else {
      type = 'unknown'
    }
  }

  return { online: navigator.onLine, saveData, type }
}

effect([mobileMedia, tabletMedia], (mobile, tablet) => {
  if (mobile) {
    setLayoutType('mobile')
  } else if (tablet) {
    setLayoutType('tablet')
  } else {
    setLayoutType('desktop')
  }
})

setupEnvironment({
  baseRouter: urlRouter,
  cleanStorage() {
    localStorage.clear()
    localStorage.setItem('slowreader:wipe', 'yes')
    void saveEncryptionKey(undefined)
    return deleteLocalData()
  },
  clipboard: { read: readClipboard, readable: clipboardReadable },
  createPasskey,
  databaseCreator: createDatabase,
  errorEvents: window,
  dumpDatabase,
  forceWelcome: safariNeedsInstall,
  getPasskey,
  getSession() {
    // Browser will use session from http-only cookie
    return undefined
  },
  loadEncryptionKey,
  locale,
  mediaCache,
  oauthRedirect: location.origin + getURL('accounts'),
  onExit(listener) {
    window.addEventListener('pagehide', listener)
    return () => {
      window.removeEventListener('pagehide', listener)
    }
  },
  onNetwork(listener) {
    function update(): void {
      listener(detectNetwork())
    }
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    navigator.connection?.addEventListener('change', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
      navigator.connection?.removeEventListener('change', update)
    }
  },
  onVisibilityChange(listener) {
    function update(): void {
      listener(!document.hidden)
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
    }
  },
  openOAuthPage(url) {
    if (isIos.get()) {
      openIosSignIn(url)
    } else {
      leaveToAnotherSite(url)
    }
    return new Promise(() => {})
  },
  openRoute,
  passkeySupport,
  persistentEvents: windowPersistentEvents,
  persistentStore: storage,
  restartApp() {
    restarting.set(true)
    void waitKeySaving().then(() => {
      location.reload()
    })
  },
  saveEncryptionKey,
  saveFile(filename, content) {
    let url = URL.createObjectURL(content)
    let a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  },
  savePassword,
  saveSession() {
    // Browser will keep session in http-only cookie
  },
  server,
  signalPasskeys,
  systemFocusLock,
  telegramCreator: createTelegram,
  tokensOnlyOnDevice: isIos.get(),
  translationLoader,
  updateClient,
  warn(e) {
    let { details, title } = printWarning(e)
    /* eslint-disable no-console */
    console.warn(title)
    if (details.length > 0) {
      console.groupCollapsed('Details')
      for (let i of details) {
        console.log(i)
      }
      console.groupEnd()
    }
    /* eslint-enable no-console */
  }
})
