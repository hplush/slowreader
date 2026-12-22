import { createRequester, type Endpoint } from './utils.ts'

export type ServerInfoRequest = Record<string, never>

export interface ServerInfoResponse {
  signUpDisabled: boolean
}

const METHOD = 'POST'

export const serverInfo = createRequester<
  ServerInfoRequest,
  ServerInfoResponse
>(METHOD, () => '/server-info')

export const serverInfoEndpoint: Endpoint<
  ServerInfoResponse,
  ServerInfoRequest
> = {
  checkBody() {
    return {}
  },
  method: METHOD,
  parseUrl(url) {
    if (url === '/server-info') {
      return {}
    } else {
      return false
    }
  }
}
