import { persistentJSON } from '@nanostores/persistent'
import { decodeTelegramApp, type TelegramApp } from '@slowreader/api'
import { delay } from 'nanodelay'
import { nanoid } from 'nanoid'
import { atom } from 'nanostores'

import { onClient } from '../client.ts'
import { deviceSessions, forgetDeviceSession } from '../device-sessions.ts'
import {
  getEnvironment,
  type Network,
  onEnvironment,
  type TelegramClient,
  type TelegramObject,
  type TelegramRequest
} from '../environment.ts'
import { NotFoundError, TelegramError, UserFacingError } from '../errors.ts'
import { escapeXml } from '../lib/html.ts'
import { accountsMessages as t } from '../messages/index.ts'
import {
  type LoadedAuthor,
  loadLaterLinkByMedia,
  type MediaSize,
  type ParsedPost,
  type PostAuthor,
  type PostMedia,
  type PostPoll,
  type PostPreview
} from '../post.ts'
import {
  createPostsList,
  type PostsList,
  type PostsListResult
} from '../posts-list.ts'
import { request } from '../request.ts'
import { newFeedPosts } from '../settings.ts'
import {
  type AccountAuth,
  type AccountLoader,
  type DetectedFeed,
  isObject,
  type LastRefresh,
  type Loader,
  type MediaRange,
  readLoaderData,
  type SignInLabel,
  type SignInStep,
  type Urgency
} from './common.ts'

/**
 * App ID from our server. It is saved, since TDLib needs it on every start,
 * also offline.
 */
export const telegramApp = persistentJSON<TelegramApp | undefined>(
  'slowreader:telegram-app',
  undefined
)

let missingChats = persistentJSON<Record<string, number[]>>(
  'slowreader:telegram-missing',
  {}
)

let blockedChats = persistentJSON<Record<string, Record<string, string>>>(
  'slowreader:telegram-blocked',
  {}
)

function rememberBlocked(
  name: string,
  chatId: number,
  reason: string | undefined
): void {
  let { [chatId]: known, ...rest } = blockedChats.get()[name] ?? {}
  if (known === reason) return
  blockedChats.set({
    ...blockedChats.get(),
    [name]: reason ? { ...rest, [chatId]: reason } : rest
  })
}

function rememberMissing(name: string, missing: Set<number>): void {
  // Nothing removes channels of old forwarded posts
  for (let chat of missing) {
    if (missing.size <= 1000) break
    missing.delete(chat)
  }
  missingChats.set({ ...missingChats.get(), [name]: [...missing] })
}

/**
 * Telegram needs own library in the client and app ID from the server.
 */
export const hasTelegram = atom(false)

onEnvironment(({ telegramCreator }) => {
  return telegramApp.subscribe(app => {
    hasTelegram.set(!!app && !!telegramCreator)
  })
})

/**
 * Server without app ID has no Telegram. Offline keeps the saved app ID.
 */
export async function loadTelegramApp(): Promise<void> {
  if (!getEnvironment().telegramCreator) return
  let response
  try {
    response = await request('/telegram-app.json', {}, true)
  } catch {
    return
  }
  let encoded: unknown = response.ok ? await response.json() : undefined
  telegramApp.set(
    typeof encoded === 'string' ? decodeTelegramApp(encoded) : undefined
  )
}

interface Download {
  blob: Promise<Blob>
  bytes: number
  limit: number
  offset: number
  /**
   * Download is cancelled only when all `readers` stopped waiting.
   */
  readers: number
  start(): void
  step: 'loading' | 'moving' | 'paused' | 'waiting'
  urgency: Urgency
}

interface Session {
  /**
   * Requests, which TDLib is processing right now.
   */
  active: number
  /**
   * Channels, which TDLib loaded after its start, with the last post and
   * the read position from its updates.
   */
  channels: Map<number, TelegramObject>
  client: TelegramClient
  /**
   * TDLib answers OK to the read position even without the connection and
   * forgets it on the stop.
   */
  connected: boolean
  /**
   * Chat list is sorted by the last activity and is loaded from the top.
   * It is the date of the oldest loaded chat, or `0` for the whole list.
   */
  depth: number
  /**
   * Page and media cache ask for the same file at once. TDLib’s copy
   * is deleted after the reading, so the second reader would find nothing.
   */
  downloads: Map<number, Download>
  /**
   * App asked TDLib to end the session, so it is not user’s sign out
   * in another Telegram app.
   */
  ending: boolean
  /**
   * Files of played videos by media URL to not look for the file on every
   * part of the video.
   */
  files: Map<string, MediaFile>
  followed: Set<number>
  forgetting: Map<number, Promise<unknown>>
  /**
   * Parallel refreshes of channels share one loading of the next part
   * of the chat list. The page can wait for it too, so it is always sent
   * as a `now` request.
   */
  loadingChats: Promise<void> | undefined
  /**
   * Chats, which are not in the whole chat list. TDLib restart and page reload
   * keep them, so the chat list is not loaded again for the same chat.
   * The sync of follows loads the whole list and finds them, if they are back.
   */
  missing: Set<number>
  /**
   * Active `soon` and `later` requests. They never take the last free place,
   * so a `now` request does not wait for a slow one.
   */
  patient: number
  premium: boolean
  sponsored: Map<string, TelegramObject>
  state: TelegramObject | undefined
  storiesByChannel: Map<number, Record<string, unknown>[]>
  /**
   * Videos by file ID. TDLib downloads only one part of the file
   * at a time, so the next part waits for `tail`. TDLib keeps the parts
   * in memory until all `viewers` closed the video or another video started
   * to play while this `watched` one has no `loading` parts. Browser asks
   * for the start of a not `watched` video again on play.
   */
  streams: Map<
    number,
    {
      downloading: number
      loading: number
      progress: ((file: Record<string, unknown>) => void) | undefined
      tail: Promise<unknown>
      viewers: Set<AbortSignal>
      watched: boolean
    }
  >
  supergroups: Map<number, TelegramObject>
  waiters: Set<(state: TelegramObject) => void>
  waiting: Record<Urgency, (() => void)[]>
}

let sessions = new Map<string, Session>()

/**
 * Bytes of files, which are downloaded at once. TDLib itself allows 16 MB
 * to a Premium account, but Telegram asked to slow down at about 12 MB.
 */
function getWindow(session: Session): number {
  return (session.premium ? 8 : 2) * 1024 * 1024
}

let visible = true

function tellRunning(body: TelegramRequest): void {
  for (let session of sessions.values()) {
    if (session.state?.['@type'] === 'authorizationStateReady') {
      session.client.send(body).catch(() => {})
    }
  }
}

/**
 * Without `online` TDLib keeps connections in the background mode,
 * where Telegram answers with a file part only once in 30 seconds.
 */
function setOnline(value: boolean): TelegramRequest {
  return {
    '@type': 'setOption',
    'name': 'online',
    'value': { '@type': 'optionValueBoolean', value }
  }
}

onEnvironment(env => {
  let previous: Network | undefined
  return [
    env.onVisibilityChange(value => {
      visible = value
      tellRunning(setOnline(visible))
    }),
    env.onNetwork(network => {
      if (
        previous &&
        network.online &&
        (!previous.online || previous.type !== network.type)
      ) {
        // TDLib waits for minutes on connections of the previous network
        tellRunning({
          '@type': 'setNetworkType',
          'type': { '@type': 'networkTypeOther' }
        })
      }
      previous = network
    })
  ]
})

/**
 * TDLib sorts the chat list by `order`, which has the date of the last
 * activity in the high 32 bits. Pinned chats and ads are always on the top.
 */
function trackPositions(
  session: Session,
  chatId: number,
  positions: unknown
): void {
  for (let position of Array.isArray(positions) ? positions : []) {
    if (
      !isObject(position) ||
      !isObject(position.list) ||
      position.list['@type'] !== 'chatListMain' ||
      position.source ||
      !/^\d+$/.test(String(position.order))
    ) {
      continue
    }
    let date = Number(BigInt(String(position.order)) >> 32n)
    if (date === 0) {
      session.followed.delete(chatId)
      continue
    }
    if (session.channels.has(chatId)) session.followed.add(chatId)
    if (!position.is_pinned) session.depth = Math.min(session.depth, date)
  }
}

// Channel can change the username, but not the ID
function toLoaderData(chatId: unknown, lastStory?: string): string {
  return JSON.stringify({ id: String(chatId), lastStory })
}

let newsListeners = new Set<(loaderData: string) => void>()

function trackChat(
  name: string,
  session: Session,
  update: TelegramObject
): void {
  let channel = session.channels.get(Number(update.chat_id))
  if (update['@type'] === 'updateNewChat' && isObject(update.chat)) {
    if (session.missing.delete(Number(update.chat.id))) {
      rememberMissing(name, session.missing)
    }
    // Private chats and groups are not kept even in memory
    if (getChannelId(update.chat) !== undefined) {
      session.channels.set(Number(update.chat.id), {
        ...update.chat,
        '@type': 'chat'
      })
    }
    trackPositions(session, Number(update.chat.id), update.chat.positions)
  } else if (update['@type'] === 'updateChatLastMessage') {
    if (channel) channel.last_message = update.last_message
    trackPositions(session, Number(update.chat_id), update.positions)
  } else if (update['@type'] === 'updateChatPosition') {
    trackPositions(session, Number(update.chat_id), [update.position])
  } else if (update['@type'] === 'updateChatReadInbox' && channel) {
    channel.last_read_inbox_message_id = update.last_read_inbox_message_id
  } else if (update['@type'] === 'updateChatTitle' && channel) {
    channel.title = update.title
  } else if (update['@type'] === 'updateChatPhoto' && channel) {
    channel.photo = update.photo
  } else if (
    update['@type'] === 'updateChatActiveStories' &&
    isObject(update.active_stories)
  ) {
    let { chat_id: chatId, stories } = update.active_stories
    // Telegram also sends stories of user’s friends, we ignore them for privacy
    if (session.channels.has(Number(chatId)) && Array.isArray(stories)) {
      session.storiesByChannel.set(Number(chatId), stories.filter(isObject))
    }
  } else if (
    update['@type'] === 'updateSupergroup' &&
    isObject(update.supergroup) &&
    update.supergroup.is_channel
  ) {
    session.supergroups.set(Number(update.supergroup.id), {
      ...update.supergroup,
      '@type': 'supergroup'
    })
  } else if (
    update['@type'] === 'updateNewMessage' &&
    isObject(update.message) &&
    session.channels.has(Number(update.message.chat_id))
  ) {
    for (let listener of newsListeners) {
      listener(toLoaderData(update.message.chat_id))
    }
  }
}

