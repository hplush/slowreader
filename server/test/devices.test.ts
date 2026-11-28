import { deepEqual, equal } from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, afterEach, describe, mock, test } from 'node:test'

import { deviceDays } from '../lib/metrics.ts'
import devicesModule from '../modules/devices.ts'
import { cleanAllTables, closeDb, emptyTestServer } from './utils.ts'

const TOKEN = 'T'.repeat(32)

let dir = mkdtempSync(join(tmpdir(), 'slowreader-devices-'))
let file = join(dir, 'sw.js')
writeFileSync(file, 'self.version = 1')

after(async () => {
  rmSync(dir, { recursive: true })
  await closeDb()
})

type TestServer = ReturnType<typeof emptyTestServer>

async function check(
  server: TestServer,
  etag?: string,
  headers: Record<string, string> = { 'Service-Worker': 'script' }
): Promise<{ body: string; etag: string; status: number }> {
  let response = await server.fetch('/sw.js', {
    headers: etag ? { ...headers, 'If-None-Match': etag } : headers
  })
  return {
    body: await response.text(),
    etag: response.headers.get('etag') ?? '',
    status: response.status
  }
}

function setDay(day: string): void {
  mock.timers.setTime(new Date(`${day}T12:00:00Z`).getTime())
}

function startServer(): TestServer {
  mock.timers.enable({ apis: ['Date'] })
  setDay('2026-11-28')
  let server = emptyTestServer()
  devicesModule(server, TOKEN, file)
  return server
}

describe('server devices', () => {
  afterEach(async () => {
    mock.timers.reset()
    writeFileSync(file, 'self.version = 1')
    await cleanAllTables()
  })

  test('is disabled without token', async () => {
    await using server = emptyTestServer()
    devicesModule(server, undefined, file)
    equal((await check(server)).status, 404)
  })

  test('counts device once per day', async () => {
    await using server = startServer()
    let first = await check(server)
    equal(first.status, 200)
    equal(first.body, 'self.version = 1')
    equal(first.etag.endsWith('.2026-11-28"'), true)
    deepEqual(deviceDays.local, { new: 1, returning: 0 })

    let again = await Promise.all([
      check(server, first.etag),
      check(server, first.etag),
      check(server, first.etag)
    ])
    deepEqual(
      again.map(i => i.status),
      [304, 304, 304]
    )
    equal(again[0].etag, first.etag)
    equal(again[0].body, '')
    deepEqual(deviceDays.local, { new: 1, returning: 0 })

    setDay('2026-11-29')
    let next = await check(server, first.etag)
    equal(next.status, 200)
    equal(next.body, 'self.version = 1')
    equal(next.etag, first.etag.replace('2026-11-28', '2026-11-29'))
    deepEqual(deviceDays.local, { new: 1, returning: 1 })
    equal((await check(server, next.etag)).status, 304)
    deepEqual(deviceDays, {
      cloud: { new: 0, returning: 0 },
      local: { new: 1, returning: 1 }
    })
  })

  test('finds ETag changed by proxy', async () => {
    await using server = startServer()
    let { etag } = await check(server)
    equal((await check(server, `W/${etag}`)).status, 304)
    equal((await check(server, etag.replace(/"$/, '-gzip"'))).status, 304)
    equal((await check(server, `"other", W/${etag}`)).status, 304)
    deepEqual(deviceDays.local, { new: 1, returning: 0 })
  })

  test('separates cloud devices by cookie', async () => {
    await using server = startServer()
    let headers = { 'Cookie': 'session=S', 'Service-Worker': 'script' }
    let { etag } = await check(server, undefined, headers)
    await check(server, undefined, { ...headers, Cookie: 'session=' })
    setDay('2026-11-29')
    await check(server, etag, headers)
    deepEqual(deviceDays, {
      cloud: { new: 1, returning: 1 },
      local: { new: 1, returning: 0 }
    })
  })

  test('ignores requests not from service worker', async () => {
    await using server = startServer()
    let plain = await check(server, undefined, {})
    equal(plain.status, 200)
    equal(plain.body, 'self.version = 1')
    setDay('2026-11-29')
    equal((await check(server, plain.etag, {})).status, 200)
    deepEqual(deviceDays.local, { new: 0, returning: 0 })
  })

  test('gives new version without count on deploy day', async () => {
    await using old = startServer()
    let { etag } = await check(old)
    writeFileSync(file, 'self.version = 2')

    await using server = emptyTestServer()
    devicesModule(server, TOKEN, file)
    writeFileSync(file, 'self.version = 3')
    let updated = await check(server, etag)
    equal(updated.status, 200)
    equal(updated.body, 'self.version = 2')
    equal(updated.etag === etag, false)
    equal(updated.etag.endsWith('.2026-11-28"'), true)
    equal((await check(server, updated.etag)).status, 304)
    deepEqual(deviceDays.local, { new: 1, returning: 0 })

    setDay('2026-11-29')
    equal((await check(server, etag)).status, 200)
    deepEqual(deviceDays.local, { new: 1, returning: 1 })
  })
})
