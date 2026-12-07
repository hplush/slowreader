<script lang="ts">
  import { mdiBookmarkCheck, mdiUndo } from '@mdi/js'
  import { returnFromLaterById, laterMessages as t } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from './button.svelte'
  import Icon from './icon.svelte'

  let {
    focus,
    id,
    onundo,
    read
  }: {
    focus?: () => boolean
    id: string
    onundo?: () => void
    read: boolean
  } = $props()

  let [before, after] = $derived($t.moved({ section: '\0' }).split('\0'))
  let undoing = $state(false)

  async function undo(): Promise<void> {
    onundo?.()
    undoing = true
    try {
      await returnFromLaterById(id, read)
    } finally {
      undoing = false
    }
  }
</script>

<div class="later-mark">
  <p id={`later-mark-${id}`} class="later-mark_text">
    <Icon path={mdiBookmarkCheck} />
    <span>
      {before}<a class="later-mark_link" href={getURL('later')}>{$t.title}</a
      >{after}
    </span>
  </p>
  <Button
    {@attach (button: HTMLElement) => {
      if (focus?.()) button.focus()
    }}
    aria-describedby={`later-mark-${id}`}
    icon={mdiUndo}
    loader={undoing}
    onclick={undo}
    variant="plain"
  >
    {$t.undo}
  </Button>
</div>

<style lang="postcss">
  :global {
    .later-mark {
      display: flex;
      flex-wrap: wrap;
      gap: 0 0.75rem;
      align-items: center;
      justify-content: center;
    }

    .later-mark_text {
      display: flex;
      gap: 0.375rem;
      align-items: center;
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }

    .later-mark_link {
      color: currentcolor;
      border-radius: var(--base-radius);

      &:hover,
      &:focus-visible,
      &:active {
        text-decoration: none;
      }
    }
  }
</style>
