<script lang="ts">
  import {
    mdiThumbDown,
    mdiThumbDownOutline,
    mdiThumbUp,
    mdiThumbUpOutline
  } from '@mdi/js'
  import {
    type ReactedPost,
    postMessages as t,
    togglePostReaction
  } from '@slowreader/core'

  import { playHaptic } from '../../wrapper/index.ts'
  import Button, { type ButtonVariant } from '../button.svelte'
  import Stack from '../stack.svelte'

  let {
    liked,
    onreact,
    post,
    variant
  }: {
    liked: boolean | undefined
    onreact?: (liked: boolean | undefined) => void
    post: ReactedPost
    variant?: ButtonVariant
  } = $props()
</script>

<Stack gap="none" row width="auto">
  <Button
    aria-pressed={liked === true}
    color="success"
    icon={liked === true ? mdiThumbUp : mdiThumbUpOutline}
    joined="start"
    onclick={() => {
      playHaptic('reaction')
      togglePostReaction(post, liked, 'like')
      onreact?.(liked === true ? undefined : true)
    }}
    size="icon"
    {variant}
  >
    {$t.like}
  </Button>
  <Button
    aria-pressed={liked === false}
    color="dangerous"
    icon={liked === false ? mdiThumbDown : mdiThumbDownOutline}
    joined="end"
    onclick={() => {
      playHaptic('reaction')
      togglePostReaction(post, liked, 'dislike')
      onreact?.(liked === false ? undefined : false)
    }}
    size="icon"
    {variant}
  >
    {$t.dislike}
  </Button>
</Stack>
