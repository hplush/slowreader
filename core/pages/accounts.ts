import { atom, computed } from 'nanostores'

import {
  addAccount,
  continueAccountSignIn,
  getAccounts,
  getSavedSignInField,
  loadAccounts,
  needsDeviceSignIn,
  openAccountSignInPage,
  returnToAccountSignIn,
  setDeviceSession,
  toSignInError,
  startAccountSignIn,
  syncFollows
} from '../account.ts'
import { busyDuring } from '../busy.ts'
import { deviceSessions } from '../device-sessions.ts'
import { getEnvironment, layoutType } from '../environment.ts'
import { showCrash } from '../errors.ts'
import { textOf } from '../lib/stores.ts'
import type { SignInField, SignInLabel, SignInStep } from '../loader/common.ts'
import { loaders } from '../loader/index.ts'
import { POPULAR_MASTODON_SERVERS } from '../loader/mastodon.ts'
import { hasTelegram, loadTelegramApp } from '../loader/telegram.ts'
import { organizeMessages, accountsMessages as t } from '../messages/index.ts'
import { refreshPosts } from '../refresh.ts'
import { navigate, router } from '../router.ts'
import type { AccountService } from '../schema.ts'
import { createPage, routeParam } from './common.ts'

export type AccountsStep =
  | { field: SignInField; service: AccountService; type: 'form' }
  | {
      link: string | undefined
      service: AccountService
      type: 'scan'
    }
  | { type: 'list' }

