<script lang="ts" module>
  import { mdiCheck } from '@mdi/js'
  import { cloudMessages } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import Button from '../../ui/button.svelte'
  import Stack from '../../ui/stack.svelte'
  import Status from '../../ui/status.svelte'
  import Section from '../section.svelte'

  let { Story } = defineMeta({
    component: Status,
    title: 'UI/Status'
  })

  function getSyncStatuses(): string[] {
    let cloud = cloudMessages.get()
    return [
      cloud.disconnectedStatus,
      cloud.connectingStatus,
      cloud.connectingAfterWaitStatus,
      cloud.receivingStatus,
      cloud.sendingStatus,
      cloud.sendingAfterWaitStatus,
      cloud.synchronizedAfterWaitStatus,
      cloud.wrongCredentialsStatus,
      cloud.errorStatus({ details: 'Server is down' })
    ]
  }
</script>

<Story name="Base" asChild>
  <Section width={300}>
    <Status icon={mdiCheck}>No updates</Status>
  </Section>
  <Section width={300}>
    <Status>Without icon</Status>
  </Section>
  <Section width={300}>
    <Status label="Sync status">Synchronized</Status>
  </Section>
  <Section width={300}>
    <Button icon={mdiCheck} size="wide">Button to compare</Button>
  </Section>
  <Section width={300}>
    <Stack gap="none" row>
      <Status icon={mdiCheck} joined="start">Joined</Status>
      <Button joined="end" size="wide">Button</Button>
    </Stack>
  </Section>
  <Section stack width={300}>
    {#each getSyncStatuses() as status (status)}
      <Status label={cloudMessages.get().status}>{status}</Status>
    {/each}
  </Section>
</Story>
