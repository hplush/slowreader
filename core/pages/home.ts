import { atom, effect } from 'nanostores'

import { serviceToSignIn } from '../account.ts'
import { navigate } from '../router.ts'
import { needWelcome } from '../welcome.ts'
import { createPage } from './common.ts'

export const homePage = createPage('home', () => {
  let unbindRedirect = effect(
    [needWelcome, serviceToSignIn],
    (welcome, service) => {
      if (typeof welcome === 'undefined' || service.status === 'loading') return
      if (service.value) {
        navigate(
          { params: { service: service.value }, popups: [], route: 'accounts' },
          true
        )
      } else {
        navigate(
          { params: {}, popups: [], route: welcome ? 'welcome' : 'slow' },
          true
        )
      }
    }
  )

  return {
    exit() {
      unbindRedirect()
    },
    loading: atom(true),
    params: {}
  }
})

export type HomePage = ReturnType<typeof homePage>
