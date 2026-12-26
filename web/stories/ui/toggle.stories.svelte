<script lang="ts" module>
  import { defineMeta } from '@storybook/svelte'
  import { atom } from 'nanostores'

  import Toggle from '../../ui/toggle.svelte'
  import Section from '../section.svelte'

  let { Story } = defineMeta({
    component: Toggle,
    title: 'UI/Toggle'
  })
</script>

<script lang="ts">
  import { mdiImageOutline as icon } from '@mdi/js'

  let storeOff = atom(false)
  let storeOn = atom(true)
  let otherOn = atom(true)
  let otherOff = atom(false)
</script>

{#snippet toolbar()}
  {#each [storeOff, storeOn] as store (store)}
    <Section
      active="label:nth-child(3)"
      focus="label:nth-child(4) input"
      hover="label:nth-child(2)"
      toolbar
    >
      <Toggle {icon} label="Base" size="icon" {store} variant="toolbar" />
      <Toggle {icon} label="Hover" size="icon" {store} variant="toolbar" />
      <Toggle {icon} label="Pressed" size="icon" {store} variant="toolbar" />
      <Toggle {icon} label="Focus" size="icon" {store} variant="toolbar" />
      <Toggle
        disabled
        {icon}
        label="Disabled"
        size="icon"
        {store}
        variant="toolbar"
      />
      <Toggle
        color="accent"
        {icon}
        label="Accent"
        size="icon"
        {store}
        variant="toolbar"
      />
      <Toggle
        {icon}
        label="Loading"
        loader
        size="icon"
        {store}
        variant="toolbar"
      />
    </Section>
  {/each}
{/snippet}

<Story name="Light" asChild>
  <Section stack width={300}>
    <Toggle {icon} label="Base" store={storeOn} />
    <Toggle label="Icon-less" store={storeOn} />
    <Toggle {icon} label="Off" store={storeOff} />
    <Toggle {icon} label="Icon" size="icon" store={storeOn} />
    <Toggle {icon} label="Icon Off" size="icon" store={storeOff} />
    <Toggle disabled {icon} label="Disabled" size="icon" store={storeOn} />
    <Toggle {icon} label="Loading" loader size="icon" store={storeOn} />
    <Toggle color="accent" {icon} label="Accent" size="icon" store={storeOn} />
    <Toggle
      {icon}
      label="Very-very long label with longlonglongwordthat couldbreakcontainer"
      store={storeOn}
    />
  </Section>
  <Section
    active="label:nth-child(2)"
    focus="label:nth-child(3) input"
    hover="label:first-child"
    stack
    width={300}
  >
    <Toggle {icon} label="Hover" store={otherOn} />
    <Toggle {icon} label="Pressed" store={otherOn} />
    <Toggle {icon} label="Focus" store={otherOn} />
  </Section>
  <Section
    active="label:nth-child(2)"
    focus="label:nth-child(3) input"
    hover="label:first-child"
    stack
    width={300}
  >
    <Toggle {icon} label="Hover" store={otherOff} />
    <Toggle {icon} label="Pressed" store={otherOff} />
    <Toggle {icon} label="Focus" store={otherOff} />
  </Section>
</Story>

<Story name="Dark" asChild parameters={{ themes: { themeOverride: 'dark' } }}>
  <Section stack width={300}>
    <Toggle {icon} label="Base" store={storeOn} />
    <Toggle label="Icon-less" store={storeOn} />
    <Toggle {icon} label="Off" store={storeOff} />
    <Toggle {icon} label="Icon" size="icon" store={storeOn} />
    <Toggle {icon} label="Icon Off" size="icon" store={storeOff} />
    <Toggle disabled {icon} label="Disabled" size="icon" store={storeOn} />
    <Toggle {icon} label="Loading" loader size="icon" store={storeOn} />
    <Toggle color="accent" {icon} label="Accent" size="icon" store={storeOn} />
  </Section>
  <Section
    active="label:nth-child(2)"
    focus="label:nth-child(3) input"
    hover="label:first-child"
    stack
    width={300}
  >
    <Toggle {icon} label="Hover" store={otherOn} />
    <Toggle {icon} label="Pressed" store={otherOn} />
    <Toggle {icon} label="Focus" store={otherOn} />
  </Section>
  <Section
    active="label:nth-child(2)"
    focus="label:nth-child(3) input"
    hover="label:first-child"
    stack
    width={300}
  >
    <Toggle {icon} label="Hover" store={otherOff} />
    <Toggle {icon} label="Pressed" store={otherOff} />
    <Toggle {icon} label="Focus" store={otherOff} />
  </Section>
</Story>

<Story
  name="Toolbar Light"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  {@render toolbar()}
</Story>

<Story
  name="Toolbar Dark"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen', themes: { themeOverride: 'dark' } }}
>
  {@render toolbar()}
</Story>
