import { persistentAtom } from '@nanostores/persistent'
import {
  serverInfo as serverInfoApi,
  type ServerInfoResponse
} from '@slowreader/api'
import { atom } from 'nanostores'

import { getEnvironment, onEnvironment } from './environment.ts'

export const syncServer = persistentAtom<string | undefined>(
  'slowreader:server'
)

/**
 * Sync server URL for HTTP requests.
 */
export function getServerUrl(domain?: string): string {
  if (domain) {
    syncServer.set(domain)
  } else {
    let server = getEnvironment().server
    domain = syncServer.get()
    if (!domain) {
      if (typeof server !== 'string') {
        return ''
        /* node:coverage ignore next 3 */
      } else {
        domain = server
      }
    }
  }
  let protocol = /^(localhost|127\.0\.0\.1)\b/.test(domain) ? 'http' : 'https'
  return `${protocol}://${domain}`
}

/**
 * Pages hide creating new accounts by it on closed servers.
 */
export const serverInfo = atom<ServerInfoResponse | undefined>()

onEnvironment(() => {
  serverInfo.set(undefined)
})

export async function getServerInfo(): Promise<ServerInfoResponse | undefined> {
  if (!serverInfo.get()) {
    let { server } = getEnvironment()
    try {
      let response = await serverInfoApi(
        {},
        {
          credentials: 'omit',
          fetch: typeof server === 'string' ? undefined : server.fetch,
          host: getServerUrl()
        }
      )
      if (response.ok) serverInfo.set(await response.json())
    } catch {
      // Forms show the network error on submit
    }
  }
  return serverInfo.get()
}