function getSession(name: string): Session {
  let session = sessions.get(name)
  if (session) return session
  let app = telegramApp.get()
  let creator = getEnvironment().telegramCreator
  if (!app || !creator) throw new Error('No Telegram on this client')
  let created: Session = {
    active: 0,
    channels: new Map(),
    client: creator({ ...app, name }),
    connected: false,
    depth: Infinity,
    downloads: new Map(),
    ending: false,
    files: new Map(),
    followed: new Set(),
    forgetting: new Map(),
    loadingChats: undefined,
    missing: new Set(missingChats.get()[name]),
    patient: 0,
    premium: false,
    sponsored: new Map(),
    state: undefined,
    storiesByChannel: new Map(),
    streams: new Map(),
    supergroups: new Map(),
    waiters: new Set(),
    waiting: { later: [], now: [], soon: [] }
  }
  created.client.onUpdate(update => {
    if (update['@type'] === 'updateOption' && update.name === 'is_premium') {
      created.premium = isObject(update.value) && update.value.value === true
      return
    }
    if (update['@type'] === 'updateConnectionState') {
      created.connected =
        isObject(update.state) &&
        update.state['@type'] === 'connectionStateReady'
      return
    }
    if (update['@type'] === 'updateFile') {
      if (isObject(update.file)) {
        created.streams.get(Number(update.file.id))?.progress?.(update.file)
      }
      return
    }
    if (update['@type'] !== 'updateAuthorizationState') {
      trackChat(name, created, update)
      return
    }
    let state = update.authorization_state
    if (!isObject(state) || typeof state['@type'] !== 'string') return
    created.state = { ...state, '@type': state['@type'] }
    // TDLib forgets chats and files on every restart
    if (state['@type'] !== 'authorizationStateReady') {
      created.channels.clear()
      created.followed.clear()
      created.forgetting.clear()
      created.files.clear()
      created.storiesByChannel.clear()
      created.streams.clear()
      created.supergroups.clear()
      created.connected = false
      created.depth = Infinity
    }
    if (state['@type'] === 'authorizationStateReady' && visible) {
      created.client.send(setOnline(true)).catch(() => {})
    }
    for (let waiter of created.waiters) waiter(created.state)
    created.waiters.clear()
    if (state['@type'] === 'authorizationStateLoggingOut' && !created.ending) {
      forgetDeviceSession(name)
      void destroyTelegram(name)
    }
  })
  sessions.set(name, created)
  return created
}

/**
 * Telegram blocks the account for minutes after too many requests at once,
 * so only 3 requests are sent at the same time.
 *
 * Request waits for all requests with higher `urgency`.
 */
export async function sendToTelegram(
  name: string,
  body: TelegramRequest,
  urgency: Urgency = 'now',
  signal?: AbortSignal
): Promise<TelegramObject> {
  signal?.throwIfAborted()
  let session = getSession(name)
  // Long download of a video must not hold posts loading
  let limited = body['@type'] !== 'downloadFile'
  let patient = urgency !== 'now'
  if (limited) {
    if (session.active >= 3 || (patient && session.patient >= 2)) {
      await new Promise<void>((resolve, reject) => {
        let queue = session.waiting[urgency]
        function leave(): void {
          queue.splice(queue.indexOf(start), 1)
          reject(signal!.reason as Error)
        }
        function start(): void {
          signal?.removeEventListener('abort', leave)
          resolve()
        }
        queue.push(start)
        signal?.addEventListener('abort', leave, { once: true })
      })
    } else {
      session.active += 1
      if (patient) session.patient += 1
    }
  }
  try {
    return await session.client.send(body).catch(async (e: unknown) => {
      let wait =
        TelegramError.is(e) && e.code === 429
          ? Number(/retry after (\d+)/.exec(e.message)?.[1])
          : NaN
      // Longer block is shown to the user as an error
      if (!(wait <= 10)) throw e
      await delay(wait * 1000)
      return session.client.send(body)
    })
  } finally {
    if (limited) {
      session.active -= 1
      if (patient) session.patient -= 1
      let next = session.waiting.now.shift()
      if (!next && session.patient < 2) {
        next = session.waiting.soon.shift() ?? session.waiting.later.shift()
        if (next) session.patient += 1
      }
      if (next) {
        session.active += 1
        next()
      }
    }
  }
}

function getTelegramAuthState(name: string): TelegramObject | undefined {
  return sessions.get(name)?.state
}

/**
 * TDLib tells about the next step of the sign in by an update,
 * which can come before or after the answer to our request.
 */
function waitTelegramAuthState(
  name: string,
  previous: TelegramObject | undefined
): Promise<TelegramObject> {
  let session = getSession(name)
  if (session.state && session.state !== previous) {
    return Promise.resolve(session.state)
  }
  return new Promise(resolve => {
    session.waiters.add(resolve)
  })
}

/**
 * Delete session key and other TDLib’s data of this account from the device.
 */
async function destroyTelegram(name: string): Promise<void> {
  let session = sessions.get(name)
  if (!session) return
  session.ending = true
  sessions.delete(name)
  let { [name]: forgotten, ...rest } = missingChats.get()
  if (forgotten) missingChats.set(rest)
  let { [name]: blocked, ...unblocked } = blockedChats.get()
  if (blocked) blockedChats.set(unblocked)
  await session.client.destroy()
}

/**
 * End the session in Telegram too, so its devices list will not show it.
 * Offline the app can not wait for Telegram forever.
 */
async function signOutFromTelegram(name: string): Promise<void> {
  let session = getSession(name)
  session.ending = true
  let timeout: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    session.client.send({ '@type': 'logOut' }).catch(() => {}),
    new Promise(resolve => {
      timeout = setTimeout(resolve, 10_000)
    })
  ])
  clearTimeout(timeout)
  await destroyTelegram(name)
}

async function closeTelegram(): Promise<void> {
  let closing = [...sessions.values()]
  sessions.clear()
  await Promise.all(closing.map(session => session.client.close()))
}

onClient(() => () => {
  void closeTelegram()
})

interface SignInData {
  /**
   * Name of TDLib database. It is created before the sign in,
   * since TDLib keeps the session key there from the first request.
   */
  name: string
}

function toUserError(error: unknown): unknown {
  if (!TelegramError.is(error)) return error
  if (error.code === 429 || error.message.includes('FLOOD')) {
    return new UserFacingError(t, 'tooManyAttempts')
  } else if (error.message.includes('PHONE_NUMBER_INVALID')) {
    return new UserFacingError(t, 'invalidPhone')
  } else if (error.message.includes('CODE_EXPIRED')) {
    return new UserFacingError(t, 'expiredCode')
  } else if (/CODE_(INVALID|EMPTY)/.test(error.message)) {
    return new UserFacingError(t, 'invalidCode')
  } else if (error.message.includes('PASSWORD_HASH_INVALID')) {
    return new UserFacingError(t, 'invalidPassword')
  } else {
    return error
  }
}

/**
 * Users and channels can have a few usernames. The first one is the main.
 */
function getUsername(owner: TelegramObject): string | undefined {
  let usernames = isObject(owner.usernames)
    ? owner.usernames.active_usernames
    : []
  return Array.isArray(usernames)
    ? (usernames[0] as string | undefined)
    : undefined
}

function getUserName(user: TelegramObject): string {
  return [user.first_name, user.last_name].filter(Boolean).join(' ')
}

/**
 * `id` of the channel is the one from t.me/c/ links.
 */
function getAvatar(
  owner: 'channel' | 'user',
  id: unknown,
  photo: unknown
): { avatar: string } | undefined {
  let file = isObject(photo) ? photo.small : undefined
  if (!isObject(file) || !isObject(file.remote)) return undefined
  return {
    avatar:
      `telegram:${owner === 'user' ? 'user/' : ''}${Number(id)}/avatar/` +
      // New photo gets a new URL, so media cache will not keep the old one
      String(file.remote.unique_id)
  }
}

async function loadAccount(
  name: string
): Promise<Extract<SignInStep<SignInData>, { type: 'done' }>> {
  let user = await sendToTelegram(name, { '@type': 'getMe' })
  let username = getUsername(user)
  let title = getUserName(user)
  return {
    account: {
      ...getAvatar('user', user.id, user.profile_photo),
      handle: username ? `@${username}` : title,
      reading: 'slow',
      server: 'https://t.me',
      title,
      // Next sign in finds the account by URL. User can change the name
      // and username, but not the ID.
      url: `tg://user?id=${String(user.id)}`
    },
    device: name,
    type: 'done'
  }
}

function getCodeLabel(state: TelegramObject): SignInLabel | undefined {
  let info = state.code_info
  if (!isObject(info) || !isObject(info.type)) return undefined
  let type = String(info.type['@type'])
  if (type === 'authenticationCodeTypeTelegramMessage') {
    return 'codeFromApp'
  } else if (type.startsWith('authenticationCodeTypeSms')) {
    return 'codeFromSms'
  } else if (type === 'authenticationCodeTypeCall') {
    return 'codeFromCall'
  } else if (type === 'authenticationCodeTypeFragment') {
    return 'codeFromFragment'
  } else {
    return undefined
  }
}

async function toStep(
  name: string,
  state: TelegramObject
): Promise<SignInStep<SignInData>> {
  if (state['@type'] === 'authorizationStateWaitCode') {
    return {
      data: { name },
      field: 'code',
      label: getCodeLabel(state),
      type: 'ask'
    }
  } else if (state['@type'] === 'authorizationStateWaitEmailCode') {
    return { data: { name }, field: 'emailCode', type: 'ask' }
  } else if (state['@type'] === 'authorizationStateWaitPassword') {
    return { data: { name }, field: 'password', type: 'ask' }
  } else if (
    state['@type'] === 'authorizationStateWaitOtherDeviceConfirmation'
  ) {
    return {
      data: { name },
      link: String(state.link),
      type: 'scan',
      async wait() {
        return toStep(name, await waitTelegramAuthState(name, state))
      }
    }
  } else if (state['@type'] === 'authorizationStateReady') {
    return await loadAccount(name)
  } else {
    // Sign up, forced email setup, or another step, which app does not support
    await destroyTelegram(name)
    throw new UserFacingError(t, 'telegramOfficialApp')
  }
}

async function sendAnswer(
  name: string,
  body: TelegramRequest
): Promise<SignInStep<SignInData>> {
  let previous = getTelegramAuthState(name)
  try {
    await sendToTelegram(name, body)
  } catch (e) {
    throw toUserError(e)
  }
  return toStep(name, await waitTelegramAuthState(name, previous))
}

async function startSession(
  body: TelegramRequest
): Promise<SignInStep<SignInData>> {
  let name = nanoid()
  try {
    return await sendAnswer(name, body)
  } catch (e) {
    await destroyTelegram(name)
    throw e
  }
}

function getDevice(auth: AccountAuth): string {
  if (!auth.device) throw new Error('No Telegram session on this device')
  return auth.device
}

function loadMoreChats(name: string): Promise<void> {
  let session = getSession(name)
  session.loadingChats ??= sendToTelegram(name, {
    '@type': 'loadChats',
    'chat_list': { '@type': 'chatListMain' },
    'limit': 100
  })
    .then(
      () => {},
      (e: unknown) => {
        // TDLib loads the list by parts and answers 404 after the last one
        if (!TelegramError.is(e) || e.code !== 404) throw e
        session.depth = 0
      }
    )
    .finally(() => {
      session.loadingChats = undefined
    })
  return session.loadingChats
}

