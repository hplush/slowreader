<script lang="ts">
  import { mdiCheck, mdiContentCopy } from '@mdi/js'
  import { commonMessages as t } from '@slowreader/core'

  import { createClipboard } from '../lib/clipboard.ts'
  import Announce from './announce.svelte'
  import Button, { type ButtonVariant } from './button.svelte'

  let {
    joined,
    onbeforecopy,
    text,
    variant
  }: {
    joined?: 'end'
    onbeforecopy?: () => void
    text: string
    variant: ButtonVariant
  } = $props()

  let { copied, copy } = createClipboard()
</script>

<Button
  color={$copied ? 'success' : undefined}
  icon={$copied ? mdiCheck : mdiContentCopy}
  {joined}
  onclick={() => {
    onbeforecopy?.()
    void copy(text)
  }}
  size="icon"
  {variant}
>
  {$copied ? $t.copied : $t.copyToClipboard}
</Button>
<Announce text={$copied ? $t.copied : ''} />
