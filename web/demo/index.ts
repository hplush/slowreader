import type { ComponentsJSON } from '@nanostores/i18n'
import { LOCALES } from '@slowreader/api'

import { loadLocale } from '../../core/i18n.ts'
import { demoMessages } from '../../core/messages/demo/en.ts'
import { saveEncryptionKey } from '../lib/encryption-key.ts'
import type { FromWorker, ToWorker } from './opfs-worker.ts'

type Manifest = {
  database: { file: string; sha256: string }
  storage: Record<string, string>
}

// CSP requires Trusted Types for the worker URL and allows only these
// policy names
if (window.trustedTypes && !window.trustedTypes.defaultPolicy) {
  window.trustedTypes.createPolicy('default', {
    createScriptURL(url) {
      if (new URL(url, location.href).origin !== location.origin) {
        throw new Error(`Blocked script from ${url}`)
      }
      return url
    }
  })
}

let wanted = new URLSearchParams(location.search).get('locale')
let locale = LOCALES.find(i => i === wanted) ?? 'en'

let translations = import.meta.glob<{ default: ComponentsJSON[string] }>(
  '../../core/messages/demo/*.jsonc'
)

let caption = document.getElementById('caption')!
let loader = document.getElementById('loader')!

let theme = localStorage.getItem('slowreader:theme') || 'system'
document.documentElement.classList.toggle('is-dark-theme', theme === 'dark')
document.documentElement.classList.toggle('is-light-theme', theme === 'light')

function message(text: string): void {
  loader.hidden = true
  caption.removeAttribute('aria-hidden')
  caption.classList.add('is-message')
  caption.textContent = text
}

async function appIsOpen(): Promise<boolean> {
  if (!navigator.locks) return false
  let { held = [], pending = [] } = await navigator.locks.query()
  // The app’s leader tab holds this lock while it is open
  return [...held, ...pending].some(lock => lock.name === 'logux_leader')
}

async function load(path: string): Promise<Response> {
  let response = await fetch(path, { cache: 'no-store' })
  if (!response.ok) {
    throw new Error(`${path} answered ${response.status}`)
  }
  return response
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  let digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
}

// Safari has no createWritable(), but every browser has the sync handle
// in a worker
function write(bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  return new Promise((resolve, reject) => {
    let worker = new Worker(new URL('./opfs-worker.ts', import.meta.url), {
      type: 'module'
    })
    worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
      worker.terminate()
      if (data.done) {
        resolve()
      } else {
        reject(new Error(data.error))
      }
    })
    worker.addEventListener('error', e => {
      worker.terminate()
      reject(new Error(e.message))
    })
    worker.postMessage({ bytes, name: 'demo.sqlite' } satisfies ToWorker, [
      bytes.buffer
    ])
  })
}

function getRandomUserId(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    i => i % 10
  ).join('')
}

async function translate(): Promise<void> {
  await loadLocale(locale, async name => {
    let demo = await translations[`../../core/messages/demo/${name}.jsonc`]!()
    return { demo: demo.default }
  })
  let { copying } = demoMessages.get()
  document.documentElement.lang = locale
  document.title = `${copying} › Slow Reader`
  loader.ariaLabel = copying
  caption.textContent = copying
}

async function copy(): Promise<void> {
  await translate()
  if (await appIsOpen()) {
    message(demoMessages.get().appOpen)
    return
  }
  if (localStorage.getItem('slowreader:userId')) {
    message(demoMessages.get().hasData)
    return
  }

  let manifest = (await (
    await load(locale === 'en' ? '/demo.json' : `/demo.${String(locale)}.json`)
  ).json()) as Manifest
  let bytes = new Uint8Array(
    await (await load(`/${manifest.database.file}`)).arrayBuffer()
  )
  // The settings cache the IDs of the rows of their own build, so a database
  // from another build would leave the menu pointing to missing feeds
  if ((await sha256(bytes)) !== manifest.database.sha256) {
    message(demoMessages.get().differentBuilds)
    return
  }

  // The database goes first: the settings without it start the app with
  // an empty database, which its schema mark claims to be already filled
  await write(bytes)
  // App can’t start without a key, but the manifest can’t contain CryptoKey
  await saveEncryptionKey(
    await crypto.subtle.generateKey({ length: 256, name: 'AES-GCM' }, false, [
      'encrypt',
      'decrypt'
    ])
  )

  localStorage.clear()
  for (let [key, value] of Object.entries(manifest.storage)) {
    localStorage.setItem(key, value)
  }
  localStorage.setItem('slowreader:userId', getRandomUserId())
  localStorage.setItem('slowreader:demo', 'yes')
  localStorage.setItem('slowreader:importDemo', 'yes')

  location.href = '/app'
}

copy().catch((e: unknown) => {
  message(
    demoMessages.get().failed({
      error: e instanceof Error ? e.message : String(e)
    })
  )
})
