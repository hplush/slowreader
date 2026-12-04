import type { Database } from '@nanostores/sql'
import { effect } from 'nanostores'

import { syncStatus } from '../client.ts'
import { getEnvironment } from '../environment.ts'
import { openedPopups } from '../opened-popups.ts'
import type { Popup } from '../popups/index.ts'
import { refreshStatus } from '../refresh.ts'
import { openedDatabase } from '../schema.ts'
import type { Experiment, ExperimentRecords } from './common.ts'

interface Event {
  at: number
  kind: string
  /**
   * Negative until the end.
   */
  ms: number
  text: string
}

interface Opening {
  at: string
  end: 'closed' | 'failed' | 'loaded' | 'notFound'
  /**
   * Start in ms from the opening (negative if it started before), duration
   * in ms (negative if it was still running when the record was saved), kind
   * and details. Database calls are saved only if they ran while the popup
   * was loading. Freezes, scripts and network loads also 2 s before
   * and until the end of the record.
   */
  events: [number, number, string, string][]
  popup: string
  refresh: string
  /**
   * Count and total ms of events shorter than 20 ms by kind.
   */
  short: Record<string, [number, number]>
  sync: string
  took: number
  watched: number
}

function shorten(query: string): string {
  return query
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^SELECT .*? FROM /i, 'SELECT … FROM ')
    .slice(0, 160)
}

function getScripts(entry: PerformanceEntry): [string, number][] {
  if (!('scripts' in entry) || !Array.isArray(entry.scripts)) return []
  let scripts: unknown[] = entry.scripts
  return scripts.flatMap(script => {
    if (
      typeof script !== 'object' ||
      !script ||
      !('duration' in script) ||
      typeof script.duration !== 'number'
    ) {
      return []
    }
    let file =
      'sourceURL' in script && typeof script.sourceURL === 'string'
        ? script.sourceURL.split('/').pop()
        : ''
    let position =
      'sourceCharPosition' in script ? String(script.sourceCharPosition) : ''
    let invoker =
      'invoker' in script && typeof script.invoker === 'string'
        ? script.invoker
        : ''
    return [[`${file}:${position} ${invoker}`, script.duration]]
  })
}

