import { LoguxUndoError } from '@logux/client'
import { deleteUser, LAST_PASSKEY } from '@slowreader/api'
import { atom, computed } from 'nanostores'

import { generateNewPassword, RECOVERY_SUBJECT, signOut } from '../auth.ts'
import { getClient, syncStatus } from '../client.ts'
import { getEnvironment } from '../environment.ts'
import { authMessages } from '../messages/index.ts'
import {
  addPasskey,
  deletePasskey,
  getLoadedPasskeys,
  passkeysList
} from '../passkeys.ts'
import { router } from '../router.ts'
import { sessionsList, signOutOtherDevices } from '../sessions.ts'
import { hasCloud, passkeyOnly, userId } from '../settings.ts'
import { createPage } from './common.ts'
import { injectReauth } from './mixins/reauth.ts'
import { injectServerInfo } from './mixins/server-info.ts'

export type CloudRequest =
  | { passkeyId: string; passwordOnly: boolean; type: 'deletePasskey' }
  | { passwordOnly: false; type: 'addPasskey' | 'newPassword' }

export const cloudPage = createPage('cloud', () => {
  let { passkeySupport } = getEnvironment()
  let $deletingAccount = atom(false)
  let $newPassword = atom<string | undefined>()
  let $firstPassword = atom(false)
  let $newPasswordSaved = atom(false)

  function saveNewPassword(): Promise<void> {
    return getEnvironment().savePassword({
      password: $newPassword.get() ?? '',
      userId: userId.get() ?? ''
    })
  }

  let reauth = injectReauth<CloudRequest>(async (request, proof) => {
    if (request.type === 'addPasskey') {
      await addPasskey(proof)
    } else if (request.type === 'deletePasskey') {
      try {
        await deletePasskey(
          request.passkeyId,
          proof,
          getLoadedPasskeys().map(i => i.id)
        )
      } catch (e) {
        if (LoguxUndoError.is(e, LAST_PASSKEY)) {
          reauth.askReauth({ ...request, passwordOnly: true })
        } else {
          throw e
        }
      }
    } else {
      let first = passkeyOnly.get()
      $newPassword.set(await generateNewPassword(proof))
      $firstPassword.set(first)
      $newPasswordSaved.set(false)
      void saveNewPassword()
    }
  })

  return {
    ...reauth,
    ...injectServerInfo(),
    addPasskey(): void {
      reauth.askReauth({ passwordOnly: false, type: 'addPasskey' })
    },
    async deleteAccount(): Promise<void> {
      $deletingAccount.set(true)
      await getClient().sync(deleteUser({}))
      await signOut()
    },
    deleteOtherSessions: signOutOtherDevices,
    deletingAccount: $deletingAccount,
    /**
     * The last passkey can be deleted only with the password proof,
     * so the user will not lock themselves out.
     */
    deletePasskey(id: string): void {
      reauth.askReauth({
        passkeyId: id,
        passwordOnly: getLoadedPasskeys().length <= 1,
        type: 'deletePasskey'
      })
    },
    exit() {},
    /**
     * Account had no password before, so there is no old password
     * to warn about.
     */
    firstPassword: $firstPassword,
    finishNewPassword(): void {
      $newPassword.set(undefined)
    },
    generateNewPassword(): void {
      reauth.askReauth({ passwordOnly: false, type: 'newPassword' })
    },
    hasCloud,
    newPassword: $newPassword,
    newPasswordMailTo: computed([userId, $newPassword], (user, password) => {
      return (
        `mailto:?` +
        `subject=${RECOVERY_SUBJECT}&` +
        `body=${encodeURIComponent(
          authMessages
            .get()
            .email({ password: password ?? '', user: user ?? '' })
        )}`
      )
    }),
    newPasswordSaved: $newPasswordSaved,
    /**
     * ID of the passkey or session in the opened popup.
     */
    opened: computed(router, route => route.popups[0]?.param),
    params: {},
    passkeys: passkeysList,
    passkeyOnly,
    passkeySupport,
    sessions: sessionsList,
    sessionsOutdated: computed(syncStatus, status => {
      return !status.startsWith('synchronized')
    }),
    stagingServer: getEnvironment().server === 'dev.slowreader.app',
    suggestSecondPasskey: computed(passkeysList, list => {
      return (
        list.status === 'ready' &&
        list.value.length === 1 &&
        !list.value[0]!.synced
      )
    }),
    unsavedData: computed(syncStatus, status => /wait/i.test(status)),
    userId
  }
})

export type CloudPage = ReturnType<typeof cloudPage>