async function loadChatsSince(name: string, date: number): Promise<void> {
  // Sign out during the loading replaces the session
  while (getSession(name).depth > Math.max(date, 0)) await loadMoreChats(name)
}

function toChannelUrl(
  supergroupId: unknown,
  supergroup: TelegramObject
): string {
  let username = getUsername(supergroup)
  return username
    ? `https://t.me/${username}`
    : `https://t.me/c/${String(supergroupId)}`
}

async function loadChannelUrl(
  name: string,
  supergroupId: unknown,
  urgency: Urgency = 'now'
): Promise<string> {
  return toChannelUrl(
    supergroupId,
    getSession(name).supergroups.get(Number(supergroupId)) ??
      (await sendToTelegram(
        name,
        { '@type': 'getSupergroup', 'supergroup_id': supergroupId },
        urgency
      ))
  )
}

function toFollows(
  name: string,
  channels: TelegramObject[]
): Promise<LoadedAuthor[]> {
  return Promise.all(
    channels.map(async channel => {
      let id = getChannelId(channel)
      return {
        ...getAvatar('channel', id, channel.photo),
        loaderData: toLoaderData(channel.id),
        title: String(channel.title),
        url: await loadChannelUrl(name, id)
      }
    })
  )
}

/**
 * Chat list has private chats and groups too. They are dropped here,
 * since only channels are kept in memory.
 */
async function loadChannels(name: string): Promise<LoadedAuthor[]> {
  await loadChatsSince(name, 0)
  let loaded = await sendToTelegram(name, {
    '@type': 'getChats',
    'chat_list': { '@type': 'chatListMain' },
    'limit': 100_000
  })
  let channels = (Array.isArray(loaded.chat_ids) ? loaded.chat_ids : [])
    .map(id => getSession(name).channels.get(Number(id)))
    .filter(chat => !!chat)
  return toFollows(name, channels)
}

/**
 * TDLib knows only chats from the loaded part of the chat list, and forgets
 * them on every restart. Chats with recent activity are in the first parts.
 */
async function loadChat(
  name: string,
  chatId: number,
  urgency: Urgency = 'now',
  signal?: AbortSignal
): Promise<TelegramObject> {
  for (;;) {
    try {
      return await sendToTelegram(
        name,
        { '@type': 'getChat', 'chat_id': chatId },
        urgency,
        signal
      )
    } catch (e) {
      let session = getSession(name)
      if (!TelegramError.is(e)) throw e
      let blocked = blockedChats.get()[name]?.[chatId]
      if (blocked) throw new TelegramError(451, blocked)
      if (session.missing.has(chatId)) throw e
      if (session.depth === 0) {
        session.missing.add(chatId)
        rememberMissing(name, session.missing)
        throw e
      }
      await loadMoreChats(name)
    }
  }
}

/**
 * Feed’s preview and a feed without account have no account to ask,
 * so every Telegram session of this device is tried.
 */
async function askAnySession<Answer>(
  ask: (name: string) => Promise<Answer>
): Promise<Answer> {
  let error: unknown = new TelegramError(
    401,
    'No Telegram session on this device'
  )
  for (let { device, service } of Object.values(deviceSessions.get())) {
    if (service !== 'telegram' || !device) continue
    try {
      return await ask(device)
    } catch (e) {
      if (!TelegramError.is(e)) throw e
      error = e
    }
  }
  throw error
}

const ACTION_PARAMS = [
  'attach',
  'boost',
  'direct',
  'game',
  'livestream',
  'start',
  'startapp',
  'startattach',
  'startchannel',
  'startgroup',
  'text',
  'videochat',
  'voicechat'
]

/**
 * `channel` is TDLib chat ID of a private channel, username of a public one,
 * or invite code with `+`, which a username can not have.
 */
function parseLink(
  url: null | URL
): { channel: number | string; post: string | undefined } | undefined {
  if (!url || !/^(t|telegram)\.me$/.test(url.hostname)) return undefined
  let invite = /^\/(?:\+|joinchat\/)([\w-]+)\/?$/.exec(url.pathname)
  if (invite) return { channel: `+${invite[1]!}`, post: undefined }
  let match = /^\/(?:c\/(\d+)|(?:s\/)?([a-z]\w{3,31}))(?:\/(\d+))?\/?$/i.exec(
    url.pathname
  )
  if (!match) return undefined
  return {
    channel: match[1] ? -1e12 - Number(match[1]) : match[2]!,
    post: match[3]
  }
}

function checkInvite(
  name: string,
  code: string,
  urgency: Urgency = 'now'
): Promise<TelegramObject> {
  return sendToTelegram(
    name,
    { '@type': 'checkChatInviteLink', 'invite_link': `https://t.me/${code}` },
    urgency
  )
}

async function loadChatByKey(
  name: string,
  key: number | string,
  urgency: Urgency = 'now'
): Promise<TelegramObject> {
  if (typeof key === 'number') return loadChat(name, key, urgency)
  if (!key.startsWith('+')) {
    return sendToTelegram(
      name,
      { '@type': 'searchPublicChat', 'username': key },
      urgency
    )
  }
  let invite = await checkInvite(name, key, urgency)
  // Telegram shows only the title of a private channel before joining it
  if (!invite.chat_id) throw new TelegramError(403, 'Join the channel first')
  return loadChat(name, Number(invite.chat_id), urgency)
}

function getChannelKey(
  url: string,
  loaderData?: null | string
): number | string | undefined {
  let id = readLoaderData(loaderData, 'id')
  return id ? Number(id) : parseLink(URL.parse(url))?.channel
}

/**
 * Without a session here the app can not open Telegram links by itself,
 * so they should go to Telegram’s site.
 */
function hasSession(): boolean {
  return Object.values(deviceSessions.get()).some(i => i.service === 'telegram')
}

async function findChat(
  auth: AccountAuth | undefined,
  url: string,
  loaderData?: null | string,
  urgency: Urgency = 'now'
): Promise<{ chat: TelegramObject; name: string }> {
  let key = getChannelKey(url, loaderData)
  async function ask(
    name: string
  ): Promise<{ chat: TelegramObject; name: string }> {
    if (key === undefined) throw new TelegramError(404, 'Not a channel URL')
    return { chat: await loadChatByKey(name, key, urgency), name }
  }
  return auth ? ask(getDevice(auth)) : askAnySession(ask)
}

function getChannelId(chat: Record<string, unknown>): unknown {
  let type = chat.type
  return isObject(type) &&
    type['@type'] === 'chatTypeSupergroup' &&
    type.is_channel
    ? type.supergroup_id
    : undefined
}

// TDLib message ID is the post number from t.me links multiplied by it
const MESSAGE_ID_STEP = 1_048_576

function getAlbumId(message: TelegramObject): string | undefined {
  let id = message.media_album_id
  return typeof id === 'string' && id !== '0' ? id : undefined
}

/**
 * Photos of one post come as separate messages with the same album ID.
 */
function groupAlbums(messages: TelegramObject[]): TelegramObject[][] {
  let groups: TelegramObject[][] = []
  for (let message of messages) {
    let last = groups.at(-1)
    let albumId = getAlbumId(message)
    if (last && albumId && getAlbumId(last[0]!) === albumId) {
      last.push(message)
    } else {
      groups.push([message])
    }
  }
  return groups
}

interface TextEntity {
  children: TextEntity[]
  end: number
  start: number
  type: Record<string, unknown>
}

function nestEntities(entities: unknown): TextEntity[] {
  let roots: TextEntity[] = []
  let parents: TextEntity[] = []
  let sorted = (Array.isArray(entities) ? entities : [])
    .filter(isObject)
    .map(entity => ({
      children: [],
      end: Number(entity.offset) + Number(entity.length),
      start: Number(entity.offset),
      type: isObject(entity.type) ? entity.type : {}
    }))
    .toSorted((a, b) => a.start - b.start || b.end - a.end)
  for (let entity of sorted) {
    while (parents.length > 0 && entity.start >= parents.at(-1)!.end) {
      parents.pop()
    }
    let parent = parents.at(-1)
    if (parent && entity.end > parent.end) continue
    ;(parent ? parent.children : roots).push(entity)
    parents.push(entity)
  }
  return roots
}

function escapeText(text: string): string {
  return escapeXml(text).replaceAll('\n', '<br>')
}

function formatInside(
  text: string,
  start: number,
  end: number,
  entities: TextEntity[]
): string {
  let html = ''
  let position = start
  for (let entity of entities) {
    html += escapeText(text.slice(position, entity.start))
    html += formatEntity(text, entity)
    position = entity.end
  }
  return html + escapeText(text.slice(position, end))
}

/**
 * Telegram has several forms of the same link. The app opens in own popups
 * only `https://t.me/` one.
 */
function normalizeLink(href: string): string {
  let url = URL.parse(href)
  if (!url) return href
  let domain = url.searchParams.get('domain')
  if (url.protocol === 'tg:' && url.hostname === 'resolve' && domain) {
    let post = url.searchParams.get('post')
    return `https://t.me/${domain}${post ? `/${post}` : ''}`
  }
  let invite = url.searchParams.get('invite')
  if (url.protocol === 'tg:' && url.hostname === 'join' && invite) {
    return `https://t.me/+${invite}`
  }
  let name = /^([a-z]\w{3,31})\.t\.me$/i.exec(url.hostname)
  if (name) {
    return `https://t.me/${name[1]!}${url.pathname.replace(/^\/$/, '')}`
  }
  if (/^(t|telegram)\.me$/.test(url.hostname)) {
    return `https://t.me${url.pathname}${url.search}${url.hash}`
  }
  return href
}

function formatEntity(text: string, entity: TextEntity): string {
  let raw = text.slice(entity.start, entity.end)
  let inside = formatInside(text, entity.start, entity.end, entity.children)
  let type = String(entity.type['@type']).replace('textEntityType', '')
  let tag = {
    BlockQuote: 'blockquote',
    Bold: 'b',
    Code: 'code',
    ExpandableBlockQuote: 'blockquote',
    Italic: 'i',
    Marked: 'mark',
    Pre: 'pre',
    PreCode: 'pre',
    Strikethrough: 's',
    Subscript: 'sub',
    Superscript: 'sup',
    Underline: 'u'
  }[type]
  let href = {
    EmailAddress: `mailto:${raw}`,
    Mention: `https://t.me/${raw.slice(1)}`,
    TextUrl: normalizeLink(String(entity.type.url)),
    Url: normalizeLink(/^[a-z][\w+.-]*:/i.test(raw) ? raw : `https://${raw}`)
  }[type]
  if (tag === 'pre') {
    return `<pre>${escapeXml(raw)}</pre>`
  } else if (tag) {
    return `<${tag}>${inside}</${tag}>`
  } else if (href) {
    return `<a href="${escapeXml(href)}">${inside}</a>`
  } else if (type === 'Spoiler') {
    return `<span class="spoiler">${inside}</span>`
  } else if (type === 'Hashtag') {
    return `<span class="hashtag">${inside}</span>`
  } else {
    // Custom emoji and other entities without HTML tag
    return inside
  }
}

