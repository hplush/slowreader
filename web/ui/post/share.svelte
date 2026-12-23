<script lang="ts">
  import { mdiCheck, mdiContentCopy, mdiShareVariantOutline } from '@mdi/js'
  import {
    commonMessages,
    type ReactedPost,
    postMessages as t,
    trackInterest
  } from '@slowreader/core'

  import { createClipboard } from '../../lib/clipboard.ts'
  import { longPress } from '../../lib/long-press.ts'
  import { canShare, shareUrl } from '../../lib/share.ts'
  import Announce from '../announce.svelte'
  import Button, { type ButtonVariant } from '../button.svelte'

  let {
    joined,
    post,
    url,
    variant
  }: {
    joined?: 'end' | 'middle' | 'start'
    post?: ReactedPost
    url: string
    variant?: ButtonVariant
  } = $props()

  let { copied, copy } = createClipboard()

  let copyOnHold = longPress(
    () => {
      if (post) trackInterest(post, 'share')
      copy(url)
    },
    () => {
      if (!$copied) copy(url)
    }
  )
</script>

<div class="post-share">
  {#if $canShare}
    <Button
      color={$copied ? 'success' : undefined}
      icon={$copied ? mdiContentCopy : mdiShareVariantOutline}
      {joined}
      onclick={() => {
        if (post) trackInterest(post, 'share')
        shareUrl(url)
      }}
      size="icon"
      {variant}
      {@attach copyOnHold}
    >
      {$copied ? $commonMessages.copied : $t.share}
    </Button>
  {:else}
    <Button
      color={$copied ? 'success' : undefined}
      icon={$copied ? mdiCheck : mdiContentCopy}
      {joined}
      onclick={() => {
        if (post) trackInterest(post, 'share')
        copy(url)
      }}
      size="icon"
      {variant}
    >
      {$copied ? $commonMessages.copied : $t.copyUrl}
    </Button>
  {/if}
  <Announce text={$copied ? $commonMessages.copied : ''} />
</div>

<style lang="postcss">
  :global {
    .post-share {
      display: flex;
    }
  }
</style>
