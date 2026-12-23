<script lang="ts" module>
  import { defineMeta } from '@storybook/svelte'

  import Output from '../../ui/output.svelte'
  import Version from '../../ui/version.svelte'
  import { keepCopied } from '../environment.ts'
  import Section from '../section.svelte'

  let { Story } = defineMeta({
    component: Output,
    title: 'UI/Output'
  })
</script>

<script lang="ts">
  import type { StoryContext } from 'storybook/internal/types'

  async function copy({ canvas, userEvent }: StoryContext): Promise<void> {
    await keepCopied(canvas, () => {
      return userEvent.setup({}).click(canvas.getAllByRole('button')[3]!)
    })
  }
</script>

<Story name="Light" asChild play={copy}>
  <Section stack width={200}>
    <Output label="Base" value="test" />
    <Output font="normal" label="Normal" value="Feed title" />
    <Output hiddenLabel label="Hidden label" value="test" />
    <Output hint="Atom" label="Hinted" value="https://example.com/" />
    <Output label="Copied" value="test" />
    <Output label="Formatted" value="0.20261027.1">
      <Version value="0.20261027.1" />
    </Output>
    <Output
      label="Multiline"
      multiline
      value={'[{"state":"connecting"},\n{"state":"ready"}]'}
    />
    <Output
      label="Rows"
      multiline
      rows={3}
      value={'Error: Database disk image is malformed\n1\n2\n3\n4'}
    />
  </Section>
</Story>

<Story
  name="Dark"
  asChild
  parameters={{ themes: { themeOverride: 'dark' } }}
  play={copy}
>
  <Section stack width={200}>
    <Output label="Base" value="test" />
    <Output font="normal" label="Normal" value="Feed title" />
    <Output hiddenLabel label="Hidden label" value="test" />
    <Output hint="Atom" label="Hinted" value="https://example.com/" />
    <Output label="Copied" value="test" />
    <Output label="Formatted" value="0.20261027.1">
      <Version value="0.20261027.1" />
    </Output>
    <Output
      label="Multiline"
      multiline
      value={'[{"state":"connecting"},\n{"state":"ready"}]'}
    />
    <Output
      label="Rows"
      multiline
      rows={3}
      value={'Error: Database disk image is malformed\n1\n2\n3\n4'}
    />
  </Section>
</Story>
