import { atom, effect } from 'nanostores'

import { signInParams } from '../account.ts'
import { navigate } from '../router.ts'
import { needWelcome } from '../welcome.ts'
import { createPage } from './common.ts'

export const homePage = createPage('home', () => {
  let unbindRedirect = effect(
    [needWelcome, signInParams],
    (welcome, params) => {
      if (typeof welcome === 'undefined' || params.status === 'loading') return
      if (params.value) {
        navigate({ params: params.value, popups: [], route: 'accounts' }, true)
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
