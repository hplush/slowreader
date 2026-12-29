<script lang="ts" module>
  import {
    customPostFont,
    postFont,
    postLineHeight,
    textSize
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import InterfacePage from '../../pages/interface.svelte'
  import { systemReducedMotion } from '../../stores/media-queries.ts'
  import { hasHaptics } from '../../wrapper/index.ts'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: InterfacePage,
    title: 'Pages/Interface'
  })
</script>

<Story name="Base" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      // @ts-expect-error Hack for tests
      systemReducedMotion.set(false)
    }}
    route="interface"
  >
    <InterfacePage />
  </Scene>
</Story>

<Story
  name="Mobile, Reduced Motion, Haptics & Own Font"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    oninit={() => {
      // @ts-expect-error Hack for tests
      systemReducedMotion.set(true)
      hasHaptics.set(true)
      textSize.set(150)
      postFont.set('custom')
      postLineHeight.set('relaxed')
      customPostFont.set('Comic Sans MS')
    }}
    route="interface"
  >
    <InterfacePage />
  </Scene>
</Story>
