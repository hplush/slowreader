<script lang="ts" module>
  import { defineMeta } from '@storybook/svelte'

  import PopupButton from '../../ui/popup-button.svelte'
  import Section from '../section.svelte'

  let { Story } = defineMeta({
    component: PopupButton,
    title: 'UI/Popup Button'
  })
</script>

<script lang="ts">
  import { mdiPlusCircleOutline as icon } from '@mdi/js'

  import Scene from '../scene.svelte'

  function onclick(): void {}
</script>

{#snippet states()}
  <Section
    active="button:nth-child(3)"
    focus="button:nth-child(4)"
    hover="button:nth-child(2)"
    toolbar
  >
    {#each ['Base', 'Hover', 'Pressed', 'Focus'] as state (state)}
      <PopupButton {icon} iconOnly id={state} name={state} {onclick} />
    {/each}
    <PopupButton
      disabled
      {icon}
      iconOnly
      id="disabled"
      name="Disabled"
      {onclick}
    />
    <PopupButton {icon} iconOnly id="loading" loader name="Loading" {onclick} />
  </Section>
  {#each
    [undefined, 'accent', 'success', 'dangerous'] as const as color (color)
  }
    <Section
      active="button:nth-child(3)"
      focus="button:nth-child(4)"
      hover="button:nth-child(2)"
      toolbar
    >
      {#each ['Base', 'Hover', 'Pressed', 'Focus'] as state (state)}
        <PopupButton
          {color}
          {icon}
          iconOnly
          id={state}
          name={`Toggled ${state}`}
          {onclick}
          pressed
        />
      {/each}
    </Section>
  {/each}
  <Section toolbar>
    <div style="display: flex;">
      <PopupButton
        color="success"
        {icon}
        iconOnly
        id="start"
        joined="start"
        name="Start"
        {onclick}
        pressed
      />
      <PopupButton
        color="dangerous"
        {icon}
        iconOnly
        id="end"
        joined="end"
        name="End"
        {onclick}
        pressed={false}
      />
    </div>
  </Section>
  <Section hints toolbar>
    <PopupButton hotkey="r" {icon} iconOnly id="hotkey" name="R" {onclick} />
    <PopupButton hotkey="l" {icon} id="hotkey-text" name="Text" {onclick} />
  </Section>
  <Section active="button:nth-child(3)" hover="button:nth-child(2)" toolbar>
    {#each ['Delete', 'Hover', 'Press'] as name (name)}
      <PopupButton color="dangerous" {icon} id={name} {name} {onclick} />
    {/each}
  </Section>
  <Section active="button:nth-child(3)" hover="button:nth-child(2)" toolbar>
    {#each ['Follow', 'Hover', 'Press'] as name (name)}
      <PopupButton {icon} id={name} {name} {onclick} variant="main" />
    {/each}
  </Section>
  <Section active="button:nth-child(3)" hover="button:nth-child(2)" toolbar>
    {#each ['Close', 'Hover', 'Pressed'] as name (name)}
      <PopupButton {icon} iconOnly id={name} {name} {onclick} variant="plain" />
    {/each}
  </Section>
{/snippet}

<Story
  name="Light"
  asChild
  globals={{ viewport: { value: 'desktop' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene>
    {@render states()}
  </Scene>
</Story>

<Story
  name="Dark"
  asChild
  globals={{ viewport: { value: 'desktop' } }}
  parameters={{ layout: 'fullscreen', themes: { themeOverride: 'dark' } }}
>
  <Scene>
    {@render states()}
  </Scene>
</Story>

<Story
  name="Light Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene>
    {@render states()}
  </Scene>
</Story>

<Story
  name="Dark Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen', themes: { themeOverride: 'dark' } }}
>
  <Scene>
    {@render states()}
  </Scene>
</Story>