export const accountsPage = createPage('accounts', () => {
  let env = getEnvironment()
  let $error = atom<unknown>()
  let $input = atom('')
  let $step = atom<AccountsStep>({ type: 'list' })
  let $label = atom<SignInLabel | undefined>()
  let $submitting = atom(false)
  let $service = routeParam('accounts', 'service')

  let signInState: { data: unknown } | undefined

  let scanning: object | undefined

  function open(step: AccountsStep, label?: SignInLabel): void {
    signInState = undefined
    $error.set(undefined)
    $label.set(label)
    $input.set('')
    $step.set(step)
  }

  async function signedIn(
    service: AccountService,
    step: Extract<SignInStep<unknown>, { type: 'done' }>
  ): Promise<void> {
    let known = await loadAccounts(service)
    let accountId = await addAccount({ ...step.account, service })
    if (step.device) {
      await setDeviceSession(accountId, { device: step.device, service })
    }
    open({ type: 'list' })
    if (!known.some(i => i.id === accountId)) {
      // Feeds of the account appear only at the end of the sync,
      // so user must see that the app is still working
      await busyDuring(textOf(organizeMessages, 'syncingFollows'), () => {
        return syncFollows(service)
      })
      void refreshPosts()
      if (router.get().route !== 'accounts') return
    } else if (
      (await loadAccounts()).some(account => {
        return needsDeviceSignIn(account, deviceSessions.get())
      })
    ) {
      // On a phone popup would hide accounts, which still wait for the sign in
      showList()
      return
    }
    navigate(
      {
        params: {},
        popups: [{ param: accountId, popup: 'account' }],
        route: 'accounts'
      },
      // Back button should not return to the form of the finished sign in
      !!$service.get()
    )
  }

  function showList(): void {
    open({ type: 'list' })
    if ($service.get()) {
      navigate({ params: {}, popups: [], route: 'accounts' }, true)
    }
  }

  /**
   * Errors after the return from the service are app bugs, not wrong input,
   * so user should report them.
   */
  async function finishReturn(callback: string): Promise<void> {
    open({ type: 'list' })
    try {
      await busyDuring(textOf(t, 'authorizing'), async () => {
        let returned = await returnToAccountSignIn(callback)
        if (returned) await next(returned.service, returned.step)
      })
    } catch (e) {
      showCrash(e)
    }
  }

  async function next(
    service: AccountService,
    step: SignInStep<unknown>
  ): Promise<void> {
    if (step.type === 'done') {
      await signedIn(service, step)
    } else if (step.type === 'ask') {
      open({ field: step.field, service, type: 'form' }, step.label)
      signInState = { data: step.data }
    } else if (step.type === 'scan') {
      open({ link: step.link, service, type: 'scan' })
      let current = { data: step.data }
      signInState = current
      let following = await step.wait()
      if (signInState === current) await next(service, following)
    } else {
      // Web never returns here, only native clients with in-app browser
      /* node:coverage ignore next 6 */
      let callback = await openAccountSignInPage(service, step)
      if (callback === undefined) {
        showList()
      } else {
        await finishReturn(callback)
      }
    }
  }

  async function submit(): Promise<void> {
    let step = $step.get()
    if (step.type !== 'form') return
    let value = $input.get()
    $error.set(undefined)
    $submitting.set(true)
    try {
      await next(
        step.service,
        signInState === undefined
          ? await startAccountSignIn(step.service, value)
          : await continueAccountSignIn(step.service, signInState.data, {
              type: 'input',
              value
            })
      )
    } catch (e) {
      $error.set(toSignInError(e))
    } finally {
      $submitting.set(false)
    }
  }

  /**
   * Loader could keep data of the unfinished sign in, like session key.
   */
  function leaveForm(): void {
    let step = $step.get()
    if (step.type !== 'list' && signInState) {
      void loaders[step.service].account!.cancelSignIn?.(signInState.data)
    }
    signInState = undefined
    scanning = undefined
  }

  function openForm(service: AccountService): void {
    leaveForm()
    open({
      field: loaders[service].account!.firstField,
      service,
      type: 'form'
    })
  }

  async function scan(service: AccountService): Promise<void> {
    leaveForm()
    open({ link: undefined, service, type: 'scan' })
    let current = {}
    scanning = current
    let account = loaders[service].account!
    try {
      let step = await account.scanSignIn!()
      if (scanning === current) {
        await next(service, step)
      } else if (step.type !== 'done') {
        void account.cancelSignIn?.(step.data)
      }
    } catch (e) {
      // User could cancel the sign in during the waiting
      if (scanning !== current) return
      openForm(service)
      $error.set(toSignInError(e))
    }
  }

  let unbindService = $service.subscribe(service => {
    leaveForm()
    if (!service) {
      open({ type: 'list' })
    } else if (
      loaders[service].account!.scanSignIn &&
      // Phone can not scan the code from its own screen
      layoutType.get() !== 'mobile' &&
      // Telegram can not start before its app ID is loaded from the server
      (service !== 'telegram' || hasTelegram.get())
    ) {
      void scan(service)
    } else {
      openForm(service)
    }
  })

  void loadTelegramApp().then(() => {
    let current = router.get()
    if (
      current.route === 'accounts' &&
      current.params.service === 'telegram' &&
      !hasTelegram.get()
    ) {
      showList()
    }
  })

  // Web returns from the service by opening the page again
  let hash = env.baseRouter.get()?.hash.replace(/^#/, '') ?? ''
  if (/(^|&)(code|error)=/.test(hash)) {
    // Removes the code from the URL and the history
    env.openRoute({ params: {}, popups: [], route: 'accounts' }, 'replace')
    void finishReturn(hash)
  }

  let $accounts = getAccounts()

  return {
    accounts: $accounts,
    cancel(): void {
      leaveForm()
      showList()
    },
    error: $error,
    exit() {
      leaveForm()
      unbindService()
    },
    input: $input,
    /**
     * Loader’s label for the current field, like where the code was sent.
     */
    label: $label,
    mastodonServers: POPULAR_MASTODON_SERVERS,
    deviceSignInNeeded: computed(
      [$step, $accounts, deviceSessions],
      (step, list, sessions) => {
        if (list.status !== 'ready') return false
        let waiting = list.value.filter(i => needsDeviceSignIn(i, sessions))
        if (step.type === 'list') return waiting.length > 0
        return (
          !getSavedSignInField(step.service) &&
          waiting.some(i => i.service === step.service)
        )
      }
    ),
    /**
     * ID of the account in the opened popup.
     */
    opened: computed(router, route => route.popups[0]?.param),
    params: { service: $service },
    scan,
    signInTo(server: string): Promise<void> {
      $input.set(server)
      return submit()
    },
    step: $step,
    submit,
    submitting: $submitting,
    telegram: hasTelegram,
    useForm: openForm
  }
})

export type AccountsPage = ReturnType<typeof accountsPage>
