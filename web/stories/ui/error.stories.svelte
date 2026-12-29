<script lang="ts" module>
  import {
    accountsMessages,
    authMessages,
    cloudMessages,
    commonMessages,
    importMessages
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import Error from '../../ui/error.svelte'
  import Section from '../section.svelte'

  let { Story } = defineMeta({
    component: Error,
    title: 'UI/Error'
  })

  function getMessages(): string[] {
    let accounts = accountsMessages.get()
    let cloud = cloudMessages.get()
    let common = commonMessages.get()
    let files = importMessages.get()
    return [
      common.empty,
      common.invalidUserId,
      common.invalidPassword,
      common.unknownPasskey,
      common.passkeyExists,
      common.tooManyRequests,
      common.internalError,
      authMessages.get().invalidPasskey,
      cloud.passkeyNoPrf,
      cloud.wrongProof,
      accounts.invalidServer,
      accounts.invalidHandle,
      accounts.unknownHandle,
      accounts.signInFailed,
      accounts.invalidPhone,
      accounts.invalidCode,
      accounts.expiredCode,
      accounts.tooManyAttempts,
      accounts.telegramOfficialApp,
      accounts.telegramJoinFailed,
      accounts.telegramOnlyChannels,
      files.cannotReadError,
      files.brokenFileError,
      files.newBackupError,
      files.oldBackupError
    ]
  }
</script>

<Story name="Messages" asChild>
  <Section stack width={300}>
    {#each getMessages() as message (message)}
      <Error>{message}</Error>
    {/each}
  </Section>
</Story>
