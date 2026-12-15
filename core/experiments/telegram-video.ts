import { currentTime } from '../lib/date.ts'
import { isObject } from '../loader/common.ts'
import { sendToTelegram, traceTelegram } from '../loader/telegram.ts'
import type { Experiment, ExperimentRecords } from './common.ts'

const TICK = 250

const PLAYER_EVENTS = [
  'loadstart',
  'loadedmetadata',
  'canplay',
  'play',
  'playing',
  'waiting',
  'stalled',
  'pause',
  'seeking',
  'ended',
  'error'
]

const LOG: [string, RegExp][] = [
  [
    'flood',
    /Delay: .*?\[tl:0x(?<method>\w+).*\[timeout:(?<number>\d+).*FLOOD_/
  ],
  ['hiddenRetry', /Delay: .*?\[tl:0x(?<method>\w+).*\[timeout:(?<number>\d+)/],
  ['gaveUp', /Failed: .*?\[tl:0x(?<method>\w+).*\[timeout:(?<number>\d+)/],
  ['pingTimeout', /with (?<number>\d+) pending requests was closed: .*Ping t/],
  ['readTimeout', /with (?<number>\d+) pending requests was closed: .*Read t/],
  ['noAnswer', /with (?<number>\d+) pending requests was closed: .*No answer/],
  ['closed', /with (?<number>\d+) pending requests was closed/],
  ['connect', /Request new connection/],
  ['connectFailed', /Failed connection/],
  ['connected', /Ready connection/],
  ['referenceExpired', /FILE_REFERENCE_EXPIRED/],
  ['newSession', /Generate new session_id/],
  ['newKey', /Update auth key in session_id/]
]

export interface TracedPlayer {
  addEventListener(
    type: string,
    listener: () => void,
    options: { signal: AbortSignal }
  ): void
  readonly buffered: { end(index: number): number; readonly length: number }
  readonly currentTime: number
  readonly duration: number
  readonly ended: boolean
  readonly paused: boolean
  readonly readyState: number
}

type PartStep = 'asked' | 'failed' | 'loaded' | 'missing'

type Entry = [ms: number, kind: string, ...values: (number | string)[]]

interface Playback {
  at: string
  connection: string
  dropped: number
  duration: number | undefined
  frozen: number
  premium: boolean | undefined
  size: number | undefined
  timeline: Entry[]
}

interface Watch {
  asked: Map<number, number>
  file: number | undefined
  freeze: { entry: Entry; lasted: number } | undefined
  moved: number
  playback: Playback
  player: TracedPlayer
  progress: { entry: Entry; since: number } | undefined
  since: number
}

let tracer:
  | {
      part(token: string, start: number, step: PartStep): void
      player(token: string, player: TracedPlayer, signal: AbortSignal): void
    }
  | undefined

export function traceVideoPart(
  token: string,
  start: number,
  step: PartStep
): void {
  tracer?.part(token, start, step)
}

export function traceVideoPlayer(
  token: string,
  player: TracedPlayer,
  signal: AbortSignal
): void {
  tracer?.player(token, player, signal)
}

function getState(player: TracedPlayer): number[] {
  let ranges = player.buffered
  return [
    Math.round(player.currentTime * 100) / 100,
    ranges.length > 0
      ? Math.round(ranges.end(ranges.length - 1) * 100) / 100
      : 0,
    player.readyState
  ]
}

function collect(records: ExperimentRecords): () => void {
  let finished = records.loadRecords()
  let watches = new Map<string, Watch>()
  let requests = new Map<
    number,
    { kind: string; queued: number; sent: number | undefined }
  >()
  let verbose = new Set<string>()
  let connection = 'Unknown'
  let premium: boolean | undefined
  let changed = false
  let ticks = 0

  function wasPlayed(watch: Watch): boolean {
    return watch.playback.timeline.some(entry => entry[1] === 'part')
  }

  function save(): void {
    changed = false
    let playing = [...watches.values()].filter(wasPlayed).map(i => i.playback)
    records.setRecords([...finished, ...playing].slice(-20))
  }

  function add(
    watch: Watch,
    kind: string,
    ...values: (number | string)[]
  ): Entry | undefined {
    if (watch.playback.timeline.length >= 400) {
      watch.playback.dropped += 1
      return undefined
    }
    let entry: Entry = [currentTime() - watch.since, kind, ...values]
    watch.playback.timeline.push(entry)
    changed = true
    return entry
  }

  function tell(kind: string, ...values: (number | string)[]): void {
    for (let watch of watches.values()) {
      if (
        watch.asked.size > 0 ||
        (!watch.player.paused && !watch.player.ended)
      ) {
        add(watch, kind, ...values)
      }
    }
  }

  function showLog(session: string): void {
    verbose.add(session)
    sendToTelegram(session, {
      '@type': 'setLogVerbosityLevel',
      'new_verbosity_level': 2
    }).catch(() => {})
    for (let tag of ['connections', 'dc']) {
      sendToTelegram(session, {
        '@type': 'setLogTagVerbosityLevel',
        'new_verbosity_level': 2,
        tag
      }).catch(() => {})
    }
  }

  function trackLog(line: string): void {
    for (let [kind, pattern] of LOG) {
      let match = pattern.exec(line)
      if (!match) continue
      let { method, number } = match.groups ?? {}
      tell(
        'log',
        method ? `${kind} ${method}` : kind,
        ...(number ? [Number(number)] : [])
      )
      return
    }
  }

  function trackProgress(file: Record<string, unknown>): void {
    if (!isObject(file.local)) return
    for (let watch of watches.values()) {
      if (watch.file !== file.id) continue
      watch.playback.size = Number(file.size)
      let now = currentTime()
      let values = [
        Number(file.local.download_offset) +
          Number(file.local.downloaded_prefix_size),
        Number(file.local.downloaded_size)
      ]
      if (
        watch.progress &&
        now - watch.progress.since < 200 &&
        watch.playback.timeline.at(-1) === watch.progress.entry
      ) {
        watch.progress.entry.splice(
          0,
          4,
          now - watch.since,
          'progress',
          ...values
        )
      } else {
        let entry = add(watch, 'progress', ...values)
        watch.progress = entry && { entry, since: now }
      }
    }
  }

  let untrace = traceTelegram(event => {
    let now = currentTime()
    if (event.type === 'log') {
      trackLog(event.line)
    } else if (event.type === 'update') {
      let update = event.update
      let type = update['@type']
      if (
        type === 'updateAuthorizationState'
          ? isObject(update.authorization_state) &&
            update.authorization_state['@type'] ===
              'authorizationStateWaitTdlibParameters'
          : !verbose.has(event.session)
      ) {
        showLog(event.session)
      }
      if (type === 'updateFile' && isObject(update.file)) {
        trackProgress(update.file)
      } else if (type === 'updateConnectionState' && isObject(update.state)) {
        let state = String(update.state['@type']).replace('connectionState', '')
        if (state !== connection) {
          connection = state
          tell('connection', state)
        }
      } else if (type === 'updateOption' && update.name === 'is_premium') {
        premium = isObject(update.value) && update.value.value === true
      }
    } else if (event.type === 'queued') {
      let request = event.request
      let kind = request['@type']
      if (kind.startsWith('setLog')) return
      let values: number[] = []
      if (kind === 'downloadFile' && request.priority === 32) {
        for (let watch of watches.values()) {
          if (watch.asked.has(Number(request.offset))) {
            watch.file = Number(request.file_id)
            kind = 'downloadFile video'
            values = [Number(request.offset), Number(request.limit)]
          }
        }
      }
      requests.set(event.id, { kind, queued: now, sent: undefined })
      tell(`> ${kind}`, ...values)
    } else {
      let request = requests.get(event.id)
      if (!request) return
      if (event.type === 'sent') {
        request.sent = now
        return
      }
      requests.delete(event.id)
      tell(
        `${event.type === 'answered' ? '<' : '!'} ${request.kind}`,
        now - request.queued,
        (request.sent ?? now) - request.queued,
        ...(event.type === 'failed' ? [String(event.error).slice(0, 80)] : [])
      )
    }
  })

  let ticking = setInterval(() => {
    for (let watch of watches.values()) {
      let player = watch.player
      if (player.paused || player.ended || player.currentTime !== watch.moved) {
        watch.freeze = undefined
      } else {
        watch.playback.frozen += TICK
        changed = true
        if (watch.freeze) {
          watch.freeze.lasted += TICK
          watch.freeze.entry[5] = watch.freeze.lasted
        } else {
          let entry = add(watch, 'frozen', ...getState(player), TICK)
          watch.freeze = entry && { entry, lasted: TICK }
        }
      }
      watch.moved = player.currentTime
    }
    ticks += 1
    if (changed && ticks % 20 === 0) save()
  }, TICK)

  tracer = {
    part(token, start, step) {
      let watch = watches.get(token)
      if (!watch) return
      if (step === 'asked') {
        watch.asked.set(start, currentTime())
        add(watch, 'part', start)
      } else {
        add(
          watch,
          `part ${step}`,
          start,
          currentTime() - watch.asked.get(start)!
        )
        watch.asked.delete(start)
      }
    },
    player(token, player, signal) {
      let watch: Watch = {
        asked: new Map(),
        file: undefined,
        freeze: undefined,
        moved: player.currentTime,
        playback: {
          at: new Date(currentTime()).toISOString(),
          connection,
          dropped: 0,
          duration: undefined,
          frozen: 0,
          premium,
          size: undefined,
          timeline: []
        },
        player,
        progress: undefined,
        since: currentTime()
      }
      watches.set(token, watch)
      for (let type of PLAYER_EVENTS) {
        player.addEventListener(
          type,
          () => {
            if (type === 'loadedmetadata') {
              watch.playback.duration = player.duration
            }
            add(watch, type, ...getState(player))
          },
          { signal }
        )
      }
      signal.addEventListener(
        'abort',
        () => {
          watches.delete(token)
          if (wasPlayed(watch)) {
            finished.push(watch.playback)
            save()
          }
        },
        { once: true }
      )
    }
  }

  return () => {
    tracer = undefined
    untrace()
    clearInterval(ticking)
  }
}

export const telegramVideo: Experiment = {
  autostart: false,
  collects: true,
  description:
    'Saves on this device how Telegram videos were loaded and played. ' +
    'No chat names, IDs, or texts.',
  hidden: false,
  name: 'telegramVideo',
  onStart: collect,
  sending: false,
  title: 'Telegram video freezes'
}
