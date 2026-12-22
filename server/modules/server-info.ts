import type { BaseServer } from '@logux/server'
import { serverInfoEndpoint } from '@slowreader/api'

import { config } from '../lib/config.ts'
import { jsonApi } from '../lib/http.ts'

export default (server: BaseServer): void => {
  jsonApi(server, serverInfoEndpoint, () => {
    return { signUpDisabled: config.disableSignUp }
  })
}
