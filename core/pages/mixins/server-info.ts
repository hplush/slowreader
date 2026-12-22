import type { ServerInfoResponse } from '@slowreader/api'
import { atom, type ReadableAtom } from 'nanostores'

import { hasCloud } from '../../settings.ts'
import { getServerInfo, getServerUrl, serverInfo } from '../../sync-server.ts'

export function injectServerInfo(): {
  loading: ReadableAtom<boolean>
  serverInfo: ReadableAtom<ServerInfoResponse | undefined>
} {
  let $loading = atom(
    !hasCloud.get() &&
      !serverInfo.get() &&
      !/[./]slowreader\.app$/.test(getServerUrl())
  )
  if ($loading.get()) {
    void getServerInfo().then(() => {
      $loading.set(false)
    })
  }
  return { loading: $loading, serverInfo }
}