/**
 * TDLib text with entities to HTML. Offsets are in UTF-16 code units,
 * like JS string indexes. Empty line starts a new paragraph.
 */
function formatText(formatted: unknown): string {
  if (!isObject(formatted) || typeof formatted.text !== 'string') return ''
  let text = formatted.text
  let blocks: { html: string; paragraph: boolean }[] = []

  function addInline(html: string): void {
    let last = blocks.at(-1)
    if (last?.paragraph) {
      last.html += html
    } else {
      blocks.push({ html, paragraph: true })
    }
  }

  function addText(from: number, to: number): void {
    text
      .slice(from, to)
      .split(/\n{2,}/)
      .forEach((part, index) => {
        if (index > 0) blocks.push({ html: '', paragraph: true })
        addInline(escapeText(part))
      })
  }

  let position = 0
  for (let entity of nestEntities(formatted.entities)) {
    addText(position, entity.start)
    let html = formatEntity(text, entity)
    if (/^<(pre|blockquote)>/.test(html)) {
      blocks.push({ html, paragraph: false })
    } else {
      addInline(html)
    }
    position = entity.end
  }
  addText(position, text.length)
  return blocks
    .map(block => {
      if (!block.paragraph) return block.html
      let html = block.html.replaceAll(/^(<br>)+|(<br>)+$/g, '')
      return html ? `<p>${html}</p>` : ''
    })
    .join('')
}

interface FormattedText {
  entities: object[]
  text: string
}

/**
 * Post with rich formatting has own text format: a tree instead of a string
 * with entities. It is flattened to format both by the same code.
 */
function flattenRichText(
  rich: unknown,
  formatted: FormattedText = { entities: [], text: '' }
): FormattedText {
  if (!isObject(rich)) return formatted
  if (Array.isArray(rich.texts)) {
    for (let text of rich.texts) flattenRichText(text, formatted)
    return formatted
  }
  let offset = formatted.text.length
  let inside = rich.text ?? (isObject(rich.button) ? rich.button.text : '')
  if (isObject(inside)) {
    flattenRichText(inside, formatted)
  } else {
    let text = inside || (rich.alternative_text ?? rich.expression)
    if (typeof text === 'string') formatted.text += text
  }
  // Authors put the blank line between paragraphs inside the bold text
  let trimmed = formatted.text.slice(offset).replace(/^\n+/, '')
  let length = trimmed.replace(/\n+$/, '').length
  let type = String(rich['@type']).replace('richText', '')
  // Entity around the plain text would hide its blank lines from paragraphs
  if (length === 0 || type === 'Plain') return formatted
  let url = rich.url
  if (typeof rich.email_address === 'string') {
    url = `mailto:${rich.email_address}`
  } else if (typeof rich.username === 'string') {
    url = `https://t.me/${rich.username}`
  }
  // Outer entity must be before the inner one with the same text
  formatted.entities.unshift({
    length,
    offset: formatted.text.length - trimmed.length,
    type: url
      ? { '@type': 'textEntityTypeTextUrl', url }
      : {
          '@type':
            'textEntityType' +
            (/^(Fixed|MathematicalExpression)$/.test(type) ? 'Code' : type)
        }
  })
  return formatted
}

function formatRichLine(rich: unknown): string {
  let { entities, text } = flattenRichText(rich)
  return formatInside(text, 0, text.length, nestEntities(entities)).replaceAll(
    /^(<br>)+|(<br>)+$/g,
    ''
  )
}

interface RichPost {
  /**
   * Photo and video blocks by their number at the end of media URL.
   */
  files: Record<string, unknown>[]
  html: string
  /**
   * Channel can forbid saving, and only media under the text blocks it.
   */
  inline: boolean
  media: [PostMedia, MediaSize][]
  unsupported: boolean
  url: string
}

function formatBlocks(post: RichPost, blocks: unknown): string {
  return (Array.isArray(blocks) ? blocks : [])
    .map(block => formatBlock(post, block))
    .join('')
}

function formatBlock(post: RichPost, block: unknown): string {
  if (!isObject(block)) return ''
  let type = String(block['@type']).replace('pageBlock', '')
  // Table has only text in the caption, media has also a credit there
  let caption = formatRichLine(
    isObject(block.caption) && block.caption['@type'] === 'pageBlockCaption'
      ? block.caption.text
      : block.caption
  )
  if (type === 'Paragraph' || type === 'Footer') {
    return formatText(flattenRichText(block.text ?? block.footer))
  } else if (type === 'SectionHeading') {
    let tag = `h${String(Math.min(Math.max(Number(block.size) || 2, 1), 6))}`
    return `<${tag}>${formatRichLine(block.text)}</${tag}>`
  } else if (type === 'Preformatted' || type === 'MathematicalExpression') {
    return (
      '<pre>' +
      escapeXml(
        typeof block.expression === 'string'
          ? block.expression
          : flattenRichText(block.text).text
      ) +
      '</pre>'
    )
  } else if (type === 'Divider') {
    return '<hr>'
  } else if (type === 'Anchor' || type === 'Thinking') {
    return ''
  } else if (type === 'List') {
    let items = (Array.isArray(block.items) ? block.items : []).filter(isObject)
    let tag = items[0]?.type ? 'ol' : 'ul'
    return (
      `<${tag}>` +
      items
        .map(item => {
          let checkbox = item.is_checked ? '☑ ' : '☐ '
          return (
            '<li>' +
            (item.has_checkbox ? checkbox : '') +
            formatBlocks(post, item.blocks) +
            '</li>'
          )
        })
        .join('') +
      `</${tag}>`
    )
  } else if (type.endsWith('Quote')) {
    return (
      '<blockquote>' +
      (block.blocks
        ? formatBlocks(post, block.blocks)
        : formatText(flattenRichText(block.text))) +
      (block.credit
        ? `<p><cite>${formatRichLine(block.credit)}</cite></p>`
        : '') +
      '</blockquote>'
    )
  } else if (type === 'Collage' || type === 'Slideshow') {
    return formatBlocks(post, block.blocks) + (caption && `<p>${caption}</p>`)
  } else if (type === 'Details') {
    return (
      `<details${block.is_open ? ' open' : ''}>` +
      `<summary>${formatRichLine(block.header)}</summary>` +
      formatBlocks(post, block.blocks) +
      '</details>'
    )
  } else if (type === 'Table') {
    return (
      '<table>' +
      (caption && `<caption>${caption}</caption>`) +
      (Array.isArray(block.cells) ? block.cells : [])
        .map((row: unknown) => {
          return (
            '<tr>' +
            (Array.isArray(row) ? row : [])
              .filter(isObject)
              .map(cell => {
                let tag = cell.is_header ? 'th' : 'td'
                return (
                  `<${tag}` +
                  ['colspan', 'rowspan']
                    .filter(span => Number(cell[span]) > 1)
                    .map(span => ` ${span}="${String(Number(cell[span]))}"`)
                    .join('') +
                  `>${formatRichLine(cell.text)}</${tag}>`
                )
              })
              .join('') +
            '</tr>'
          )
        })
        .join('') +
      '</table>'
    )
  } else if (/^(Photo|Video|Animation|Audio|VoiceNote|Document)$/.test(type)) {
    let url = `${post.url}/${String(post.files.length)}`
    let media = toMedia(url, block)
    if (media) {
      post.files.push(block)
      post.media.push(media)
      // Video is a whole file, so it waits for the click under the text.
      // Spoiler needs the cover, which only media under the text has.
      if (media[0].type !== 'image' || media[0].sensitive || !post.inline) {
        return caption && `<p>${caption}</p>`
      }
      media[0].fromText = true
      let image =
        `<img src="${url}" alt="" width="${String(media[1].width)}" ` +
        `height="${String(media[1].height)}">`
      return caption
        ? `<figure>${image}<figcaption>${caption}</figcaption></figure>`
        : image
    }
  }
  post.unsupported = true
  return ''
}

function getMediaUrl(chatId: number, message: Record<string, unknown>): string {
  return (
    // Channel ID as in t.me/c/ links
    `telegram:${String(-chatId - 1e12)}/` +
    String(Number(message.id) / MESSAGE_ID_STEP)
  )
}

/**
 * Post with rich formatting, where photos stay between paragraphs.
 */
function parseRichMessage(
  chatId: number,
  message: Record<string, unknown>
): RichPost | undefined {
  let content = message.content
  if (
    !isObject(content) ||
    content['@type'] !== 'messageRichMessage' ||
    !isObject(content.message)
  ) {
    return undefined
  }
  let post: RichPost = {
    files: [],
    html: '',
    inline: message.can_be_saved !== false,
    media: [],
    unsupported: false,
    url: getMediaUrl(chatId, message)
  }
  post.html = formatBlocks(post, content.message.blocks)
  return post
}

/**
 * Telegram cuts long post with rich formatting in the chat history.
 */
async function completeCutText(
  name: string,
  message: TelegramObject,
  urgency: Urgency = 'now',
  signal?: AbortSignal
): Promise<boolean> {
  let content = message.content
  if (
    !isObject(content) ||
    !isObject(content.message) ||
    content.message.is_full !== false
  ) {
    return false
  }
  content.message = await sendToTelegram(
    name,
    {
      '@type': 'getFullRichMessage',
      'chat_id': message.chat_id,
      'message_id': message.id
    },
    urgency,
    signal
  )
  return true
}

function getText(chatId: number, message: Record<string, unknown>): string {
  let content = message.content
  if (!isObject(content)) return ''
  if (isObject(content.text)) return formatText(content.text)
  if (content['@type'] === 'messageAnimatedEmoji') {
    return formatText({ text: content.emoji })
  }
  return (
    parseRichMessage(chatId, message)?.html ??
    formatText(isObject(content.poll) ? content.poll.question : content.caption)
  )
}

function getPoll(content: Record<string, unknown>): PostPoll | undefined {
  if (!isObject(content.poll) || !Array.isArray(content.poll.options)) {
    return undefined
  }
  return {
    options: content.poll.options.filter(isObject).map(option => ({
      title: isObject(option.text) ? String(option.text.text) : ''
    }))
  }
}

function getPreview(content: Record<string, unknown>): PostPreview | undefined {
  let link = content.link_preview
  if (!isObject(link) || typeof link.url !== 'string') return undefined
  let preview: PostPreview = { url: link.url }
  if (typeof link.title === 'string' && link.title) preview.title = link.title
  if (
    isObject(link.description) &&
    typeof link.description.text === 'string' &&
    link.description.text
  ) {
    preview.description = link.description.text
  }
  // Without image the card with only URL repeats the link from the text
  return preview.title || preview.description ? preview : undefined
}

