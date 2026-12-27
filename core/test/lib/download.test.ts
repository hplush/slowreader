import { deepEqual, equal, rejects, throws } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  createDownloadTask,
  createTextResponse,
  HTTPStatusError,
  ignoreAbortError,
  ParseError,
  setRequestMethod,
  setupEnvironment
} from '../../index.ts'
import {
  checkAndRemoveRequestMock,
  expectRequest,
  expectWarning,
  getTestEnvironment,
  mockRequest,
  setupNodeDom
} from '../utils.ts'

setupNodeDom()

describe('download', () => {
  setupEnvironment(getTestEnvironment())

  beforeEach(() => {
    mockRequest()
  })

  afterEach(() => {
    checkAndRemoveRequestMock()
  })

  test('makes requests', async () => {
    let task = createDownloadTask()
    equal(task.background, false)
    equal(createDownloadTask({ background: true }).background, true)

    expectRequest('https://example.com').andRespond(200, 'Hi')
    let response = await task.request('https://example.com')

    equal(response.status, 200)
    equal(response.redirected, false)
    equal(await response.text(), 'Hi')
  })

  test('aborts requests', async () => {
    let task1 = createDownloadTask()
    let task2 = createDownloadTask()
    let calls = ''

    let reply1 = expectRequest('https://one.com').andWait()
    task1
      .request('https://one.com')
      .then(() => {
        calls += '1:ok '
      })
      .catch(e => {
        calls += `1:${e.name} `
      })

    let reply2 = expectRequest('https://two.com').andWait()
    task1
      .request('https://two.com')
      .then(() => {
        calls += '2:ok '
      })
      .catch(e => {
        calls += `2:${e.name} `
      })

    expectRequest('https://three.com').andWait()
    task1
      .request('https://three.com')
      .then(() => {
        calls += '3:ok '
      })
      .catch(e => {
        calls += `3:${e.name} `
      })

    let reply4 = expectRequest('https://four.com').andWait()
    task2
      .request('https://four.com')
      .then(() => {
        calls += '4:ok '
      })
      .catch(e => {
        calls += `4:${e.name} `
      })

    equal(calls, '')

    await reply1(200)
    equal(calls, '1:ok ')

    task1.destroy()
    await setTimeout(10)
    equal(calls, '1:ok 2:AbortError 3:AbortError ')

    reply2(200)
    await reply4(200)
    equal(calls, '1:ok 2:AbortError 3:AbortError 4:ok ')
  })

  test('can download text by keeping eyes on abort signal', async () => {
    let task = createDownloadTask()

    expectRequest('https://example.com').andRespond(200, 'Hi')
    let response1 = await task.text('https://example.com')

    equal(response1.url, 'https://example.com')
    equal(response1.text, 'Hi')

    expectRequest('https://example.com').andRespond(202, 'Hi')
    equal((await task.text('https://example.com')).text, 'Hi')

    expectRequest('https://example.com').andRespond(202, '', 'text/html')
    await rejects(task.text('https://example.com'), (e: Error) => {
      return HTTPStatusError.is(e, [202])
    })

    let sendText: ((text: string) => void) | undefined
    setRequestMethod(url => {
      return Promise.resolve({
        arrayBuffer() {
          let { promise, resolve } = Promise.withResolvers()
          sendText = resolve
          return promise
        },
        ok: true,
        status: 200,
        url
      } as Response)
    })

    let response2 = task.text('https://example.com')
    await setTimeout(10)
    task.destroy()
    sendText?.('Done')
    await rejects(response2, (e: Error) => e.name === 'AbortError')
  })

  test('remembers redirects', async () => {
    let task = createDownloadTask()
    setRequestMethod(url => {
      let response = new Response('', {
        headers: url.endsWith('/temporary')
          ? {}
          : { 'X-Slowreader-Permanent': '1' }
      })
      Object.defineProperty(response, 'redirected', { value: true })
      Object.defineProperty(response, 'url', { value: `${url}/new` })
      return Promise.resolve(response)
    })
    await task.request('https://a.com/permanent')
    await task.request('https://a.com/temporary')
    deepEqual(
      [...task.redirects],
      [
        [
          'https://a.com/permanent',
          { permanent: true, url: 'https://a.com/permanent/new' }
        ],
        [
          'https://a.com/temporary',
          { permanent: false, url: 'https://a.com/temporary/new' }
        ]
      ]
    )
  })

  test('parses XML content', () => {
    let text = createTextResponse('<html><body>Test</body></html>')
    equal(text.parseXml().firstChild?.lastChild?.nodeName, 'BODY')
    equal(text.parseXml().firstChild?.lastChild?.textContent, 'Test')

    let charset = createTextResponse('<html><body>Test</body></html>', {
      headers: new Headers({ 'content-type': 'text/html;charset=UTF-8' })
    })
    equal(charset.parseXml().firstChild?.lastChild?.textContent, 'Test')

    let simple = createTextResponse('<test></test>', {
      headers: new Headers({ 'content-type': 'application/xml' })
    })
    equal(simple.parseXml().firstChild?.nodeName, 'test')

    let rss = createTextResponse('<rss></rss>', {
      headers: new Headers({ 'content-type': 'application/rss+xml' })
    })
    equal(rss.parseXml().firstChild?.nodeName, 'rss')

    expectWarning(() => {
      let image = createTextResponse('<jpeg></jpeg>', {
        headers: new Headers({ 'content-type': 'image/jpeg' })
      })
      throws(
        () => {
          image.parseXml()
        },
        new ParseError('Unknown content type: image/jpeg', '<jpeg></jpeg>')
      )

      let json = createTextResponse('{}', {
        headers: new Headers({ 'content-type': 'application/json' })
      })
      throws(
        () => {
          json.parseXml()
        },
        new ParseError('Unknown content type: application/json', '{}')
      )

      let broken = createTextResponse('<top><test', {
        headers: new Headers({ 'content-type': 'application/xml' })
      })
      throws(
        () => {
          broken.parseXml()
        },
        new ParseError('1:10: unclosed tag: top', '<top><test')
      )
    }, [])
  })

  test('parses JSON content', () => {
    let json = createTextResponse(
      '{ "version": "1.1", "title": "test_title" }',
      {
        headers: new Headers({ 'content-type': 'application/json' })
      }
    )

    equal(
      (json.parseJson() as { title: string; version: string }).version,
      '1.1'
    )

    throws(
      () => {
        let brokenJson = createTextResponse(
          '{ "items": [], "version": 1.1", "title": "test_title" }',
          {
            headers: new Headers({ 'content-type': 'application/json' })
          }
        )
        brokenJson.parseJson()
      },
      new ParseError(
        `Expected ',' or '}' after property value in JSON at position 29 (line 1 column 30)`,
        '{ "items": [], "version": 1.1", "title": "test_title" }'
      )
    )
  })

  test('has helper to ignore abort errors', async () => {
    let task = createDownloadTask()

    task.destroy()

    let error1 = new Error('Test')
    throws(() => {
      try {
        throw error1
      } catch (e) {
        ignoreAbortError(e)
      }
    }, error1)

    let error2 = 'message'
    throws(
      () => {
        try {
          throw error2
        } catch (e) {
          ignoreAbortError(e)
        }
      },
      e => e === error2
    )

    let error3: any
    expectRequest('https://example.com').andRespond(400)
    task.text('https://example.com').catch(e => {
      error3 = e
    })
    task.destroy()
    await setTimeout(10)

    ignoreAbortError(error3)
  })

  test('handles non-UTF8 XML encoding declarations', async () => {
    let task = createDownloadTask()

    setRequestMethod((url: string) => {
      let xmlDecl = '<?xml version="1.0" encoding="iso-8859-7"?>'
      let xmlBody = '<rss><channel><title>'
      let xmlEnd = '</title></channel></rss>'

      let asciiBytes = new Uint8Array(xmlDecl.length + xmlBody.length)
      for (let i = 0; i < xmlDecl.length; i++) {
        asciiBytes[i] = xmlDecl.charCodeAt(i)
      }
      for (let i = 0; i < xmlBody.length; i++) {
        asciiBytes[xmlDecl.length + i] = xmlBody.charCodeAt(i)
      }

      let greekBytes = new Uint8Array([0xd4, 0xe5, 0xf3, 0xf4])

      let endBytes = new Uint8Array(xmlEnd.length)
      for (let i = 0; i < xmlEnd.length; i++) {
        endBytes[i] = xmlEnd.charCodeAt(i)
      }

      let bytes = new Uint8Array(
        asciiBytes.length + greekBytes.length + endBytes.length
      )
      bytes.set(asciiBytes)
      bytes.set(greekBytes, asciiBytes.length)
      bytes.set(endBytes, asciiBytes.length + greekBytes.length)

      let blob = new Blob([bytes])
      return Promise.resolve({
        arrayBuffer() {
          return blob.arrayBuffer()
        },
        headers: new Headers({
          'content-type': 'application/rss+xml; charset=iso-8859-7'
        }),
        ok: true,
        status: 200,
        url
      } as Response)
    })

    let response = await task.text('https://example.com/feed.xml')
    equal(response.contentType, 'application/rss+xml')
    equal(response.status, 200)
    equal(response.parseXml().querySelector('title')?.textContent, 'Τεστ')
  })

  test('handles encoding mismatch between header and XML', async () => {
    let task = createDownloadTask()

    let xmlContent =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<rss><channel><title>Test</title></channel></rss>'

    setRequestMethod((url: string) => {
      let encoder = new TextEncoder()
      let bytes = encoder.encode(xmlContent)
      let blob = new Blob([bytes])
      return Promise.resolve({
        arrayBuffer() {
          return blob.arrayBuffer()
        },
        headers: new Headers({
          'content-type': 'application/rss+xml; charset=iso-8859-1'
        }),
        ok: true,
        status: 200,
        url
      } as Response)
    })

    let response = await task.text('https://example.com/feed.xml')
    equal(response.contentType, 'application/rss+xml')
    equal(response.parseXml().querySelector('title')?.textContent, 'Test')
  })

  test('handles invalid encoding gracefully', async () => {
    let task = createDownloadTask()

    let xmlContent =
      '<?xml version="1.0" encoding="unknown"?>' +
      '<rss><channel><title>Test</title></channel></rss>'

    setRequestMethod((url: string) => {
      let encoder = new TextEncoder()
      let bytes = encoder.encode(xmlContent)
      let blob = new Blob([bytes])
      return Promise.resolve({
        arrayBuffer() {
          return blob.arrayBuffer()
        },
        headers: new Headers({
          'content-type': 'application/rss+xml; charset=unknown'
        }),
        ok: true,
        status: 200,
        url
      } as Response)
    })

    let response = await task.text('https://example.com/feed.xml')
    equal(response.contentType, 'application/rss+xml')
    equal(response.status, 200)
  })

  test('detects content type', () => {
    equal(
      createTextResponse('custom', {
        headers: new Headers({ 'content-type': 'application/custom' })
      }).contentType,
      'application/custom'
    )
    equal(
      createTextResponse('custom', {
        headers: new Headers({
          'content-type': 'text/plain; charset=utf-8'
        })
      }).contentType,
      'text/plain'
    )
    equal(
      createTextResponse('<html></html>', {
        headers: new Headers({ 'content-type': 'text/html' })
      }).contentType,
      'text/html'
    )
    equal(
      createTextResponse('<html></html>', {
        headers: new Headers({ 'content-type': 'text/plain' })
      }).contentType,
      'text/html'
    )
    equal(createTextResponse('<!DOCTYPE html>body').contentType, 'text/html')
    equal(
      createTextResponse('{"version":"https://jsonfeed.org/version/1"}')
        .contentType,
      'application/json'
    )
    equal(createTextResponse('<rss></rss>').contentType, 'application/rss+xml')
    equal(
      createTextResponse('<feed></feed>').contentType,
      'application/atom+xml'
    )
    equal(
      createTextResponse('<rss><![CDATA[<!DOCTYPE html><html></html>]]></rss>')
        .contentType,
      'application/rss+xml'
    )
  })

  test('repeats request on network error', async () => {
    let task = createDownloadTask()

    expectRequest('https://example.com/1').andFail()
    expectRequest('https://example.com/1').andRespond(200, 'done')
    equal((await task.text('https://example.com/1')).text, 'done')
  })

  test('gives up after few network errors', async () => {
    let task = createDownloadTask()

    expectRequest('https://example.com/1').andFail()
    expectRequest('https://example.com/1').andFail()
    expectRequest('https://example.com/1').andFail()
    let error = await task.text('https://example.com/1').catch(e => e)
    equal(error.name, 'NetworkError')
  })

  test('repeats request on server error', async () => {
    let task = createDownloadTask()

    expectRequest('https://example.com/1').andRespond(502)
    expectRequest('https://example.com/1').andRespond(200, 'done')
    equal((await task.text('https://example.com/1')).text, 'done')

    expectRequest('https://example.com/2').andRespond(404)
    let error = await task.text('https://example.com/2').catch(e => e)
    equal(HTTPStatusError.is(error, [404]), true)
  })

  test('does not repeat request after abort', async () => {
    let task = createDownloadTask()

    expectRequest('https://example.com/1').andFail()
    let promise = task.text('https://example.com/1')
    task.destroy()
    let error = await promise.catch(e => e)
    equal(error.name, 'NetworkError')
  })

  test('has cache by request', async () => {
    let write = createDownloadTask({ cache: 'write' })
    let read = createDownloadTask({ cache: 'read' })
    let none = createDownloadTask()

    expectRequest('https://example.com/1').andRespond(200, '1')
    equal((await read.text('https://example.com/1')).text, '1')

    expectRequest('https://example.com/1').andRespond(200, '1')
    equal((await read.text('https://example.com/1')).text, '1')

    expectRequest('https://example.com/1').andRespond(200, '1')
    equal((await write.text('https://example.com/1')).text, '1')
    equal((await write.text('https://example.com/1')).text, '1')
    equal((await read.text('https://example.com/1')).text, '1')

    expectRequest('https://example.com/1').andRespond(200, '1')
    equal((await none.text('https://example.com/1')).text, '1')

    write.destroy()

    expectRequest('https://example.com/1').andRespond(200, '1')
    equal((await read.text('https://example.com/1')).text, '1')
  })
})
