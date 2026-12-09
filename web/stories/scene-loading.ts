let dbWaiting = new Set<string>()
let dbLastMessage = 0

type DbMessage = {
  id?: number
  rows?: [number, unknown][]
  sub?: number
  type?: string
}

export function trackDatabase(port: MessagePort): void {
  let post = port.postMessage.bind(port)
  port.postMessage = (message: DbMessage) => {
    dbLastMessage = performance.now()
    if (message.id !== undefined) dbWaiting.add(`id${message.id}`)
    if (message.type === 'sql:subscribe') dbWaiting.add(`sub${message.sub}`)
    post(message)
  }
  port.addEventListener('message', ({ data }: MessageEvent<DbMessage>) => {
    dbLastMessage = performance.now()
    if (data.id !== undefined) dbWaiting.delete(`id${data.id}`)
    if (data.sub !== undefined) dbWaiting.delete(`sub${data.sub}`)
    if (data.type === 'sql:updated') {
      for (let [sub] of data.rows ?? []) dbWaiting.delete(`sub${sub}`)
    }
  })
}

export async function databaseIdle(): Promise<void> {
  while (dbWaiting.size > 0 || performance.now() - dbLastMessage < 30) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

let scene: Promise<void> | undefined

export function startScene(filling: Promise<void>): void {
  scene = filling
}

export function resetScene(): void {
  scene = undefined
}

export async function sceneReady(): Promise<void> {
  if (scene) await scene
  await databaseIdle()
}
