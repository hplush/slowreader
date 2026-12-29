<script lang="ts" module>
  import {
    type AccountPopup,
    accountsMessages,
    type AccountValue,
    GENERAL_CATEGORY,
    testAccount,
    UserFacingError
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'
  import { atom } from 'nanostores'

  import AccountPopupComponent from '../../popups/account.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: AccountPopupComponent,
    title: 'Popups/Account'
  })

  function popup(
    account: Partial<AccountValue>,
    signInError?: Error,
    needsDeviceSignIn = false
  ): AccountPopup {
    return {
      account: atom({
        status: 'ready',
        value: testAccount({ id: 'account', ...account })
      }),
      categories: atom([
        [GENERAL_CATEGORY, 'General'],
        ['social', 'Social'],
        ['new', 'Add category…']
      ]),
      changeCategory() {
        return Promise.resolve()
      },
      changeReading() {
        return Promise.resolve()
      },
      destroy() {},
      error: undefined,
      expired: atom(account.expired ?? false),
      feedsQuery: 'account:account',
      follow: atom(account.follow ?? false),
      loading: atom(false),
      name: 'account',
      needsDeviceSignIn: atom(needsDeviceSignIn),
      notFound: false,
      param: 'account',
      remove() {
        return Promise.resolve()
      },
      signInAgain() {
        return Promise.resolve()
      },
      signInError: atom(signInError),
      signingIn: atom(false),
      uniqueId: 'account',
      updateFollows() {
        return Promise.resolve()
      }
    }
  }
</script>

<Story name="Mastodon" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene route="accounts">
    <AccountPopupComponent
      popup={popup({
        follow: true,
        handle: '@sitnik@mastodon.social',
        title: 'Andrey Sitnik'
      })}
    />
  </Scene>
</Story>

<Story
  name="Bluesky Long"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene route="accounts">
    <AccountPopupComponent
      popup={popup(
        {
          categoryId: 'social',
          expired: true,
          handle:
            '@alexander.hamilton.personal.account.very-long-domain.example',
          service: 'bluesky',
          title: 'Alexander Hamilton with a very long display name on Bluesky'
        },
        new UserFacingError(accountsMessages, 'signInFailed')
      )}
    />
  </Scene>
</Story>

<Story
  name="Telegram Other Device"
  asChild
  parameters={{ layout: 'fullscreen' }}
>
  <Scene route="accounts">
    <AccountPopupComponent
      popup={popup(
        {
          credentials: null,
          handle: '@sitnik',
          server: 'https://t.me',
          service: 'telegram',
          title: 'Andrey Sitnik'
        },
        undefined,
        true
      )}
    />
  </Scene>
</Story>
