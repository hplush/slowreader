<script lang="ts">
  import { type ReactedPost, postMessages as t } from '@slowreader/core'

  import { getLikeButtons } from '../../lib/post-buttons.ts'
  import Button from '../button.svelte'
  import Stack from '../stack.svelte'

  let {
    liked,
    onreact,
    post
  }: {
    liked: boolean | undefined
    onreact: (liked: boolean | undefined) => void
    post: ReactedPost
  } = $props()
</script>

<Stack gap="none" row width="auto">
  {#each getLikeButtons($t, post, liked, onreact) as button, index (button.id)}
    <Button
      aria-pressed={button.pressed}
      color={button.color}
      hotkey={button.hotkey}
      icon={button.icon}
      joined={index === 0 ? 'start' : 'end'}
      onclick={button.onclick}
      size="icon"
      variant="plain"
    >
      {button.name}
    </Button>
  {/each}
</Stack>