function collect(records: ExperimentRecords): () => void {
  let events: Event[] = []
  let current:
    | {
        date: string
        end: Opening['end']
        popup: Popup
        refresh: string
        start: number
        sync: string
        timer: ReturnType<typeof setTimeout> | undefined
        took: number
        unbind: () => void
      }
    | undefined

  function forget(): void {
    let from = performance.now() - 2000
    events = events.filter(i => i.ms < 0 || i.at + i.ms >= from)
  }

  function add(kind: string, text: string, at: number, ms: number): Event {
    let event = { at, kind, ms, text }
    events.push(event)
    if (!current && events.length > 500) forget()
    return event
  }

  function measure<Result>(
    kind: string,
    query: string,
    run: () => Promise<Result>
  ): Promise<Result> {
    let event = add(kind, shorten(query), performance.now(), -1)
    let done = (): void => {
      event.ms = performance.now() - event.at
    }
    let promise = run()
    promise.then(done, done)
    return promise
  }

  function finish(): void {
    if (!current) return
    let opening = current
    current = undefined
    clearTimeout(opening.timer)
    opening.unbind()
    let now = performance.now()
    let took = opening.took < 0 ? now - opening.start : opening.took
    let short: Opening['short'] = {}
    let long: Opening['events'] = []
    for (let event of events) {
      let ms = event.ms < 0 ? now - event.at : event.ms
      let page = /^(freeze|load|script)$/.test(event.kind)
      if (
        event.at + ms < opening.start - (page ? 2000 : 0) ||
        (!page && event.at > opening.start + took)
      ) {
        continue
      }
      if (event.ms >= 0 && ms < 20) {
        let [count, total] = short[event.kind] ?? [0, 0]
        short[event.kind] = [count + 1, total + ms]
      } else {
        long.push([
          Math.round(event.at - opening.start),
          event.ms < 0 ? Math.min(-1, Math.round(-ms)) : Math.round(ms),
          event.kind,
          event.text
        ])
      }
    }
    let saved: Opening = {
      at: opening.date,
      end: opening.end,
      events: long
        .toSorted((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 100)
        .toSorted((a, b) => a[0] - b[0]),
      popup: opening.popup.name,
      refresh: opening.refresh,
      short: Object.fromEntries(
        Object.entries(short).map(([kind, [count, total]]) => {
          return [kind, [count, Math.round(total)]]
        })
      ),
      sync: opening.sync,
      took: Math.round(took),
      watched: Math.round(now - opening.start)
    }
    records.setRecords([...records.loadRecords(), saved].slice(-30))
    forget()
  }

  function start(popup: Popup): void {
    finish()
    let opening: NonNullable<typeof current> = {
      date: new Date().toISOString(),
      end: 'closed',
      popup,
      refresh: refreshStatus.get(),
      start: performance.now(),
      sync: syncStatus.get(),
      timer: undefined,
      took: -1,
      unbind: () => {}
    }
    current = opening
    opening.unbind = popup.loading.subscribe(loading => {
      if (loading || opening.took >= 0) return
      opening.took = performance.now() - opening.start
      if (popup.error) {
        opening.end = 'failed'
      } else if (popup.notFound) {
        opening.end = 'notFound'
      } else {
        opening.end = 'loaded'
      }
      // Images of the popup are loaded after its data
      opening.timer = setTimeout(finish, 10_000)
    })
  }

  function watchDatabase(db: Database): () => void {
    let driver = db.driver
    let exec = driver.exec.bind(driver)
    let select = driver.select.bind(driver)
    let subscribe = driver.subscribe.bind(driver)
    let transaction = driver.transaction.bind(driver)
    driver.exec = (query, params) => {
      return measure('write', query, () => exec(query, params))
    }
    driver.select = (query, params) => {
      return measure('read', query, () => select(query, params))
    }
    driver.subscribe = (query, params, cb, onError) => {
      let event = add('live', shorten(query), performance.now(), -1)
      let done = (): void => {
        if (event.ms < 0) event.ms = performance.now() - event.at
      }
      return subscribe(
        query,
        params,
        rows => {
          done()
          cb(rows)
        },
        error => {
          done()
          onError(error)
        }
      )
    }
    driver.transaction = (callback, opts) => {
      let whole = add('transaction', '0 statements', performance.now(), -1)
      let begin = add('begin', '', whole.at, -1)
      let last: Event | undefined
      let statements = 0
      function inside<Result>(
        query: string,
        run: () => Promise<Result>
      ): Promise<Result> {
        statements += 1
        whole.text = `${statements} statements`
        return measure('statement', query, run)
      }
      let result = transaction(tx => {
        begin.ms = performance.now() - begin.at
        let body = callback({
          exec: (query, params) => inside(query, () => tx.exec(query, params)),
          select: (query, params) => {
            return inside(query, () => tx.select(query, params))
          },
          subscribe: tx.subscribe.bind(tx)
        })
        body.then(
          () => {
            last = add('commit', '', performance.now(), -1)
          },
          () => {
            last = add('rollback', '', performance.now(), -1)
          }
        )
        return body
      }, opts)
      let end = (): void => {
        let now = performance.now()
        whole.ms = now - whole.at
        if (begin.ms < 0) begin.ms = whole.ms
        if (last) last.ms = now - last.at
      }
      result.then(end, end)
      return result
    }
    return () => {
      driver.exec = exec
      driver.select = select
      driver.subscribe = subscribe
      driver.transaction = transaction
    }
  }

  let visible = true
  let ticked = performance.now()
  let ticking = setInterval(() => {
    let now = performance.now()
    if (visible && now - ticked >= 150) {
      add('freeze', '', ticked + 50, now - ticked - 50)
    }
    ticked = now
  }, 50)

  let types = PerformanceObserver.supportedEntryTypes.filter((i: string) => {
    return i === 'long-animation-frame' || i === 'resource'
  })
  let observer = new PerformanceObserver(list => {
    for (let entry of list.getEntries()) {
      if (entry.entryType !== 'resource') {
        for (let [name, ms] of getScripts(entry)) {
          add('script', name, entry.startTime, ms)
        }
      } else if (entry.duration >= 500) {
        add(
          'load',
          'initiatorType' in entry && typeof entry.initiatorType === 'string'
            ? entry.initiatorType
            : '',
          entry.startTime,
          entry.duration
        )
      }
    }
  })
  if (types.length > 0) observer.observe({ entryTypes: types })

  let shown: readonly Popup[] | undefined
  let unbinds = [
    effect(openedDatabase, db => (db ? watchDatabase(db) : undefined)),
    getEnvironment().onVisibilityChange(value => {
      visible = value
      ticked = performance.now()
    }),
    openedPopups.subscribe(list => {
      if (current && !list.includes(current.popup)) finish()
      let before = shown
      shown = list
      let added = before && list.find(i => !before.includes(i))
      if (added) start(added)
    })
  ]

  return () => {
    finish()
    clearInterval(ticking)
    observer.disconnect()
    for (let unbind of unbinds) unbind()
  }
}

export const openTimeline: Experiment = {
  autostart: false,
  collects: true,
  description:
    'Saves on this device, what the app waited for on every opening ' +
    'of a post or another popup: database queries without values, ' +
    'page freezes, slow app code, and slow network loads without addresses. ' +
    'No feeds or texts.',
  hidden: false,
  name: 'openTimeline',
  onStart: collect,
  sending: false,
  title: 'Popup opening timeline'
}
