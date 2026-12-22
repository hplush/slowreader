import { atom } from 'nanostores'

import { createLocalUser, RECOVERY_SUBJECT } from '../auth.ts'
import { navigate, toRoute } from '../router.ts'
import { createPage } from './common.ts'
import { injectServerInfo } from './mixins/server-info.ts'

export const forgotPasswordPage = createPage('forgotPassword', () => {
  return {
    ...injectServerInfo(),
    exit() {},
    hideMenu: atom(true),
    params: {},
    recoverySubject: RECOVERY_SUBJECT,
    async startLocal() {
      await createLocalUser()
      navigate(toRoute('home'))
    }
  }
})

export type ForgotPasswordPage = ReturnType<typeof forgotPasswordPage>