/**
 * TDLib knows chats and users from the posts, which it already loaded.
 * Forward from a private channel has no source to ask.
 */
async function loadForwardAuthor(
  name: string,
  origin: unknown,
  urgency: Urgency
): Promise<PostAuthor | undefined> {
  if (!isObject(origin)) return undefined
  let hidden = origin.sender_name ?? origin.poster_name
  if (typeof hidden === 'string') return { title: hidden }
  let userId =
    Number(origin.chat_id) > 0 ? origin.chat_id : origin.sender_user_id
  try {
    if (userId) {
      let user = await sendToTelegram(
        name,
        { '@type': 'getUser', 'user_id': userId },
        urgency
      )
      let username = getUsername(user)
      return {
        ...getAvatar('user', userId, user.profile_photo),
        title: getUserName(user),
        url: username ? `https://t.me/${username}` : undefined
      }
    }
    let chat = await sendToTelegram(
      name,
      {
        '@type': 'getChat',
        'chat_id': origin.chat_id ?? origin.sender_chat_id
      },
      urgency
    )
    let id = isObject(chat.type) ? chat.type.supergroup_id : undefined
    if (!id) return { title: String(chat.title) }
    let supergroup = await sendToTelegram(
      name,
      { '@type': 'getSupergroup', 'supergroup_id': id },
      urgency
    )
    let restriction = supergroup.restriction_info
    let blocked =
      (isObject(restriction) &&
        typeof restriction.restriction_reason === 'string' &&
        restriction.restriction_reason) ||
      undefined
    rememberBlocked(name, Number(chat.id), blocked)
    return {
      ...(!blocked && getAvatar('channel', id, chat.photo)),
      title: String(chat.title),
      url: toChannelUrl(id, supergroup)
    }
  } catch (e) {
    if (!TelegramError.is(e)) throw e
    return undefined
  }
}

/**
 * Add authors of forwards and replied posts to posts by their first messages.
 *
 * Channels answer to own older posts to continue the story. Replied post
 * is often on the same page, and one request loads all the rest.
 */
async function loadSources(
  name: string,
  channel: PostAuthor,
  chatId: number,
  posts: Map<ParsedPost, TelegramObject>,
  page: TelegramObject[],
  urgency: Urgency = 'now'
): Promise<void> {
  let replies = new Map<ParsedPost, number>()
  await Promise.all(
    [...posts].map(async ([post, message]) => {
      let reply = message.reply_to
      if (isObject(reply) && reply['@type'] === 'messageReplyToMessage') {
        replies.set(
          post,
          reply.chat_id === chatId ? Number(reply.message_id) : 0
        )
      }
      if (isObject(message.forward_info)) {
        let author = await loadForwardAuthor(
          name,
          message.forward_info.origin,
          urgency
        )
        if (author) {
          post.author = author
          post.repostedBy = channel
        }
      }
    })
  )
  let known = new Map<number, Record<string, unknown>>(
    page.map(message => [Number(message.id), message])
  )
  let unknown = [...new Set(replies.values())].filter(id => {
    return id !== 0 && !known.has(id)
  })
  if (unknown.length > 0) {
    try {
      let answer = await sendToTelegram(
        name,
        { '@type': 'getMessages', 'chat_id': chatId, 'message_ids': unknown },
        urgency
      )
      for (let message of Array.isArray(answer.messages)
        ? answer.messages
        : []) {
        if (isObject(message)) known.set(Number(message.id), message)
      }
    } catch (e) {
      if (!TelegramError.is(e)) throw e
    }
  }
  for (let [post, id] of replies) {
    let message = known.get(id)
    post.replied = message
      ? {
          full: getText(chatId, message) || undefined,
          missing: false,
          publishedAt: Number(message.date),
          url: `${channel.url!}/${String(id / MESSAGE_ID_STEP)}`
        }
      : { missing: true }
  }
}

/**
 * Telegram sends a photo in a few sizes. They are sorted from the biggest one.
 */
function getPhotoSizes(photo: unknown): Record<string, unknown>[] {
  if (!isObject(photo) || !Array.isArray(photo.sizes)) return []
  return photo.sizes
    .filter(isObject)
    .toSorted((a, b) => Number(b.width) - Number(a.width))
}

function getLargestSize(photo: unknown): Record<string, unknown> | undefined {
  return getPhotoSizes(photo)[0]
}

interface MediaFile {
  id: number
  size: MediaSize
  type: string
}

function toMediaFile(
  file: unknown,
  type: unknown,
  size: Record<string, unknown>
): MediaFile | undefined {
  if (!isObject(file) || typeof type !== 'string') return undefined
  return {
    id: Number(file.id),
    size: {
      bytes: Number(file.size),
      height: Number(size.height ?? size.length),
      width: Number(size.width ?? size.length)
    },
    type
  }
}

function getThumbnail(source: unknown): MediaFile | undefined {
  let thumbnail = isObject(source) ? source.thumbnail : undefined
  if (!isObject(thumbnail) || !isObject(thumbnail.format)) return undefined
  let format = /^thumbnailFormat(Jpeg|Png|Webp|Gif)$/.exec(
    String(thumbnail.format['@type'])
  )
  return (
    (format &&
      toMediaFile(
        thumbnail.file,
        `image/${format[1]!.toLowerCase()}`,
        thumbnail
      )) ??
    undefined
  )
}

/**
 * File of the post’s content or of a block of the post with rich formatting
 * by the end of media URL: the media itself, video’s `poster`,
 * or image of link `preview`.
 */
function getMediaFile(content: unknown, part?: string): MediaFile | undefined {
  if (!isObject(content)) return undefined
  if (part === 'preview') {
    let link = content.link_preview
    let photo = getLargestSize(
      isObject(link) && isObject(link.type) ? link.type.photo : undefined
    )
    return photo && toMediaFile(photo.photo, 'image/jpeg', photo)
  }
  let video = content.video ?? content.animation ?? content.video_note
  if (part === 'poster') return getThumbnail(video)
  let photo = part
    ? getPhotoSizes(content.photo).find(size => size.type === part)
    : getLargestSize(content.photo)
  if (photo) return toMediaFile(photo.photo, 'image/jpeg', photo)
  let sticker = content.sticker
  if (isObject(sticker)) {
    // Animated stickers are shown only as a static picture
    return isObject(sticker.format) &&
      sticker.format['@type'] === 'stickerFormatWebp'
      ? toMediaFile(sticker.sticker, 'image/webp', sticker)
      : getThumbnail(sticker)
  }
  if (!isObject(video)) return undefined
  return toMediaFile(
    video.video ?? video.animation,
    video.mime_type ?? 'video/mp4',
    video
  )
}

/**
 * Music, voice message, or document, which readers show only by name.
 */
function toAttachedFile(
  url: string,
  content: Record<string, unknown>
): [PostMedia, MediaSize] | undefined {
  let attached = content.audio ?? content.voice_note ?? content.document
  if (!isObject(attached)) return undefined
  let file = attached.audio ?? attached.voice ?? attached.document
  if (!isObject(file)) return undefined
  let media: PostMedia = {
    // Readers would load a photo sent as a document like post’s image
    type: /^(audio|application|text)\//.test(String(attached.mime_type))
      ? String(attached.mime_type)
      : 'application/octet-stream',
    url
  }
  let name =
    [attached.performer, attached.title].filter(Boolean).join(' — ') ||
    attached.file_name
  if (typeof name === 'string' && name) media.name = name
  return [media, { bytes: Number(file.size) }]
}

function toMedia(
  url: string,
  content: unknown
): [PostMedia, MediaSize] | undefined {
  if (!isObject(content)) return undefined
  let file = getMediaFile(content)
  if (!file) return toAttachedFile(url, content)
  let media: PostMedia = { type: file.type.split('/')[0]!, url }
  if (content.animation) media.type = 'video;mode=gif'
  if (content.video_note) media.type = 'video;mode=round'
  if (isObject(content.sticker)) {
    media.type = 'image;mode=sticker'
    if (typeof content.sticker.emoji === 'string') {
      media.alt = content.sticker.emoji
    }
  }
  if (getMediaFile(content, 'poster')) media.poster = `${url}/poster`
  // Telegram names sizes of a photo by one letter
  let copies = getPhotoSizes(content.photo)
    .slice(1)
    .filter(
      size => Number(size.width) >= 320 && /^[a-z]$/.test(String(size.type))
    )
    .map(size => {
      return { url: `${url}/${String(size.type)}`, width: Number(size.width) }
    })
  if (copies.length > 0) media.copies = copies
  if (content.has_spoiler) media.sensitive = true
  // Telegram puts a tiny blurred copy of the image into the post itself
  let source =
    content.photo ?? content.video ?? content.animation ?? content.video_note
  let tiny = isObject(source) ? source.minithumbnail : undefined
  if (isObject(tiny) && typeof tiny.data === 'string') {
    media.placeholder = `data:image/jpeg;base64,${tiny.data}`
  }
  return [media, file.size]
}

// TDLib downloads files with higher priority first. Only the watched video
// is above `now`.
const DOWNLOAD_PRIORITY: Record<Urgency, number> = {
  later: 1,
  now: 16,
  soon: 8
}

function isWatching(session: Session): boolean {
  return [...session.streams.values()].some(stream => {
    return stream.watched && stream.downloading > 0
  })
}

/**
 * Telegram asks to slow down, when too many parts of files are asked at once.
 * So a file waits, while a window of files with the same or higher urgency
 * is downloaded. A big file is asked by pieces of a half of the window.
 */
function startDownloads(session: Session): void {
  let limit = getWindow(session)
  let watching = isWatching(session)
  let waiting = [...session.downloads.values()]
    .filter(
      download => download.step === 'waiting' || download.step === 'paused'
    )
    .toSorted((a, b) => {
      return DOWNLOAD_PRIORITY[b.urgency] - DOWNLOAD_PRIORITY[a.urgency]
    })
  for (let next of waiting) {
    // TDLib priority does not move the video before already asked parts
    if (watching && next.urgency !== 'now') continue
    let loading = 0
    for (let download of session.downloads.values()) {
      if (
        download.step === 'loading' &&
        DOWNLOAD_PRIORITY[download.urgency] >= DOWNLOAD_PRIORITY[next.urgency]
      ) {
        loading += Math.min(download.bytes, limit / 2)
      }
    }
    if (loading < limit) {
      next.step = 'loading'
      next.start()
    }
  }
}

