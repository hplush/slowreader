<script lang="ts" module>
  import { defineMeta } from '@storybook/svelte'

  import Button from '../../ui/button.svelte'
  import Section from '../section.svelte'

  let { Story } = defineMeta({
    component: Button,
    title: 'UI/Button'
  })
</script>

<script lang="ts">
  import {
    mdiPlusCircleOutline as icon,
    mdiBookmarkPlusOutline,
    mdiLink
  } from '@mdi/js'
  import { atom } from 'nanostores'

  import Toggle from '../../ui/toggle.svelte'
  import Scene from '../scene.svelte'

  let off = atom(false)
  let on = atom(true)

  function onclick(): void {}
</script>

{#snippet toolbar()}
  <Section
    active="button:nth-child(3)"
    focus="button:nth-child(4)"
    hover="button:nth-child(2)"
    toolbar
  >
    <Button {icon} {onclick} size="icon" variant="toolbar">Base</Button>
    <Button {icon} {onclick} size="icon" variant="toolbar">Hover</Button>
    <Button {icon} {onclick} size="icon" variant="toolbar">Pressed</Button>
    <Button {icon} {onclick} size="icon" variant="toolbar">Focus</Button>
    <Button disabled {icon} {onclick} size="icon" variant="toolbar">
      Disabled
    </Button>
    <Button {icon} loader {onclick} size="icon" variant="toolbar">
      Loading
    </Button>
  </Section>
  <Section
    active="button:nth-child(3)"
    focus="button:nth-child(4)"
    hover="button:nth-child(2)"
    toolbar
  >
    {#each ['Base', 'Hover', 'Pressed', 'Focus'] as state (state)}
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="toolbar"
      >
        Toggled {state}
      </Button>
    {/each}
    <Button
      aria-pressed="true"
      color="dangerous"
      {icon}
      {onclick}
      size="icon"
      variant="toolbar"
    >
      Toggled Dangerous
    </Button>
    <Button aria-pressed="true" {icon} {onclick} size="icon" variant="toolbar">
      Toggled
    </Button>
  </Section>
  <Section active="label:nth-child(3n)" hover="label:nth-child(3n + 2)" toolbar>
    {#each [off, on] as store (store)}
      {#each ['Read later', 'Hover', 'Pressed'] as label (label)}
        <Toggle
          color="accent"
          icon={mdiBookmarkPlusOutline}
          {label}
          size="icon"
          {store}
          variant="toolbar"
        />
      {/each}
    {/each}
  </Section>
  <Section active="button:nth-child(3)" hover="button:nth-child(2)" toolbar>
    <Button color="dangerous" {icon} {onclick} variant="toolbar">Delete</Button>
    <Button color="dangerous" {icon} {onclick} variant="toolbar">Hover</Button>
    <Button color="dangerous" {icon} {onclick} variant="toolbar">Press</Button>
  </Section>
  <Section active="button:nth-child(3)" hover="button:nth-child(2)" toolbar>
    <Button {icon} {onclick} variant="toolbar-main">Follow</Button>
    <Button {icon} {onclick} variant="toolbar-main">Hover</Button>
    <Button {icon} {onclick} variant="toolbar-main">Press</Button>
  </Section>
  <Section active="button:nth-child(3)" hover="button:nth-child(2)" toolbar>
    <Button {icon} {onclick} size="icon" variant="toolbar-plain">Close</Button>
    <Button {icon} {onclick} size="icon" variant="toolbar-plain">Hover</Button>
    <Button {icon} {onclick} size="icon" variant="toolbar-plain">
      Pressed
    </Button>
  </Section>
{/snippet}

<Story name="Light Slow" asChild>
  <Scene>
    <Section
      active="button:nth-child(3)"
      focus="button:nth-child(4)"
      hover="button:nth-child(2)"
    >
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button disabled {icon} {onclick} variant="main">Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button disabled {icon} {onclick} variant="attention">Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button disabled {icon} {onclick} variant="secondary">Disabled</Button>
      <Button
        aria-pressed="true"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled
      </Button>
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Success
      </Button>
      <Button
        aria-pressed="true"
        color="dangerous"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Dangerous
      </Button>
      <Button color="success" {icon} {onclick} variant="secondary">
        Success
      </Button>
      <Button color="success" {icon} {onclick} variant="plain">Success</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)" main>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button disabled {icon} {onclick} variant="secondary">Disabled</Button>
      <Button
        aria-pressed="true"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled
      </Button>
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Success
      </Button>
      <Button
        aria-pressed="true"
        color="dangerous"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Dangerous
      </Button>
      <Button color="success" {icon} {onclick} variant="secondary">
        Success
      </Button>
      <Button color="success" {icon} {onclick} variant="plain">Success</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" disabled {icon} {onclick}>Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button disabled {icon} {onclick} variant="plain">Disabled</Button>
      <Button
        aria-pressed="true"
        color="accent"
        {icon}
        {onclick}
        size="icon"
        variant="plain"
      >
        Toggled Accent
      </Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" disabled {icon} {onclick} variant="plain">
        Disabled
      </Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" disabled {icon} {onclick} variant="plain">
        Disabled
      </Button>
    </Section>
    <Section>
      <Button href="#" icon={mdiLink}>Link</Button>
    </Section>
    <Section>
      <Button href="#">Text only</Button>
    </Section>
    <Section width={300}>
      <Button {icon} {onclick} size="wide">Wide</Button>
    </Section>
    <Section width={228}>
      <Button {icon} {onclick} size="wide">Icon hides to keep one line</Button>
    </Section>
    <Section width={300}>
      <Button {icon} {onclick} size="big" variant="main">Big</Button>
    </Section>
    <Section>
      <Button {icon} {onclick} size="icon">Icon</Button>
    </Section>
    <Section>
      <Button {icon} {onclick} size="pill" variant="secondary">
        Add if you really want
      </Button>
      <Button {icon} {onclick} size="icon-pill" variant="secondary">
        Icon pill
      </Button>
    </Section>
    <Section width={300}>
      <Button {icon} {onclick}>
        The really long text in the short container
        withverybigwordwhichcanbreakthecontainer
      </Button>
    </Section>
    <Section>
      <Button {icon} loader {onclick} variant="main">Main</Button>
      <Button {icon} loader={0.5} {onclick} variant="main">Main</Button>
      <Button href="/disabled" {icon} loader variant="secondary">
        Secondary
      </Button>
      <Button {icon} loader {onclick} size="icon">Icon</Button>
      <Button {icon} loader {onclick} pseudostate="active" variant="secondary">
        Pressed
      </Button>
    </Section>
    <Section>
      <div style="display: flex; width: fit-content;">
        <Button joined="start" {onclick}>Start</Button>
        <Button joined="middle" {onclick}>Middle</Button>
        <Button joined="end" {onclick}>End</Button>
      </div>
    </Section>
    <Section width={300}>
      <div style="display: flex;">
        <Button joined="start" {onclick} size="wide">Delete</Button>
        <Button joined="end" {onclick} size="wide">
          Keep as mine with a long text
        </Button>
      </div>
    </Section>
  </Scene>
</Story>

<Story name="Light Fast" asChild>
  <Scene route="fast">
    <Section
      active="button:nth-child(3)"
      focus="button:nth-child(4)"
      hover="button:nth-child(2)"
    >
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button disabled {icon} {onclick} variant="main">Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button disabled {icon} {onclick} variant="attention">Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button disabled {icon} {onclick} variant="secondary">Disabled</Button>
      <Button
        aria-pressed="true"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled
      </Button>
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Success
      </Button>
      <Button
        aria-pressed="true"
        color="dangerous"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Dangerous
      </Button>
      <Button color="success" {icon} {onclick} variant="secondary">
        Success
      </Button>
      <Button color="success" {icon} {onclick} variant="plain">Success</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)" main>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button disabled {icon} {onclick} variant="secondary">Disabled</Button>
      <Button
        aria-pressed="true"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled
      </Button>
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Success
      </Button>
      <Button
        aria-pressed="true"
        color="dangerous"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Dangerous
      </Button>
      <Button color="success" {icon} {onclick} variant="secondary">
        Success
      </Button>
      <Button color="success" {icon} {onclick} variant="plain">Success</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" disabled {icon} {onclick}>Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button disabled {icon} {onclick} variant="plain">Disabled</Button>
      <Button
        aria-pressed="true"
        color="accent"
        {icon}
        {onclick}
        size="icon"
        variant="plain"
      >
        Toggled Accent
      </Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" disabled {icon} {onclick} variant="plain">
        Disabled
      </Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" disabled {icon} {onclick} variant="plain">
        Disabled
      </Button>
    </Section>
    <Section>
      <Button {icon} loader {onclick} variant="main">Main</Button>
      <Button href="/disabled" {icon} loader variant="secondary">
        Secondary
      </Button>
      <Button {icon} loader {onclick} size="icon">Icon</Button>
    </Section>
    <Section>
      <div style="display: flex; width: fit-content;">
        <Button joined="start" {onclick}>Start</Button>
        <Button joined="middle" {onclick}>Middle</Button>
        <Button joined="end" {onclick}>End</Button>
      </div>
    </Section>
  </Scene>
</Story>

<Story
  name="Dark Slow"
  asChild
  parameters={{ themes: { themeOverride: 'dark' } }}
>
  <Scene>
    <Section
      active="button:nth-child(3)"
      focus="button:nth-child(4)"
      hover="button:nth-child(2)"
    >
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button disabled {icon} {onclick} variant="main">Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button disabled {icon} {onclick} variant="attention">Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button disabled {icon} {onclick} variant="secondary">Disabled</Button>
      <Button
        aria-pressed="true"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled
      </Button>
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Success
      </Button>
      <Button
        aria-pressed="true"
        color="dangerous"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Dangerous
      </Button>
      <Button color="success" {icon} {onclick} variant="secondary">
        Success
      </Button>
      <Button color="success" {icon} {onclick} variant="plain">Success</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)" main>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button disabled {icon} {onclick} variant="secondary">Disabled</Button>
      <Button
        aria-pressed="true"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled
      </Button>
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Success
      </Button>
      <Button
        aria-pressed="true"
        color="dangerous"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Dangerous
      </Button>
      <Button color="success" {icon} {onclick} variant="secondary">
        Success
      </Button>
      <Button color="success" {icon} {onclick} variant="plain">Success</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" disabled {icon} {onclick}>Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button disabled {icon} {onclick} variant="plain">Disabled</Button>
      <Button
        aria-pressed="true"
        color="accent"
        {icon}
        {onclick}
        size="icon"
        variant="plain"
      >
        Toggled Accent
      </Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" disabled {icon} {onclick} variant="plain">
        Disabled
      </Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" disabled {icon} {onclick} variant="plain">
        Disabled
      </Button>
    </Section>
    <Section>
      <Button {icon} loader {onclick} variant="main">Main</Button>
      <Button href="/disabled" {icon} loader variant="secondary">
        Secondary
      </Button>
      <Button {icon} loader {onclick} size="icon">Icon</Button>
    </Section>
    <Section>
      <div style="display: flex; width: fit-content;">
        <Button joined="start" {onclick}>Start</Button>
        <Button joined="middle" {onclick}>Middle</Button>
        <Button joined="end" {onclick}>End</Button>
      </div>
    </Section>
  </Scene>
</Story>

<Story
  name="Dark Fast"
  asChild
  parameters={{ themes: { themeOverride: 'dark' } }}
>
  <Scene route="fast">
    <Section
      active="button:nth-child(3)"
      focus="button:nth-child(4)"
      hover="button:nth-child(2)"
    >
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button {icon} {onclick} variant="main">Main</Button>
      <Button disabled {icon} {onclick} variant="main">Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button {icon} {onclick} variant="attention">Attention</Button>
      <Button disabled {icon} {onclick} variant="attention">Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button disabled {icon} {onclick} variant="secondary">Disabled</Button>
      <Button
        aria-pressed="true"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled
      </Button>
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Success
      </Button>
      <Button
        aria-pressed="true"
        color="dangerous"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Dangerous
      </Button>
      <Button color="success" {icon} {onclick} variant="secondary">
        Success
      </Button>
      <Button color="success" {icon} {onclick} variant="plain">Success</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)" main>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button {icon} {onclick} variant="secondary">Secondary</Button>
      <Button disabled {icon} {onclick} variant="secondary">Disabled</Button>
      <Button
        aria-pressed="true"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled
      </Button>
      <Button
        aria-pressed="true"
        color="success"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Success
      </Button>
      <Button
        aria-pressed="true"
        color="dangerous"
        {icon}
        {onclick}
        size="icon"
        variant="secondary"
      >
        Toggled Dangerous
      </Button>
      <Button color="success" {icon} {onclick} variant="secondary">
        Success
      </Button>
      <Button color="success" {icon} {onclick} variant="plain">Success</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" {icon} {onclick}>Dangerous</Button>
      <Button color="dangerous" disabled {icon} {onclick}>Disabled</Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button {icon} {onclick} variant="plain">Plain</Button>
      <Button disabled {icon} {onclick} variant="plain">Disabled</Button>
      <Button
        aria-pressed="true"
        color="accent"
        {icon}
        {onclick}
        size="icon"
        variant="plain"
      >
        Toggled Accent
      </Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" {icon} {onclick} variant="plain">
        Plain Secondary
      </Button>
      <Button color="secondary" disabled {icon} {onclick} variant="plain">
        Disabled
      </Button>
    </Section>
    <Section active="button:nth-child(3)" hover="button:nth-child(2)">
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" {icon} {onclick} variant="plain">
        Plain Dangerous
      </Button>
      <Button color="dangerous" disabled {icon} {onclick} variant="plain">
        Disabled
      </Button>
    </Section>
    <Section>
      <Button {icon} loader {onclick} variant="main">Main</Button>
      <Button href="/disabled" {icon} loader variant="secondary">
        Secondary
      </Button>
      <Button {icon} loader {onclick} size="icon">Icon</Button>
    </Section>
    <Section>
      <div style="display: flex; width: fit-content;">
        <Button joined="start" {onclick}>Start</Button>
        <Button joined="middle" {onclick}>Middle</Button>
        <Button joined="end" {onclick}>End</Button>
      </div>
    </Section>
  </Scene>
</Story>

<Story
  name="Toolbar Light"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene>
    {@render toolbar()}
  </Scene>
</Story>

<Story
  name="Toolbar Dark"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen', themes: { themeOverride: 'dark' } }}
>
  <Scene>
    {@render toolbar()}
  </Scene>
</Story>
