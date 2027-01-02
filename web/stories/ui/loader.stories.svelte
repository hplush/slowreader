<script lang="ts" module>
  import {
    accountsMessages,
    commonMessages,
    importMessages,
    organizeMessages,
    refreshMessages,
    storageMessages,
    welcomeMessages
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import Button from '../../ui/button.svelte'
  import Captioned from '../../ui/captioned.svelte'
  import Label from '../../ui/label.svelte'
  import Loader from '../../ui/loader.svelte'
  import SpaceLoader from '../../ui/space-loader.svelte'
  import Section from '../section.svelte'

  let { Story } = defineMeta({
    component: Loader,
    title: 'UI/Loader'
  })

  function getBusyLabels(): string[] {
    let common = commonMessages.get()
    let storage = storageMessages.get()
    return [
      common.loadingData,
      common.migratingDatabase,
      common.waitingConnection,
      common.downloadingData,
      common.signingOut,
      storage.compacting,
      storage.dumping,
      importMessages.get().importing,
      accountsMessages.get().deleting,
      welcomeMessages.get().deleting
    ]
  }

  function getRefreshLabels(): string[] {
    let refresh = refreshMessages.get()
    return [
      refresh.initializingSync,
      refresh.initializingFollows,
      refresh.initializingFeeds
    ]
  }
</script>

<script lang="ts">
  import { useReducedMotion } from '@slowreader/core'
  import { onMount } from 'svelte'

  import Scene from '../scene.svelte'

  let progress = $state<number | undefined>()

  onMount(() => {
    let loaderAnimation = setInterval(() => {
      progress = progress === undefined ? 0.25 : progress + 0.25
      if (progress > 1) {
        progress = undefined
      }
    }, 1000)
    return () => {
      clearInterval(loaderAnimation)
    }
  })
</script>

<Story name="Light" asChild>
  <Section>
    <Loader />
  </Section>
  <Section>
    <Loader value={0.5} />
  </Section>
  <Section>
    <Loader value={progress} />
  </Section>
  <Section height={100} width={100}>
    <Loader />
  </Section>
  <Section width={300}>
    <Loader align="end" />
  </Section>
  <Section>
    <Loader finished />
  </Section>
</Story>

<Story name="Dark" asChild parameters={{ themes: { themeOverride: 'dark' } }}>
  <Section>
    <Loader />
  </Section>
</Story>

<Story name="Tasks" asChild>
  {#each getBusyLabels() as label (label)}
    <Section width={300}>
      <Captioned caption={label} labelled>
        <Loader {label} />
      </Captioned>
    </Section>
  {/each}
  {#each getRefreshLabels() as label (label)}
    <Section stack width={300}>
      <Label>{label}</Label>
      <Loader size="wide" />
    </Section>
  {/each}
  <Section width={300}>
    <SpaceLoader
      label={organizeMessages.get().extractChecking}
      track="robots-check"
    >
      Text under the loader
    </SpaceLoader>
  </Section>
  <Section width={300}>
    <Button loader={accountsMessages.get().sendingCode} size="wide">
      {accountsMessages.get().sendCode}
    </Button>
  </Section>
</Story>

<Story name="Reduced Motion" asChild>
  <Scene
    oninit={() => {
      useReducedMotion.set(true)
    }}
  >
    <Section>
      <Loader />
    </Section>
  </Scene>
</Story>
