// TDLib, Telegram’s own library, compiled to WebAssembly in
// @hplush/tdlib package. It has access to the whole Telegram account,
// so it lives in own worker, which nginx.conf allows only to download
// the app’s files and to connect to Telegram.

import glue from '@hplush/tdlib/td_wasm.js?url'
import wasm from '@hplush/tdlib/td_wasm.wasm?url'

import {
  sendUncaughtErrors,
  type UncaughtMessage
} from '../lib/worker-errors.ts'

interface EmscriptenFs {
  close(stream: object): void
  mkdir(path: string): void
  mount(type: object, options: object, path: string): void
  open(path: string, flags: string): object
  read(
    stream: object,
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number
  ): number
  syncfs(populate: boolean, callback: (error: unknown) => void): void
}

interface Tdlib {
  cwrap(
    name: string,
    returns: 'number',
    args: string[]
  ): (...args: (number | string)[]) => number
  cwrap(
    name: string,
    returns: 'string',
    args: string[]
  ): (...args: (number | string)[]) => string
  cwrap(
    name: string,
    returns: null,
    args: string[]
  ): (...args: (number | string)[]) => void
  FS: EmscriptenFs
  IDBFS: object
  websocket: { on(event: string, callback: () => void): void }
}

export type ToTelegramWorker =
  | { count: number; id: number; offset: number; path: string; type: 'read' }
  | { database: string; type: 'start' }
  | { json: string; type: 'send' }

export type FromTelegramWorker =
  | { data: ArrayBuffer; id: number; type: 'file' }
  | { error: string; id: number; type: 'fileError' }
  | { error: string; type: 'crash' }
  | { json: string; type: 'receive' }
  | { line: string; type: 'log' }
  | { type: 'closed' }
  | { type: 'started' }
  | UncaughtMessage

function post(
  message: FromTelegramWorker,
  transfer: Transferable[] = []
): void {
  postMessage(message, { transfer })
}

/* eslint-disable no-console */
for (let level of ['debug', 'error', 'info', 'log', 'warn'] as const) {
  let print = console[level]
  console[level] = (...lines: unknown[]) => {
    post({ line: lines.join(' '), type: 'log' })
    print.call(console, ...lines)
  }
}
/* eslint-enable no-console */

/**
 * Temporary hack to fix video loading.
 *
 * TDLib tells Telegram that a file part was received only with its next
 * packet, up to 30 seconds later, and Telegram does not send the next part
 * to this connection before that.
 */
async function compileWithFastAck(): Promise<WebAssembly.Module> {
  let response = await fetch(wasm)
  if (!response.ok) throw new Error(`${response.status} ${response.url}`)
  let bytes = await response.arrayBuffer()
  let view = new DataView(bytes)
  // Place of ACK_DELAY from TDLib’s SessionConnection::send_ack()
  // in the file of this exact @hplush/tdlib version
  if (view.getFloat64(5740263, true) === 30) {
    view.setFloat64(5740263, 0, true)
  }
  return WebAssembly.compile(bytes)
}

async function load(): Promise<(message: ToTelegramWorker) => void> {
  let [{ default: createTdlib }, compiled] = await Promise.all([
    import(/* @vite-ignore */ glue) as Promise<{
      default(options: {
        instantiateWasm(
          imports: WebAssembly.Imports,
          done: (instance: WebAssembly.Instance) => void
        ): void
      }): Promise<Tdlib>
    }>,
    compileWithFastAck()
  ])
  let td = await createTdlib({
    instantiateWasm(imports, done) {
      done(new WebAssembly.Instance(compiled, imports))
    }
  })

  let send = td.cwrap('td_emscripten_send', null, ['number', 'string'])
  let receive = td.cwrap('td_emscripten_receive', 'string', [])
  let getTimeout = td.cwrap('td_emscripten_get_timeout', 'number', [])

  td.cwrap('td_emscripten_execute', 'string', ['string'])(
    JSON.stringify({
      '@type': 'setLogVerbosityLevel',
      'new_verbosity_level': import.meta.env.DEV ? 2 : 0
    })
  )

  let saving = Promise.resolve()

  /**
   * TDLib writes its database to memory. Emscripten copies it to IndexedDB
   * only on request, so the session key is lost without it.
   */
  function save(): Promise<void> {
    saving = saving.then(
      () =>
        new Promise(resolve => {
          td.FS.syncfs(false, () => {
            resolve()
          })
        })
    )
    return saving
  }

  let client: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let closing = false

  function receiveAll(): void {
    clearTimeout(timer)
    let closed = false
    let json = receive()
    while (json) {
      post({ json, type: 'receive' })
      if (json.includes('"authorizationStateReady"')) void save()
      if (json.includes('"authorizationStateClosing"')) closing = true
      if (json.includes('"authorizationStateClosed"')) closed = true
      json = receive()
    }
    if (closed) {
      void save().then(() => {
        post({ type: 'closed' })
      })
    } else {
      // TDLib needs one more call to end closing, but asks to sleep 10000 s.
      // Only WebSocket close event wakes it up, and offline there is none.
      timer = setTimeout(receiveAll, closing ? 0 : getTimeout() * 1000)
    }
  }

  function receiveSoon(): void {
    clearTimeout(timer)
    timer = setTimeout(receiveAll, 1)
  }

  for (let event of ['close', 'error', 'message', 'open']) {
    td.websocket.on(event, receiveSoon)
  }

  function read(path: string, offset: number, count: number): ArrayBuffer {
    let stream = td.FS.open(path, 'r')
    try {
      let buffer = new Uint8Array(count)
      let size = td.FS.read(stream, buffer, 0, count, offset)
      return buffer.buffer.slice(0, size)
    } finally {
      td.FS.close(stream)
    }
  }

  return message => {
    if (message.type === 'start') {
      td.FS.mkdir(message.database)
      td.FS.mount(td.IDBFS, {}, message.database)
      td.FS.syncfs(true, () => {
        client = td.cwrap('td_emscripten_create_client_id', 'number', [])()
        setInterval(() => {
          void save()
        }, 5000)
        post({ type: 'started' })
        receiveSoon()
      })
    } else if (message.type === 'send') {
      send(client!, message.json)
      receiveSoon()
    } else {
      try {
        let bytes = read(message.path, message.offset, message.count)
        post({ data: bytes, id: message.id, type: 'file' }, [bytes])
      } catch (e) {
        post({ error: String(e), id: message.id, type: 'fileError' })
      }
    }
  }
}

sendUncaughtErrors()

let loading = load()

// Listener is set before TDLib is loaded to not lose the first message
addEventListener('message', ({ data }: MessageEvent<ToTelegramWorker>) => {
  loading
    .then(process => {
      process(data)
    })
    .catch((e: unknown) => {
      post({ error: String(e), type: 'crash' })
    })
})
