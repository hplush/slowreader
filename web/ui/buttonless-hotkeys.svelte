<script lang="ts">
  import { paletteMessages as t } from '@slowreader/core'

  import { HOTKEYS } from '../lib/hotkeys.ts'
  import { hotkeysOpened, paletteOpened } from '../stores/keyboard-dialogs.ts'
</script>

<!-- KeyUX can run a hotkey only by a click on some button -->
<button
  aria-keyshortcuts={HOTKEYS.palette}
  hidden
  onclick={() => {
    paletteOpened.set(true)
  }}
  type="button"
>
  {$t.jump}
</button>
<button
  aria-keyshortcuts={HOTKEYS.hotkeys}
  hidden
  onclick={() => {
    let list = document.getElementById('hotkeys-list')
    if (list) {
      // Removing opened popover by store would lose the focus
      list.hidePopover()
    } else {
      hotkeysOpened.set(true)
    }
  }}
  type="button"
>
  {$t.hotkeys}
</button>
