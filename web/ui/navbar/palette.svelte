<script lang="ts">
  import { mdiMagnify } from '@mdi/js'
  import { paletteMessages as t } from '@slowreader/core'

  import { getHint, HOTKEYS } from '../../lib/hotkeys.ts'
  import { paletteOpened } from '../../stores/keyboard-dialogs.ts'
  import Button from '../button.svelte'
</script>

<div class="navbar-palette">
  <Button
    aria-haspopup="dialog"
    aria-label={`${$t.jump} ${getHint(HOTKEYS.palette)}`}
    color="secondary"
    icon={mdiMagnify}
    onclick={() => {
      paletteOpened.set(true)
    }}
    size="pill"
    title={$t.jump}
    variant="plain"
  >
    {getHint(HOTKEYS.palette)}
  </Button>
</div>

<style>
  :global {
    .navbar-palette {
      padding-inline: 0.375rem;
      margin-inline-start: auto;
    }
  }
</style>