async function moveFileFromTdlib(
  name: string,
  id: number,
  download: Download
): Promise<Blob> {
  let session = getSession(name)
  // Otherwise TDLib asks for parts of a video in the background so fast,
  // that Telegram slows down images on the screen
  let piece = getWindow(session) / 2
  let downloaded: TelegramObject
  let unfinished: boolean
  try {
    do {
      // TDLib wraps a piece after the end of the file to its start
      download.limit =
        download.bytes > piece
          ? Math.min(piece, download.bytes - download.offset)
          : 0
      downloaded = await sendToTelegram(name, {
        '@type': 'downloadFile',
        'file_id': id,
        'limit': download.limit,
        'offset': download.offset,
        'priority': DOWNLOAD_PRIORITY[download.urgency],
        'synchronous': true
      })
      download.offset += download.limit
      unfinished = download.limit > 0 && download.offset < download.bytes
      if (unfinished && download.urgency !== 'now' && isWatching(session)) {
        download.step = 'paused'
        await new Promise<void>(resolve => {
          download.start = resolve
        })
      }
      // The next piece would cancel the part, which the video player asked
      if (session.streams.has(id)) throw new DOMException('', 'AbortError')
      if (session.downloads.get(id) !== download) {
        await sendToTelegram(name, {
          '@type': 'deleteFile',
          'file_id': id
        }).catch(() => {})
        throw new DOMException('', 'AbortError')
      }
    } while (unfinished)
  } catch (e) {
    // TDLib has one download per file and the video player took it
    if (TelegramError.is(e) && e.code === 200) {
      throw new DOMException('', 'AbortError')
    }
    throw e
  }
  download.step = 'moving'
  startDownloads(session)
  try {
    return await session.client.readFile(id, 0, Number(downloaded.size))
  } finally {
    // TDLib keeps downloaded and cancelled files in memory
    await sendToTelegram(name, { '@type': 'deleteFile', 'file_id': id }).catch(
      () => {}
    )
  }
}

async function downloadFile(
  name: string,
  file: MediaFile,
  signal: AbortSignal | undefined,
  urgency: Urgency
): Promise<Response> {
  signal?.throwIfAborted()
  let session = getSession(name)
  // Media cache takes the video on the next refresh to not stop the player
  if (session.streams.has(file.id)) throw new DOMException('', 'AbortError')
  let download = session.downloads.get(file.id)
  if (!download) {
    let flight = Promise.withResolvers<void>()
    let created: Download = {
      blob: flight.promise.then(() => {
        return moveFileFromTdlib(name, file.id, created)
      }),
      bytes: file.size.bytes ?? 0,
      limit: 0,
      offset: 0,
      readers: 0,
      start: flight.resolve,
      step: 'waiting',
      urgency
    }
    created.blob
      .finally(() => {
        if (session.downloads.get(file.id) === created) {
          session.downloads.delete(file.id)
        }
        startDownloads(session)
      })
      .catch(() => {})
    session.downloads.set(file.id, created)
    download = created
    startDownloads(session)
  } else if (DOWNLOAD_PRIORITY[urgency] > DOWNLOAD_PRIORITY[download.urgency]) {
    download.urgency = urgency
    if (download.step === 'waiting' || download.step === 'paused') {
      startDownloads(session)
    } else if (download.step === 'loading') {
      // The same request with another priority only moves the running download.
      // Another piece would cancel it.
      sendToTelegram(name, {
        '@type': 'downloadFile',
        'file_id': file.id,
        'limit': download.limit,
        'offset': download.offset,
        'priority': DOWNLOAD_PRIORITY[urgency],
        'synchronous': false
      }).catch(() => {})
    }
  }
  let current = download
  current.readers += 1
  let blob = await new Promise<Blob>((resolve, reject) => {
    function stop(): void {
      // A started image is cheaper to finish, than to download it again,
      // when user scrolls back. The caller gets the file after the abort.
      if (current.step !== 'waiting' && file.type.startsWith('image/')) return
      current.readers -= 1
      if (current.readers === 0) {
        session.downloads.delete(file.id)
        if (current.step === 'paused') {
          current.start()
        } else if (current.step !== 'waiting') {
          sendToTelegram(name, {
            '@type': 'cancelDownloadFile',
            'file_id': file.id,
            'only_if_pending': false
          }).catch(() => {})
        }
      }
      reject(signal!.reason as Error)
    }
    signal?.addEventListener('abort', stop, { once: true })
    current.blob
      .finally(() => {
        signal?.removeEventListener('abort', stop)
      })
      .then(resolve, reject)
  })
  return new Response(blob, { headers: { 'Content-Type': file.type } })
}

function hasPart(
  file: Record<string, unknown>,
  start: number,
  count: number
): boolean {
  let local = file.local
  if (!isObject(local)) return false
  let from = Number(local.download_offset)
  return (
    local.is_downloading_completed === true ||
    (from <= start &&
      from + Number(local.downloaded_prefix_size) >= start + count)
  )
}

function forgetStream(name: string, id: number): void {
  let session = getSession(name)
  session.streams.delete(id)
  session.forgetting.set(
    id,
    sendToTelegram(name, {
      '@type': 'cancelDownloadFile',
      'file_id': id,
      'only_if_pending': false
    })
      .then(() => {
        return sendToTelegram(name, { '@type': 'deleteFile', 'file_id': id })
      })
      .catch(() => {})
  )
}

/**
 * Video player gets the first frame after the first part of the file
 * and downloads only what user watched.
 */
async function downloadPart(
  name: string,
  file: MediaFile,
  range: MediaRange,
  signal: AbortSignal | undefined,
  urgency: Urgency
): Promise<Response> {
  signal?.throwIfAborted()
  let size = Number(file.size.bytes)
  if (range.start >= size) {
    return new Response(null, {
      headers: { 'Content-Range': `bytes */${size}` },
      status: 416
    })
  }
  let session = getSession(name)
  let stream = session.streams.get(file.id) ?? {
    downloading: 0,
    loading: 0,
    progress: undefined,
    tail: session.forgetting.get(file.id) ?? Promise.resolve(),
    viewers: new Set(),
    watched: false
  }
  if (urgency === 'now' && !stream.watched) {
    // Player already has the loaded parts, and every scrolled video
    // in TDLib’s memory would take hundreds of megabytes
    for (let [id, other] of session.streams) {
      if (other.watched && other.loading === 0) forgetStream(name, id)
    }
    stream.watched = true
  }
  session.streams.set(file.id, stream)
  if (signal && !stream.viewers.has(signal)) {
    stream.viewers.add(signal)
    signal.addEventListener(
      'abort',
      () => {
        stream.viewers.delete(signal)
        if (
          stream.viewers.size === 0 &&
          session.streams.get(file.id) === stream
        ) {
          forgetStream(name, file.id)
        }
      },
      { once: true }
    )
  }
  let end = Math.min(range.end, size - 1)
  let count = end - range.start + 1
  stream.loading += 1
  let part = stream.tail
    .then(async () => {
      signal?.throwIfAborted()
      await new Promise<void>((resolve, reject) => {
        stream.progress = downloaded => {
          if (hasPart(downloaded, range.start, count)) resolve()
        }
        stream.downloading += 1
        void sendToTelegram(name, {
          '@type': 'downloadFile',
          'file_id': file.id,
          // Player asks for the next part only after this one
          'limit': stream.watched
            ? Math.min(Math.max(count, getWindow(session)), size - range.start)
            : count,
          'offset': range.start,
          'priority': stream.watched ? 32 : DOWNLOAD_PRIORITY[urgency],
          'synchronous': true
        })
          .then(() => {
            resolve()
          }, reject)
          .finally(() => {
            stream.downloading -= 1
            if (stream.downloading === 0) startDownloads(session)
          })
      })
      return session.client.readFile(file.id, range.start, count)
    })
    .finally(() => {
      stream.loading -= 1
    })
  stream.tail = part.catch(() => {})
  return new Response(await part, {
    headers: {
      'Content-Range': `bytes ${range.start}-${end}/${size}`,
      'Content-Type': file.type
    },
    status: 206
  })
}

/**
 * Never send `openStory`: it tells Telegram about the view.
 */
async function loadStory(
  name: string,
  chatId: number,
  storyId: number,
  urgency: Urgency = 'now',
  signal?: AbortSignal
): Promise<TelegramObject> {
  let story = await sendToTelegram(
    name,
    {
      '@type': 'getStory',
      'only_local': false,
      'story_id': storyId,
      'story_poster_chat_id': chatId
    },
    urgency,
    signal
  )
  let content = isObject(story.content) ? story.content : {}
  return {
    ...story,
    content: {
      ...content,
      // Main video can have a codec, which browsers do not play
      video: content.alternative_video ?? content.video
    }
  }
}

async function loadMediaChat(
  name: string,
  chatId: number,
  url: string,
  urgency: Urgency,
  signal?: AbortSignal
): Promise<TelegramObject> {
  try {
    return await loadChat(name, chatId, urgency, signal)
  } catch (e) {
    if (!TelegramError.is(e) || e.code !== 400) throw e
    let link = await loadLaterLinkByMedia(url)
    // Not `/c/` links of private channels
    let username = /^https:\/\/t\.me\/(\w{4,})/.exec(link ?? '')?.[1]
    if (!username) throw e
    let chat = await sendToTelegram(
      name,
      { '@type': 'searchPublicChat', username },
      urgency,
      signal
    )
    // Another channel could take the username
    if (Number(chat.id) !== chatId) throw e
    return chat
  }
}

function loadMedia(
  url: string,
  signal: AbortSignal | undefined,
  range: MediaRange | undefined,
  urgency: Urgency
): Promise<Response> | undefined {
  let match =
    /^telegram:(\d+)\/(sponsored\/|story\/)?(\d+)(?:\/(\d+))?(?:\/(poster|preview|[a-z]))?$/.exec(
      url
    )
  if (!match) return undefined
  let chatId = -1e12 - Number(match[1])
  // Ads and stories have own IDs outside of post numbers
  let messageId = Number(match[3]) * (match[2] ? 1 : MESSAGE_ID_STEP)
  return askAnySession(async name => {
    let { files, sponsored } = getSession(name)
    let file = range && files.get(url)
    if (!file) {
      await loadMediaChat(name, chatId, url, urgency, signal)
      let message =
        match[2] === 'story/'
          ? await loadStory(name, chatId, messageId, urgency, signal)
          : (sponsored.get(`${chatId}/${messageId}`) ??
            (await sendToTelegram(
              name,
              {
                '@type': 'getMessage',
                'chat_id': chatId,
                'message_id': messageId
              },
              urgency,
              signal
            )))
      let content = message.content
      if (match[4]) {
        await completeCutText(name, message, urgency, signal)
        content = parseRichMessage(chatId, message)?.files[Number(match[4])]
      }
      file = getMediaFile(content, match[5])
      if (!file) throw new Error('Telegram post has no such media')
      if (range) files.set(url, file)
    }
    return range
      ? downloadPart(name, file, range, signal, urgency)
      : downloadFile(name, file, signal, urgency)
  })
}

function loadAvatar(
  url: string,
  user: boolean,
  id: number,
  urgency: Urgency
): Promise<Response> {
  return askAnySession(async name => {
    let owner = user
      ? await sendToTelegram(
          name,
          { '@type': 'getUser', 'user_id': id },
          urgency
        )
      : await loadMediaChat(name, -1e12 - id, url, urgency)
    let photo = owner.profile_photo ?? owner.photo
    let file = toMediaFile(
      isObject(photo) ? photo.small : undefined,
      'image/jpeg',
      { height: 160, width: 160 }
    )
    if (!file) throw new Error('No Telegram avatar')
    return downloadFile(name, file, undefined, urgency)
  })
}

