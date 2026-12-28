<script lang="ts">
  import { type ReactedPost, commonMessages as t } from '@slowreader/core'

  import { createShareButton } from '../../lib/post-buttons.ts'
  import Announce from '../announce.svelte'
  import Button from '../button.svelte'

  let {
    joined,
    post,
    url
  }: {
    joined?: 'end' | 'middle' | 'start'
    post?: ReactedPost
    url: string
  } = $props()

  let { copied, share } = createShareButton(
    () => post,
    () => url
  )

  // Long press changes the button to “Copied”. Without $derived Svelte would
  // restart `hold`, and lifting the finger would also open the share dialog.
  let hold = $derived($share.hold?.attach)
</script>

<div class="post-share">
  <Button
    color={$share.color}
    hotkey={$share.hotkey}
    icon={$share.icon}
    {joined}
    onclick={$share.onclick}
    size="icon"
    variant="plain"
    {@attach hold}
  >
    {$share.name}
  </Button>
  <Announce text={$copied ? $t.copied : ''} />
</div>

<style lang="postcss">
  :global {
    .post-share {
      display: flex;
    }
  }
</style>
