import { deepEqual, equal, throws } from 'node:assert/strict'
import { join } from 'node:path'
import { describe, test } from 'node:test'

import { config, getConfig } from '../lib/config.ts'

describe('server config', () => {
  let DATABASE_URL = 'postgresql://user:pass@localhost:5432/db'
  let WEB_ORIGIN = 'https://slowreader.app'

  test('throws on missed DATABASE_URL in production', () => {
    throws(() => {
      getConfig({ NODE_ENV: 'production', WEB_ORIGIN })
    }, /Set DATABASE_URL with PostgreSQL credentials/)
    equal(
      getConfig({
        DATABASE_URL,
        NODE_ENV: 'production',
        WEB_ORIGIN
      }).db,
      DATABASE_URL
    )
    equal(getConfig({ NODE_ENV: 'test' }).db, 'memory://')
    equal(getConfig({ DATABASE_URL, NODE_ENV: 'test' }).db, DATABASE_URL)
    equal(
      getConfig({ NODE_ENV: 'development' }).db,
      `file://${join(import.meta.dirname, '../db/pgdata')}`
    )
    equal(getConfig({ DATABASE_URL, NODE_ENV: 'development' }).db, DATABASE_URL)
    equal(getConfig({ DATABASE_URL }).dbCa, undefined)
    equal(getConfig({ DATABASE_CA: 'PEM', DATABASE_URL }).dbCa, 'PEM')
  })

  test('checks environment', () => {
    equal(getConfig({}).env, 'development')
    equal(getConfig({ NODE_ENV: 'test' }).env, 'test')
    throws(() => {
      getConfig({ NODE_ENV: 'staging' })
    }, /NODE_ENV/)
    equal(getConfig({}).staging, false)
    equal(getConfig({ STAGING: '1' }).staging, true)
  })

  test('checks analytics token', () => {
    equal(getConfig({}).analyticsToken, undefined)
    throws(() => {
      getConfig({ ANALYTICS_TOKEN: 'short' })
    }, /ANALYTICS_TOKEN/)
  })

  test('sets proxy origin', () => {
    let dev = new RegExp(getConfig({ NODE_ENV: 'development' }).proxyOrigin!)
    equal(dev.test('http://localhost:2553'), true)
    equal(dev.test('http://127.0.0.1:2553'), true)
    equal(dev.test('http://[::1]:2553'), true)
    equal(dev.test('https://example.com'), false)
    equal(
      getConfig({ DATABASE_URL, NODE_ENV: 'production', WEB_ORIGIN })
        .proxyOrigin,
      undefined
    )
    equal(
      getConfig({
        DATABASE_URL,
        NODE_ENV: 'production',
        PROXY_ORIGIN: '^http:\\/\\/slowreader.app$',
        WEB_ORIGIN
      }).proxyOrigin,
      '^http:\\/\\/slowreader.app$'
    )
  })

  test('passes keys', () => {
    deepEqual(
      getConfig({
        ANALYTICS_TOKEN: 'T'.repeat(32),
        DATABASE_CA: 'PEM',
        DATABASE_URL,
        DEBUG: '1',
        DISABLE_SIGN_UP: '1',
        NODE_ENV: 'production',
        PROXY_MAX_MEDIA_SIZE: '50',
        PROXY_ORIGIN: '^http:\\/\\/slowreader.app$',
        WEB_ORIGIN: 'https://slowreader.app/'
      }),
      {
        analyticsToken: 'T'.repeat(32),
        db: DATABASE_URL,
        dbCa: 'PEM',
        debug: true,
        disableSignUp: true,
        env: 'production',
        proxyMaxMediaSize: 50 * 1024 * 1024,
        proxyOrigin: '^http:\\/\\/slowreader.app$',
        staging: false,
        telegram: undefined,
        webOrigin: 'https://slowreader.app'
      }
    )
  })

  test('checks Telegram app ID', () => {
    let TELEGRAM_API_HASH = 'a1'.repeat(16)
    deepEqual(
      getConfig({ TELEGRAM_API_HASH, TELEGRAM_API_ID: '12' }).telegram,
      {
        apiHash: TELEGRAM_API_HASH,
        apiId: 12
      }
    )
    for (let wrong of [
      { TELEGRAM_API_ID: '12' },
      { TELEGRAM_API_HASH },
      { TELEGRAM_API_HASH, TELEGRAM_API_ID: 'app' },
      { TELEGRAM_API_HASH: 'short', TELEGRAM_API_ID: '12' }
    ]) {
      throws(() => {
        getConfig(wrong)
      }, /TELEGRAM_API_ID and TELEGRAM_API_HASH/)
    }
  })

  test('sets web origin', () => {
    throws(() => {
      getConfig({ DATABASE_URL, NODE_ENV: 'production' })
    }, /Set WEB_ORIGIN/)
    let dev = getConfig({})
    equal(dev.webOrigin, 'http://127.0.0.1:2553')
    let preview = getConfig({
      DATABASE_URL,
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://preview-1.slowreader.hplush.dev'
    })
    equal(preview.webOrigin, 'https://preview-1.slowreader.hplush.dev')
  })

  test('has predefined config', () => {
    equal(config.env, 'test')
    equal(config.debug, false)
    equal(config.disableSignUp, false)
  })
})