async function loadAlbum(
  name: string,
  chatId: number,
  messageId: number
): Promise<TelegramObject[]> {
  let message = await sendToTelegram(name, {
    '@type': 'getMessage',
    'chat_id': chatId,
    'message_id': messageId
  })
  let albumId = getAlbumId(message)
  if (!albumId) return [message]
  // Album has up to 10 messages with sequential IDs
  let around = await sendToTelegram(name, {
    '@type': 'getMessages',
    'chat_id': chatId,
    'message_ids': Array.from(
      { length: 19 },
      (_, i) => messageId + (9 - i) * MESSAGE_ID_STEP
    )
  })
  return (
    (Array.isArray(around.messages) ? around.messages : []).filter(
      isObject
    ) as TelegramObject[]
  ).filter(i => getAlbumId(i) === albumId)
}

/**
 * Messages of one post from the newest one.
 */
function toPost(
  channel: PostAuthor,
  chatId: number,
  messages: TelegramObject[]
): ParsedPost | undefined {
  let first = messages.at(-1)!
  let content = isObject(first.content) ? first.content : {}
  // Like “channel pinned a post”
  if (/^message(Chat|PinMessage|VideoChat)/.test(String(content['@type']))) {
    return undefined
  }
  let post: ParsedPost = {
    // Read position and the next refresh must cover the whole album
    originId: String(Number(messages[0]!.id) / MESSAGE_ID_STEP),
    publishedAt: Number(first.date),
    url: `${channel.url!}/${String(Number(first.id) / MESSAGE_ID_STEP)}`
  }
  let rich = parseRichMessage(chatId, first)
  let text =
    rich?.html ??
    messages.map(message => getText(chatId, message)).find(Boolean)
  if (text) post.full = text
  let media =
    rich?.media ??
    messages
      .toReversed()
      .map(message => toMedia(getMediaUrl(chatId, message), message.content))
      .filter(item => !!item)
  if (media.length > 0) {
    post.media = media.map(([item]) => item)
    post.mediaSizes = media.map(([, size]) => size)
  }
  let edited = Math.max(...messages.map(i => Number(i.edit_date)))
  if (edited) post.updatedAt = edited
  let poll = getPoll(content)
  if (poll) post.poll = poll
  let preview = getPreview(content)
  if (getMediaFile(content, 'preview')) {
    preview = {
      ...preview,
      image: `${getMediaUrl(chatId, first)}/preview`,
      url: String((content.link_preview as Record<string, unknown>).url)
    }
  }
  if (preview) post.preview = preview
  if (content['@type'] === 'messagePaidMedia') post.paid = true
  if ((!text && !post.media && !poll && !post.paid) || rich?.unsupported) {
    post.unsupported = true
  }
  if (messages.some(message => message.can_be_saved === false)) {
    post.protected = true
  }
  return post
}

async function loadStoryPost(
  name: string,
  channel: PostAuthor,
  chatId: number,
  storyId: number,
  isProtected: boolean
): Promise<ParsedPost | undefined> {
  let story: TelegramObject
  try {
    story = await loadStory(name, chatId, storyId, 'later')
  } catch (e) {
    // Story expired or was deleted after TDLib told about it
    if (TelegramError.is(e) && [400, 404].includes(e.code)) return undefined
    throw e
  }
  let publishedAt = Number(story.date)
  let post: ParsedPost = {
    originId: `story/${storyId}`,
    publishedAt,
    story: true,
    url: `${channel.url!}/s/${storyId}`
  }
  if (!story.is_posted_to_chat_page) {
    // Telegram does not tell the period, 48 hours is the longest one
    post.expiresAt = publishedAt + 2 * 86400
  }
  let text = formatText(story.caption)
  if (text) post.full = text
  // The app protects only a whole feed, not a single post
  let copyable = story.can_be_forwarded !== false || isProtected
  let media =
    copyable &&
    toMedia(
      `telegram:${String(-chatId - 1e12)}/story/${storyId}`,
      story.content
    )
  if (media) {
    post.media = [media[0]]
    post.mediaSizes = [media[1]]
  } else {
    post.unsupported = true
  }
  if (isObject(story.repost_info)) {
    let author = await loadForwardAuthor(
      name,
      story.repost_info.origin,
      'later'
    )
    if (author) {
      post.author = author
      post.repostedBy = channel
    }
  }
  return post
}

/**
 * TDLib tells about stories by updates and answers 404 after the last part
 * of the list.
 */
async function loadStoryList(name: string): Promise<void> {
  try {
    for (;;) {
      await sendToTelegram(
        name,
        {
          '@type': 'loadActiveStories',
          'story_list': { '@type': 'storyListMain' }
        },
        'later'
      )
    }
  } catch (e) {
    if (!TelegramError.is(e) || e.code !== 404) throw e
  }
}

/**
 * All posts of the channel from the newest one. Only Telegram knows,
 * which of them user did not read, so posts under it are marked as `old`.
 *
 * Refresh of the account asks nothing from Telegram for the channel
 * without news: its last post is already in the loaded chat list.
 */
function loadChannelPosts(
  auth: AccountAuth | undefined,
  url: string,
  loaderData: null | string | undefined,
  last: LastRefresh | undefined,
  urgency: Urgency
): PostsList {
  let name = ''
  let chatId = 0
  let read = 0
  let loaded = 0
  let channel: PostAuthor = { title: '', url }
  let album: TelegramObject[] = []

  function setChat(chat: TelegramObject): void {
    chatId = Number(chat.id)
    // Refresh already saved all posts up to the last one
    read = Math.max(
      Number(chat.last_read_inbox_message_id),
      Number(last?.lastOriginId ?? 0) * MESSAGE_ID_STEP
    )
    channel.title = String(chat.title)
    Object.assign(channel, getAvatar('channel', -chatId - 1e12, chat.photo))
  }

  async function loadHistory(from: number): Promise<TelegramObject[]> {
    let history = await sendToTelegram(
      name,
      {
        '@type': 'getChatHistory',
        'chat_id': chatId,
        'from_message_id': from,
        'limit': 100,
        'offset': 0,
        'only_local': false
      },
      urgency
    )
    return (Array.isArray(history.messages) ? history.messages : []).filter(
      isObject
    ) as TelegramObject[]
  }

  async function loadPage(from: number): Promise<PostsListResult> {
    let messages: TelegramObject[] = []
    let key = getChannelKey(url, loaderData)
    if (from !== 0) {
      messages = await loadHistory(from)
    } else if (auth && last?.refreshedAt && typeof key === 'number') {
      name = getDevice(auth)
      // Device clock can differ from Telegram’s one
      await loadChatsSince(name, last.refreshedAt - 3600)
      let chat = getSession(name).channels.get(key)
      let latest = chat?.last_message
      if (!chat || !isObject(latest)) return [[], undefined]
      setChat(chat)
      if (Number(latest.id) <= read) return [[], undefined]
      messages = [
        { ...latest, '@type': 'message' },
        ...(await loadHistory(Number(latest.id)))
      ]
    } else {
      let found: Awaited<ReturnType<typeof findChat>>
      try {
        found = await findChat(auth, url, loaderData, urgency)
      } catch (e) {
        if (!TelegramError.is(e)) throw e
        // Preview of a private channel by its invite link
        if (e.code === 403) return [[], undefined]
        // Account left the channel in Telegram’s app,
        // follows sync will delete the feed later
        if (auth && e.message === 'Chat not found') return [[], undefined]
        throw e
      }
      name = found.name
      setChat(found.chat)
      messages = await loadHistory(0)
      // TDLib’s first answer has only the last post. It is enough for refresh,
      // but too little for feed’s preview.
      if (!auth && messages.length === 1) {
        messages.push(...(await loadHistory(Number(messages[0]!.id))))
      }
    }
    let ended = messages.length === 0
    let page = [...album, ...messages]
    let albums = groupAlbums(page)
    album = []
    // The oldest album of the page can continue on the next page
    if (!ended && getAlbumId(albums.at(-1)![0]!)) album = albums.pop()!
    let posts: ParsedPost[] = []
    let news = new Map<ParsedPost, TelegramObject>()
    for (let group of albums) {
      let post = toPost(channel, chatId, group)
      if (!post) continue
      posts.push(post)
      loaded += 1
      // Channel, which was never opened in Telegram, has no read position,
      // and only its latest posts are news
      if (
        read === 0
          ? loaded > newFeedPosts.get()
          : Number(post.originId) * MESSAGE_ID_STEP <= read
      ) {
        post.old = true
      }
      // Refresh does not save old posts
      if (!auth || !post.old) news.set(post, group.at(-1)!)
    }
    await Promise.all(
      [...news].map(async ([post, message]) => {
        if (await completeCutText(name, message, urgency)) {
          Object.assign(post, toPost(channel, chatId, [message]))
        }
      })
    )
    await loadSources(name, channel, chatId, news, page, urgency)
    return [
      posts,
      ended ? undefined : () => loadPage(Number(messages.at(-1)!.id))
    ]
  }

  return createPostsList(() => loadPage(0))
}

