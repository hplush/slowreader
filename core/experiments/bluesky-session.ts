import { isSameClient } from '@logux/core'
import { effect } from 'nanostores'

import { client, isOffline } from '../client.ts'
import { getEnvironment } from '../environment.ts'
import { HTTPStatusError } from '../errors.ts'
import { currentTime, nowInSeconds } from '../lib/date.ts'
import { traceBluesky } from '../loader/bluesky.ts'
import { isFromLog } from '../log.ts'
import { refreshLock } from '../refresh-lock.ts'
import { getTables, openedDatabase } from '../schema.ts'
import type { Experiment, ExperimentRecords } from './common.ts'

function mark(token: null | string | undefined): string {
  if (!token) return 'none'
  let hash = 0
  for (let i = 0; i < token.length; i++) {
    hash = (Math.imul(hash, 31) + token.charCodeAt(i)) | 0
  }
  return (hash >>> 0).toString(36)
}

function explain(error: unknown): string {
  if (HTTPStatusError.is(error)) {
    return `${error.status} ${error.response.slice(0, 200)}`
  } else if (error instanceof Error) {
    return `${error.name}: ${error.message}`.slice(0, 200)
  } else {
    return String(error)
  }
}

function collect(records: ExperimentRecords): () => void {
  let visibleSince: number | undefined
  let saved: number | undefined

  function add(kind: string, details: Record<string, unknown> = {}): void {
    let logux = client.get()
    records.setRecords(
      [
        ...records.loadRecords(),
        {
          at: new Date(currentTime()).toISOString(),
          kind,
          ...details,
          lock: refreshLock.get(),
          offline: isOffline(),
          role: logux?.role,
          state: logux?.state,
          tab: logux?.tabId,
          visible:
            visibleSince === undefined
              ? false
              : Math.round((currentTime() - visibleSince) / 1000)
        }
      ].slice(-500)
    )
  }

  let unbinds = [
    getEnvironment().onVisibilityChange(visible => {
      visibleSince = visible ? currentTime() : undefined
    }),
    effect(client, logux => {
      if (!logux) return
      let online = false
      add('client')
      return logux.on('state', () => {
        if (logux.state === 'disconnected' || logux.state === 'connecting') {
          online = false
        } else if (online && saved === undefined) {
          return
        } else if (logux.state === 'synchronized') {
          online = true
          if (saved !== undefined && currentTime() - saved > 3000) {
            saved = undefined
          }
        }
        add('state')
      })
    }),
    effect(openedDatabase, db => {
      if (!db) return
      return getTables().accounts.on('changed', (tx, rows, action, meta) => {
        for (let [, fields] of rows) {
          if (fields.credentials?.dpopKey || fields.expired) {
            add('account', {
              created: new Date(meta.time).toISOString(),
              expired: fields.expired,
              remote:
                isFromLog(meta) &&
                !isSameClient(meta.id, client.get()!.clientId),
              token: mark(fields.credentials?.refreshToken)
            })
          }
        }
      })
    }),
    traceBluesky(event => {
      if (event.type === 'expired') {
        add('expired', {
          late: nowInSeconds() - event.credentials.expiresAt!,
          path: event.path.split('?')[0],
          token: mark(event.credentials.refreshToken)
        })
      } else if (event.type === 'rejected') {
        add('rejected', {
          error: explain(event.error),
          path: event.path.split('?')[0],
          token: mark(event.credentials.refreshToken)
        })
      } else if (event.type === 'reloading') {
        add('reloading', { token: mark(event.credentials.refreshToken) })
      } else if (event.type === 'reloaded') {
        add('reloaded', {
          token: event.credentials
            ? mark(event.credentials.refreshToken)
            : 'same'
        })
      } else if (event.type === 'failed') {
        add('failed', {
          error: explain(event.error),
          token: mark(event.credentials.refreshToken)
        })
      } else if (event.type === 'exchanged') {
        add('exchanged', {
          lifetime: event.credentials.expiresAt
            ? event.credentials.expiresAt - nowInSeconds()
            : undefined,
          next: mark(event.credentials.refreshToken),
          token: mark(event.previous.refreshToken)
        })
      } else {
        saved = currentTime()
        add('saved')
      }
    })
  ]

  return () => {
    for (let unbind of unbinds) unbind()
  }
}

export const blueskySession: Experiment = {
  autostart: false,
  collects: true,
  description:
    'Saves on this device when Bluesky sign in was renewed and what ' +
    'Bluesky answered. No tokens, handles, or posts.',
  hidden: false,
  name: 'blueskySession',
  onStart: collect,
  sending: false,
  title: 'Bluesky sign in expiring'
}
