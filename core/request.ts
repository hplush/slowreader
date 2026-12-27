import { atom } from 'nanostores'

export interface RequestMethod {
  /**
   * @param direct Request has user’s tokens, so it must skip the proxy
   *               and the extension and go right to the service.
   */
  (url: string, opts?: RequestInit, direct?: boolean): Promise<Response>
}

export let request: RequestMethod

export type ExtensionState = 'granted' | 'restricted' | false

export const extensionState = atom<ExtensionState>(false)

export type WrapperState = 'connected' | 'connecting' | false

/**
 * Network page and `usedRequestMethod` check it to send requests through
 * the Android app around the web client.
 */
export const wrapperState = atom<WrapperState>(false)

export interface WrapperStep {
  step: string
  time: string
}

export type WrapperFailureDetails =
  | {
      connected: boolean
      online: boolean
      opened: string
      pageSeconds: number
      type: 'lost'
    }
  | { reason: string; type: 'restarted' }
  | { steps: WrapperStep[]; type: 'found'; waitSeconds: number }
  | { steps: WrapperStep[]; type: 'reopened' }

export type WrapperFailure = {
  time: string
  visible: boolean
} & WrapperFailureDetails

export const wrapperFailure = atom<WrapperFailure | undefined>()

export function setRequestMethod(method: RequestMethod): void {
  request = method
}

export let proxyDebug = atom<((headers: Headers) => void) | false>(false)

export function setProxyAsRequestMethod(
  proxyUrl: string,
  origin?: string
): void {
  setRequestMethod(async (url, opts = {}, direct = false) => {
    if (direct) return fetch(url, opts)
    let debug = proxyDebug.get()
    let headers = new Headers(opts.headers)
    if (origin) headers.set('Origin', origin)
    if (debug) headers.set('x-slowreader-debug', '1')
    let response = await fetch(proxyUrl + encodeURIComponent(url), {
      ...opts,
      headers
    })
    if (debug) debug(response.headers)

    let final = response.headers.get('X-Slowreader-Url')
    Object.defineProperty(response, 'url', { value: final ?? url })
    Object.defineProperty(response, 'redirected', { value: !!final })
    return response
  })
}

/**
 * Web client’s request methods use it to return messages from the extension
 * and the Android app as a `fetch()` result.
 */
export function createResponse(
  body: BodyInit,
  answer: {
    headers: [string, string][]
    redirected: boolean
    status: number
    url: string
  }
): Response {
  let response = new Response(
    // Feeds answer 304 on `if-none-match`, and these statuses forbid a body
    [101, 103, 204, 205, 304].includes(answer.status) ? null : body,
    { headers: answer.headers, status: answer.status }
  )
  Object.defineProperty(response, 'redirected', { value: answer.redirected })
  Object.defineProperty(response, 'url', { value: answer.url })
  return response
}
