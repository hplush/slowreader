<script lang="ts">
  import {
    feedsMessages,
    layoutType,
    navbarMessages,
    organizeMessages,
    paletteMessages as t
  } from '@slowreader/core'

  import { HOTKEYS } from '../lib/hotkeys.ts'
  import { hotkeysOpened } from '../stores/keyboard-dialogs.ts'
  import Hotkey from './hotkey.svelte'

  let groups = $derived([
    {
      rows: [
        { keys: [HOTKEYS.palette], name: $t.jump },
        { keys: [HOTKEYS.previousFeed, HOTKEYS.nextFeed], name: $t.nearFeed },
        { keys: [HOTKEYS.readPage], name: $feedsMessages.readPageAndNext },
        { keys: [HOTKEYS.refresh], name: $navbarMessages.refresh },
        { keys: [HOTKEYS.feed], name: $t.feed },
        { keys: [HOTKEYS.feedSettings], name: $t.feedSettings },
        { keys: [HOTKEYS.feedStats], name: $t.feedStats },
        { keys: [HOTKEYS.slow], name: $navbarMessages.slow },
        { keys: [HOTKEYS.fast], name: $navbarMessages.fast },
        { keys: [HOTKEYS.menu], name: $navbarMessages.menu },
        ...($layoutType === 'desktop'
          ? [{ keys: ['arrowleft', 'arrowright'], name: $t.columns }]
          : []),
        { keys: [HOTKEYS.hotkeys], name: $t.hotkeys }
      ],
      title: $t.everywhere
    },
    {
      rows: [
        { keys: [HOTKEYS.hideFeeds, HOTKEYS.showFeeds], name: $t.hideFeeds }
      ],
      title: $t.onCategory
    },
    {
      rows: [
        { keys: [HOTKEYS.editCategory], name: $organizeMessages.editCategory }
      ],
      title: $t.onCategories
    },
    {
      rows: [
        { keys: ['enter'], name: $t.openPost },
        { keys: [HOTKEYS.photo], name: $t.photo },
        { keys: [HOTKEYS.like, HOTKEYS.dislike], name: $t.like },
        { keys: [HOTKEYS.read], name: $t.read },
        { keys: [HOTKEYS.later], name: $t.later },
        { keys: [HOTKEYS.share], name: $t.share },
        { keys: [HOTKEYS.open], name: $t.openSite }
      ],
      title: $t.onPost
    }
  ])
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog
  id="hotkeys-list"
  class="hotkeys-list"
  {@attach node => {
    node.showPopover()
  }}
  aria-label={$t.hotkeys}
  autofocus
  onkeydown={event => {
    // KeyUX must not move the focus, since popover returns it back by itself
    if (event.key === 'Escape') event.stopPropagation()
  }}
  ontoggle={event => {
    if (event.newState === 'closed') hotkeysOpened.set(false)
  }}
  popover="auto"
  tabindex="-1"
>
  {#each groups as group (group.title)}
    <h2 class="hotkeys-list_title">{group.title}</h2>
    <dl class="hotkeys-list_group">
      {#each group.rows as row (row.name)}
        <div class="hotkeys-list_row">
          <dt class="hotkeys-list_keys">
            {#each row.keys as key (key)}
              <Hotkey hotkey={key} />
            {/each}
          </dt>
          <dd class="hotkeys-list_name">{row.name}</dd>
        </div>
      {/each}
    </dl>
  {/each}
</dialog>

<style lang="postcss">
  :global {
    .hotkeys-list {
      @mixin background var(--main-land-color);

      position: fixed;
      inset: auto auto calc(2.25rem + var(--safe-bottom))
        calc(0.375rem + var(--safe-left));
      box-sizing: border-box;
      width: max-content;
      min-width: 15.25rem;
      max-width: calc(100vw - 0.75rem);
      max-height: calc(100dvh - 4rem);
      padding: 0.5rem 0.75rem;
      margin: 0;
      overflow-y: auto;
      color: var(--text-color);
      border: none;
      border-radius: var(--base-radius);
      box-shadow: var(--popup-shadow);

      @media (--no-desktop) {
        bottom: var(--bottom-panel-height);
      }
    }

    .hotkeys-list_title {
      padding-block: 0.25rem 0.125rem;
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }

    .hotkeys-list_group {
      margin-block: 0 0.5rem;
    }

    .hotkeys-list_row {
      display: flex;
      flex-direction: row-reverse;
      gap: 1.5rem;
      align-items: center;
      justify-content: space-between;
      min-height: 1.75rem;
    }

    .hotkeys-list_keys {
      display: flex;
      flex-shrink: 0;
      gap: 0.25rem;
    }

    .hotkeys-list_name {
      flex-shrink: 1;
      font: var(--text-font);
    }
  }
</style>
