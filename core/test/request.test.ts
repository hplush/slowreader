import { createProxy } from '@slowreader/proxy'
import { deepEqual, equal } from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, describe, test } from 'node:test'

import {
  createResponse,
  proxyDebug,
  request,
  setProxyAsRequestMethod
} from '../request.ts'

function getURL(server: Server): string {
  let port = (server.address() as AddressInfo).port
  return `http://localhost:${port}`
}

let target = createServer((req, res) => {
  if (req.url === '/old') {
    res.writeHead(301, { Location: '/new' })
    res.end()
    return
  }
  res.writeHead(200, {
    'Content-Type': 'text/plain',
    'X-Custom': 'value'
  })
  res.end('hello')
})
await new Promise<void>(resolve => target.listen(0, resolve))

let proxy = createServer(
  createProxy({
    allowUnsafeDestinations: true,
    allowsFrom: '^http://test\\.app',
    bodyTimeout: 10000,
    cacheSize: 1024,
    dnsCacheTime: 60000,
    hostDelay: 0,
    ipLimit: 10000,
    ipWindow: 60000,
    maxMediaSize: 100,
    maxRequests: 100,
    maxSize: 10 * 1024 * 1024,
    requestTimeout: 10000
  })
)
await new Promise<void>(resolve => proxy.listen(0, resolve))

let proxyUrl = getURL(proxy)
let targetUrl = getURL(target)

after(() => {
  target.close()
  proxy.close()
})

let origin = { Origin: 'http://test.app' }

describe('proxy', () => {
  test('routes requests through proxy', async () => {
    setProxyAsRequestMethod(proxyUrl + '/')
    let response = await request(targetUrl, { headers: origin })
    equal(response.status, 200)
    equal(await response.text(), 'hello')
    equal(response.url, targetUrl)
    equal(response.redirected, false)
  })

  test('takes final URL from proxy', async () => {
    setProxyAsRequestMethod(proxyUrl + '/')
    let response = await request(`${targetUrl}/old`, { headers: origin })
    equal(await response.text(), 'hello')
    equal(response.url, `${targetUrl}/new`)
    equal(response.redirected, true)
    equal(response.headers.get('X-Slowreader-Permanent'), '1')
  })

  test('sets origin for Node.js scripts', async () => {
    setProxyAsRequestMethod(proxyUrl + '/', 'http://test.app')
    let response = await request(targetUrl)
    equal(response.status, 200)
    equal(await response.text(), 'hello')
  })

  test('skips proxy for direct requests', async () => {
    setProxyAsRequestMethod('http://localhost:1/')
    let response = await request(targetUrl, {}, true)
    equal(response.status, 200)
    equal(await response.text(), 'hello')
  })

  test('sends debug headers when proxyDebug is set', async t => {
    setProxyAsRequestMethod(proxyUrl + '/')
    let captured: Headers
    proxyDebug.set(headers => {
      captured = headers
    })
    t.after(() => {
      proxyDebug.set(false)
    })
    let response = await request(targetUrl, { headers: origin })
    equal(response.status, 200)
    deepEqual(captured!.get('content-type'), 'text/plain')
  })
})

test('creates response from the data of another process', async () => {
  let answer = {
    headers: [['etag', '1']] as [string, string][],
    redirected: true,
    status: 200,
    url: 'https://example.com/new'
  }
  let response = createResponse('hello', answer)
  equal(response.status, 200)
  equal(response.url, 'https://example.com/new')
  equal(response.redirected, true)
  equal(response.headers.get('etag'), '1')
  equal(await response.text(), 'hello')

  let cached = createResponse('', { ...answer, status: 304 })
  equal(cached.status, 304)
  equal(cached.body, null)
})
