import type { BaseServer } from '@logux/server'
import { parseCookie } from 'cookie'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { config } from '../lib/config.ts'
import { deviceDays } from '../lib/metrics.ts'

export default (
  server: BaseServer,
  token = config.analyticsToken,
  file = '/var/www/sw.js'
): void => {
  if (!token) return
  let content = readFileSync(file)
  let version = createHash('sha256').update(content).digest('hex').slice(0, 16)

  server.http('GET', '/sw.js', (req, res) => {
    let day = new Date().toISOString().slice(0, 10)
    let etag = `"${version}.${day}"`
    // Proxies can add W/ or suffix to the ETag
    let [, cached, checked] =
      /([\da-f]{16})\.(\d{4}-\d{2}-\d{2})/.exec(
        req.headers['if-none-match'] ?? ''
      ) ?? []
    if (cached === version && checked === day) {
      res.writeHead(304, { ETag: etag })
      res.end()
      return
    }
    if (req.headers['service-worker'] === 'script' && checked !== day) {
      let account = parseCookie(req.headers.cookie ?? '').session
        ? deviceDays.cloud
        : deviceDays.local
      account[checked ? 'returning' : 'new'] += 1
    }
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'ETag': etag
    })
    res.end(content)
  })
}
