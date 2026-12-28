<script lang="ts" module>
  import { defineMeta } from '@storybook/svelte'

  import HotkeysList from '../../ui/hotkeys-list.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: HotkeysList,
    title: 'UI/HotkeysList'
  })
</script>

<Story name="Base" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene>
    <HotkeysList />
  </Scene>
</Story>
