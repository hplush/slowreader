<script lang="ts" module>
  import { benchmarkMessages, busy, commonMessages } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import BusyPage from '../../pages/busy.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: BusyPage,
    title: 'Pages/Busy'
  })
</script>

<Story name="Base" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      busy.set({ label: '' })
    }}
  >
    <BusyPage />
  </Scene>
</Story>

<Story name="Label" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      busy.set({ label: commonMessages.get().creatingDatabase })
    }}
  >
    <BusyPage />
  </Scene>
</Story>

<Story name="Progress" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      busy.set({
        label: benchmarkMessages.get().creatingData,
        progress: 0.72
      })
    }}
  >
    <BusyPage />
  </Scene>
</Story>

<Story name="Blocking" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      busy.set({
        blocking: true,
        label: commonMessages.get().uploadingData,
        progress: 0.4
      })
    }}
  >
    <BusyPage />
  </Scene>
</Story>

<Story name="Long Label" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      busy.set({
        label:
          'Creating benchmark data with a very long description, ' +
          'which should be wrapped to a few lines on any screen',
        progress: 0.72
      })
    }}
  >
    <BusyPage />
  </Scene>
</Story>