let telegramAccount: AccountLoader<SignInData> = {
  cancelSignIn({ name }) {
    return destroyTelegram(name)
  },

  continueSignIn({ name }, answer) {
    let value = answer.type === 'input' ? answer.value.trim() : ''
    let state = getTelegramAuthState(name)?.['@type']
    if (state === 'authorizationStateWaitPassword') {
      return sendAnswer(name, {
        '@type': 'checkAuthenticationPassword',
        'password': value
      })
    } else if (state === 'authorizationStateWaitEmailCode') {
      return sendAnswer(name, {
        '@type': 'checkAuthenticationEmailCode',
        'code': { '@type': 'emailAddressAuthenticationCode', 'code': value }
      })
    } else {
      return sendAnswer(name, {
        '@type': 'checkAuthenticationCode',
        'code': value
      })
    }
  },

  endDeviceSession(device) {
    return signOutFromTelegram(device)
  },

  firstField: 'phone',

  async follow(auth, url) {
    let key = getChannelKey(url)
    let result =
      typeof key === 'string' && key.startsWith('+')
        ? await sendToTelegram(getDevice(auth), {
            '@type': 'joinChatByInviteLink',
            'invite_link': `https://t.me/${key}`
          })
        : await findChat(auth, url).then(({ chat, name }) => {
            return sendToTelegram(name, {
              '@type': 'joinChat',
              'chat_id': chat.id
            })
          })
    // Join request, which admin must approve, or a check by channel’s bot
    if (/^chatJoinResult(?!Success)/.test(result['@type'])) {
      throw new UserFacingError(t, 'telegramJoinFailed')
    }
  },

  async getStories(auth, feeds) {
    let name = getDevice(auth)
    await loadStoryList(name)
    let { channels, storiesByChannel } = getSession(name)
    let result = new Map<string, { loaderData: string; posts: ParsedPost[] }>()
    await Promise.all(
      feeds.map(async feed => {
        let chatId = Number(readLoaderData(feed.loaderData, 'id'))
        let last = Number(readLoaderData(feed.loaderData, 'lastStory') ?? 0)
        let chat = channels.get(chatId)
        let ids = (storiesByChannel.get(chatId) ?? [])
          .filter(info => !info.is_live)
          .map(info => Number(info.story_id))
          .filter(id => id > last)
        if (!chat || ids.length === 0) return
        let channel: PostAuthor = {
          ...getAvatar('channel', -chatId - 1e12, chat.photo),
          title: String(chat.title),
          url: feed.url
        }
        let posts = await Promise.all(
          ids.map(id => {
            return loadStoryPost(name, channel, chatId, id, !!feed.protected)
          })
        )
        result.set(feed.id, {
          loaderData: toLoaderData(chatId, String(Math.max(...ids))),
          posts: posts.filter(post => !!post)
        })
      })
    )
    return result
  },

  onNews(listener) {
    newsListeners.add(listener)
    return () => {
      newsListeners.delete(listener)
    }
  },

  async getFollows(auth) {
    return loadChannels(getDevice(auth))
  },

  async getRecentFollows(auth, since, feeds) {
    let name = getDevice(auth)
    await loadChatsSince(name, since - 3600)
    let session = getSession(name)
    let known = new Set(
      feeds.map(feed => Number(readLoaderData(feed.loaderData, 'id')))
    )
    return toFollows(
      name,
      [...session.followed]
        .filter(id => !known.has(id))
        .map(id => session.channels.get(id)!)
    )
  },

  async getReadPosts(auth, feed, postOriginIds) {
    let name = getDevice(auth)
    await loadChatsSince(name, (feed.refreshedAt ?? 0) - 3600)
    // Silent channel is under the loaded part of the chat list
    // until the daily sync of follows loads the whole list
    let read = Number(
      getSession(name).channels.get(
        Number(readLoaderData(feed.loaderData, 'id'))
      )?.last_read_inbox_message_id
    )
    return postOriginIds.filter(postOriginId => {
      return Number(postOriginId) * MESSAGE_ID_STEP <= read
    })
  },

  async isFollowing(auth, url) {
    let { chat, name } = await findChat(auth, url)
    let supergroup = await sendToTelegram(name, {
      '@type': 'getSupergroup',
      'supergroup_id': getChannelId(chat)
    })
    return (
      isObject(supergroup.status) &&
      /^chatMemberStatus(Administrator|Creator|Member)$/.test(
        String(supergroup.status['@type'])
      )
    )
  },

  async setReadPosition(auth, feed, postOriginId) {
    let name = getDevice(auth)
    let chatId = Number(readLoaderData(feed.loaderData, 'id'))
    let messageId = Number(postOriginId) * MESSAGE_ID_STEP
    let chat = await loadChat(name, chatId)
    // Read position only grows
    if (messageId > Number(chat.last_read_inbox_message_id)) {
      await sendToTelegram(name, {
        '@type': 'viewMessages',
        'chat_id': chatId,
        'force_read': true,
        'message_ids': [messageId]
      })
    }
    if (!getSession(name).connected) {
      throw new TelegramError(503, 'No connection with Telegram')
    }
  },

  noAnonymous: true,

  scanSignIn() {
    return startSession({
      '@type': 'requestQrCodeAuthentication',
      'other_user_ids': []
    })
  },

  startSignIn(input) {
    return startSession({
      '@type': 'setAuthenticationPhoneNumber',
      'phone_number': input.replace(/[^\d+]/g, '')
    })
  },

  async unfollow(auth, url) {
    let { chat, name } = await findChat(auth, url)
    await sendToTelegram(name, { '@type': 'leaveChat', 'chat_id': chat.id })
  }
}

export const telegram: Loader = {
  account: telegramAccount,

  detectFeedInPage() {
    return false
  },

  async getDynamicPosts(url, loaderData, auth) {
    let { chat, name } = await findChat(auth, url, loaderData)
    let chatId = Number(chat.id)
    let answer = await sendToTelegram(name, {
      '@type': 'getChatSponsoredMessages',
      'chat_id': chatId
    })
    let found = Array.isArray(answer.messages)
      ? (answer.messages as unknown[])[0]
      : undefined
    if (!isObject(found) || !isObject(found.sponsor)) return []
    let message: TelegramObject = { ...found, '@type': 'sponsoredMessage' }
    let id = String(found.message_id)
    getSession(name).sponsored.set(`${chatId}/${id}`, message)
    let link = String(found.sponsor.url)
    let post: ParsedPost = {
      dynamic: found.is_recommended ? 'recommended' : 'sponsored',
      full:
        getText(chatId, message) +
        `<p><a href="${escapeXml(link)}">` +
        `${escapeText(String(found.button_text))}</a></p>` +
        [found.sponsor.info, found.additional_info]
          .filter(info => typeof info === 'string' && info !== '')
          .map(info => `<p>${escapeText(String(info))}</p>`)
          .join(''),
      originId: id,
      title: String(found.title),
      url: link
    }
    let media = toMedia(
      `telegram:${String(-chatId - 1e12)}/sponsored/${id}`,
      message.content
    )
    if (media) {
      post.media = [media[0]]
      post.mediaSizes = [media[1]]
    }
    return [post]
  },

  async getLoaderData(task, url) {
    let { chat } = await findChat(undefined, url)
    return toLoaderData(chat.id)
  },

  getMedia(url, signal, range, urgency = 'now') {
    let avatar = /^telegram:(user\/)?(\d+)\/avatar\/[\w-]*$/.exec(url)
    if (avatar) return loadAvatar(url, !!avatar[1], Number(avatar[2]), urgency)
    return loadMedia(url, signal, range, urgency)
  },

  getMineLinksFromText() {
    return []
  },

  getOriginId(loaderData) {
    return readLoaderData(loaderData, 'id')
  },

  async getPostByUrl(task, url) {
    let { chat, name } = await findChat(undefined, url)
    let chatId = Number(chat.id)
    let id = getChannelId(chat)
    if (id === undefined) {
      throw new UserFacingError(t, 'telegramOnlyChannels')
    }
    let channel: PostAuthor = {
      title: String(chat.title),
      url: await loadChannelUrl(name, id),
      ...getAvatar('channel', id, chat.photo)
    }
    let album = await loadAlbum(
      name,
      chatId,
      Number(parseLink(URL.parse(url))!.post) * MESSAGE_ID_STEP
    )
    let first = album.at(-1)!
    await completeCutText(name, first)
    let post = toPost(channel, chatId, album)
    if (!post) throw new NotFoundError()
    await loadSources(name, channel, chatId, new Map([[post, first]]), [])
    return { author: channel, ...post, id: url }
  },

  getPosts(task, url, text, last, loaderData, auth) {
    return loadChannelPosts(
      auth,
      url,
      loaderData,
      last,
      task.background ? 'later' : 'now'
    )
  },

  getProfilesByHandle(task, handle) {
    let match = /^@([a-z]\w{3,31})$/i.exec(handle)
    return Promise.resolve(
      match && hasSession() ? [`https://t.me/${match[1]!}`] : []
    )
  },

  getHandleFromUrl(url) {
    let link = parseLink(url)
    if (
      !link ||
      link.post ||
      typeof link.channel === 'number' ||
      link.channel.startsWith('+')
    ) {
      return undefined
    }
    return `@${link.channel}`
  },

  getUrlsFromHandle(handle) {
    return handle.startsWith('@') ? [`https://t.me/${handle.slice(1)}`] : []
  },

  async getPostSource(feed, originId) {
    let { chat, name } = await findChat(undefined, feed.url, feed.loaderData)
    let chatId = Number(chat.id)
    if (originId.startsWith('story/')) {
      return loadStory(name, chatId, Number(originId.replace('story/', '')))
    }
    return loadAlbum(name, chatId, Number(originId) * MESSAGE_ID_STEP)
  },

  getOpmlUrl() {
    return undefined
  },

  getSuggestedLinksFromText() {
    return []
  },

  isFinalUnfollow(url) {
    return typeof getChannelKey(url) === 'number'
  },

  isMineUrl(task, url) {
    let link = parseLink(url)
    if (!link) return false
    return askAnySession(async (name): Promise<DetectedFeed | false> => {
      let key = link.channel
      if (typeof key === 'string' && key.startsWith('+')) {
        let invite = await checkInvite(name, key)
        if (
          !isObject(invite.type) ||
          invite.type['@type'] !== 'inviteLinkChatTypeChannel'
        ) {
          throw new UserFacingError(t, 'telegramOnlyChannels')
        }
        if (!invite.chat_id) {
          return { title: String(invite.title), url: `https://t.me/${key}` }
        }
      }
      let chat = await loadChatByKey(name, key)
      let id = getChannelId(chat)
      if (id === undefined) {
        throw new UserFacingError(t, 'telegramOnlyChannels')
      }
      return { title: String(chat.title), url: await loadChannelUrl(name, id) }
    }).catch((e: unknown) => {
      // No session here, unknown name, or channel of another account.
      // Other errors, like flood limit, must be visible to the user.
      if (TelegramError.is(e) && [400, 401, 404].includes(e.code)) {
        return false
      }
      throw e
    })
  },

  isPostUrl(url) {
    return hasSession() && !!parseLink(url)?.post
  },

  isProfileUrl(url) {
    let link = parseLink(url)
    return (
      hasSession() &&
      !!link &&
      !link.post &&
      !ACTION_PARAMS.some(action => url.searchParams.has(action))
    )
  },

  async loadFeedData(task, url) {
    let { chat } = await findChat(undefined, url)
    return {
      ...getAvatar('channel', -Number(chat.id) - 1e12, chat.photo),
      title: String(chat.title),
      url
    }
  },

  toAppLink(href) {
    let url = URL.parse(normalizeLink(href))
    if (!url) return undefined
    let query = Object.fromEntries(url.searchParams)
    let story = /^https:\/\/t\.me\/([a-z]\w{3,31})\/s\/(\d+)\/?$/i.exec(
      url.origin + url.pathname
    )
    if (story) {
      let params = { ...query, domain: story[1]!, story: story[2]! }
      return `tg://resolve?${new URLSearchParams(params)}`
    }
    let link = parseLink(url)
    if (!link) return undefined
    let { channel, post } = link
    if (typeof channel === 'number') {
      if (!post) return undefined
      let params = { ...query, channel: String(-channel - 1e12), post }
      return `tg://privatepost?${new URLSearchParams(params)}`
    } else if (channel.startsWith('+')) {
      return `tg://join?${new URLSearchParams({ invite: channel.slice(1) })}`
    } else {
      let params = { ...query, domain: channel, ...(post && { post }) }
      return `tg://resolve?${new URLSearchParams(params)}`
    }
  }
}
