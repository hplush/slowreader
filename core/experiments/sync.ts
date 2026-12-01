import type { CrossTabClient } from '@logux/client'
import type { Database } from '@nanostores/sql'
import { effect } from 'nanostores'

import { client } from '../client.ts'
import { getEnvironment } from '../environment.ts'
import { getCrdt, openedDatabase } from '../schema.ts'
import type { Experiment, ExperimentRecords } from './common.ts'

interface Round {
  at: string
  boot?: number
  events: [number, string, number?][]
  hiddenFor?: number
  progress: [number, number, number, number, number][]
  reason: 'activity' | 'boot' | 'connecting' | 'visible'
  received: Record<string, number>
  sent: Record<string, number>
  took: number
  transactions: { count: number; slowest: number; total: number }
}

function collect(records: ExperimentRecords): () => void {
  let round: Round | undefined
  let started = 0
  let last = 0
  let received = 0
  let applied = 0
  let opening = true
  let hiddenAt: number | undefined
  let visible: boolean | undefined
  let quiet: ReturnType<typeof setTimeout> | undefined
  let sampling: ReturnType<typeof setInterval> | undefined

  function sample(): void {
    if (!round) return
    let next: Round['progress'][number] = [
      Math.round(performance.now() - started),
      received,
      applied,
      round.transactions.count,
      Math.round(round.transactions.total)
    ]
    let previous = round.progress.at(-1)
    if (
      round.progress.length < 120 &&
      next.slice(1).join() !== previous?.slice(1).join()
    ) {
      round.progress.push(next)
    }
  }

  function finish(): void {
    if (!round) return
    clearTimeout(quiet)
    clearInterval(sampling)
    sample()
    round.took = Math.round(last - started)
    round.transactions.total = Math.round(round.transactions.total)
    if (round.reason !== 'activity' || round.took >= 2000) {
      records.setRecords([...records.loadRecords(), round].slice(-20))
    }
    round = undefined
  }

  function extend(): void {
    if (!round) return
    last = performance.now()
    clearTimeout(quiet)
    quiet = setTimeout(() => {
      if (opening && performance.now() - started < 120_000) {
        extend()
      } else {
        finish()
      }
    }, 5000)
    if (last - started > 120_000) finish()
  }

  function start(reason: Round['reason'], hiddenFor?: number): void {
    if (!round) {
      started = performance.now()
      received = 0
      applied = 0
      round = {
        at: new Date().toISOString(),
        events: [],
        ...(hiddenFor !== undefined && { hiddenFor }),
        progress: [],
        reason,
        received: {},
        sent: {},
        took: 0,
        transactions: { count: 0, slowest: 0, total: 0 }
      }
      sampling = setInterval(sample, 1000)
    }
    extend()
  }

  function note(name: string, value?: number): void {
    if (!round || round.events.length >= 300) return
    let time = Math.round(performance.now() - started)
    round.events.push(value === undefined ? [time, name] : [time, name, value])
    extend()
  }

  function watchClient(logux: CrossTabClient): () => void {
    let node = logux.node
    let unbinds = [
      node.connection.on('connecting', () => {
        start('connecting')
        note('socket:connecting')
      }),
      node.connection.on('connect', () => {
        note('socket:open')
      }),
      node.connection.on('disconnect', () => {
        note('socket:closed')
      }),
      node.connection.on('message', message => {
        note(
          `got:${message[0]}`,
          message[0] === 'sync' ? (message.length - 2) / 2 : undefined
        )
      }),
      node.on('state', () => {
        note(`state:${node.state}`)
      }),
      node.on('error', error => {
        note(`error:${error.type}`)
      }),
      logux.on('role', () => {
        note(`role:${logux.role}`)
      }),
      logux.log.on('add', (action, meta) => {
        let own = meta.id.includes(logux.clientId)
        if (own && !meta.sync) return
        start('activity')
        let types = own ? round!.sent : round!.received
        types[action.type] = (types[action.type] ?? 0) + 1
        if (!own) {
          if (received === 0) note('received:first')
          received += 1
        }
      })
    ]
    return () => {
      for (let unbind of unbinds) unbind()
    }
  }

  function watchDatabase(db: Database): () => void {
    let crdt = getCrdt()
    let origin = db.transaction.bind(db)
    db.transaction = (callback, opts) => {
      let begin = performance.now()
      let result = origin(callback, opts)
      let end = (): void => {
        if (!round) return
        let took = performance.now() - begin
        round.transactions.count += 1
        round.transactions.total += took
        if (took > round.transactions.slowest) {
          round.transactions.slowest = Math.round(took)
        }
        extend()
      }
      result.then(end, end)
      return result
    }
    let unbindApplied = crdt.on('applied', () => {
      if (applied === 0) note('applied:first')
      applied += 1
      extend()
    })
    let closed = false
    let unbindUnread: (() => void) | undefined
    void crdt.ready.then(ready => {
      opening = false
      if (!ready || closed) return
      note('db:ready')
      let unread = db.store<{ count: number }>`
        SELECT COUNT(*) AS "count" FROM "posts" WHERE "read" = 0
      `
      let shown: number | undefined
      unbindUnread = unread.subscribe(value => {
        if (value.status !== 'ready' || value.value[0]!.count === shown) return
        shown = value.value[0]!.count
        start('activity')
        note('unread', shown)
      })
    })
    return () => {
      closed = true
      db.transaction = origin
      unbindApplied()
      unbindUnread?.()
    }
  }

  start('boot')
  round!.boot = Math.round(started)

  let unbinds = [
    effect(client, logux => (logux ? watchClient(logux) : undefined)),
    effect(openedDatabase, db => (db ? watchDatabase(db) : undefined)),
    getEnvironment().onVisibilityChange(value => {
      if (value && visible === false) {
        finish()
        start(
          'visible',
          hiddenAt === undefined ? undefined : Date.now() - hiddenAt
        )
        note('visible')
      } else if (!value) {
        note('hidden')
        hiddenAt = Date.now()
      }
      visible = value
    }),
    getEnvironment().onNetwork(() => {
      note('network')
    })
  ]

  return () => {
    finish()
    for (let unbind of unbinds) unbind()
  }
}

export const syncTimeline: Experiment = {
  autostart: false,
  collects: true,
  description:
    'Saves on this device, when the sync connected, got changes of other ' +
    'devices, and finished writing them. Only types and counts of changes, ' +
    'no feeds or texts.',
  hidden: false,
  name: 'syncTimeline',
  onStart: collect,
  sending: false,
  title: 'Sync timeline'
}
