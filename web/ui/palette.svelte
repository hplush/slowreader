<script lang="ts">
  import {
    mdiArrowDown,
    mdiCheckboxMultipleMarkedOutline,
    mdiContentPaste,
    mdiFire,
    mdiFood,
    mdiKeyboardOutline,
    mdiRefresh
  } from '@mdi/js'
  import {
    createPalette,
    getPopupId,
    aboutMessages,
    commonMessages,
    type PaletteRow,
    router,
    paletteMessages as t
  } from '@slowreader/core'
  import { jumpTo } from 'keyux'
  import { computed } from 'nanostores'

  import { HOTKEYS } from '../lib/hotkeys.ts'
  import { PAGE_ICONS } from '../lib/page-icons.ts'
  import { clientUpdate, updateClient } from '../stores/client-update.ts'
  import { hotkeysOpened, paletteOpened } from '../stores/keyboard-dialogs.ts'
  import FeedAvatar from './feed-avatar.svelte'
  import Hotkey from './hotkey.svelte'
  import Icon from './icon.svelte'

  let palette = createPalette(
    computed([aboutMessages, t, clientUpdate], (about, messages, update) => [
      ...(update === 'available'
        ? [{ id: 'update', run: updateClient, title: about.update }]
        : []),
      {
        id: 'hotkeys',
        run() {
          hotkeysOpened.set(true)
        },
        title: messages.hotkeys
      }
    ])
  )
  let { actions, found, query, recent } = palette

  const ICONS: Record<string, string> = {
    ...PAGE_ICONS,
    fast: mdiFood,
    hotkeys: mdiKeyboardOutline,
    nextFeed: mdiArrowDown,
    paste: mdiContentPaste,
    readPage: mdiCheckboxMultipleMarkedOutline,
    refresh: mdiRefresh,
    slow: mdiFire,
    update: mdiRefresh
  }

  let dialog: HTMLDialogElement
  let id = $props.id()

  let groups = $derived(
    $query.trim() === ''
      ? [
          { rows: $recent, title: $t.recent },
          { rows: $actions, title: $t.actions }
        ].filter(group => group.rows.length > 0)
      : [{ rows: $found, title: undefined }]
  )
  let rows = $derived(groups.flatMap(group => group.rows))

  let picked = $state(0)
  let selected = $derived(rows[Math.min(picked, rows.length - 1)])

  async function choose(row: PaletteRow): Promise<void> {
    dialog.close()
    await palette.run(row)
    if (row.opens) {
      let popup = router.get().popups.at(-1)
      jumpTo(window, popup ? getPopupId(popup.popup, popup.param) : 'page')
    }
  }

  function onkeydown(event: KeyboardEvent): void {
    event.stopPropagation()
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK') {
      event.preventDefault()
      dialog.close()
      return
    }
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      let step = event.key === 'ArrowDown' ? 1 : -1
      picked = (rows.indexOf(selected!) + step + rows.length) % rows.length
      document
        .getElementById(`${id}-${rows[picked]?.id}`)
        ?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (selected) void choose(selected)
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<dialog
  bind:this={dialog}
  class="palette"
  {@attach node => {
    node.showModal()
  }}
  aria-label={$t.jump}
  onclick={event => {
    if (event.target === dialog) dialog.close()
  }}
  onclose={() => {
    paletteOpened.set(false)
  }}
  {onkeydown}
>
  <div class="palette_content">
    <textarea
      class="palette_field"
      aria-activedescendant={selected ? `${id}-${selected.id}` : null}
      aria-autocomplete="list"
      aria-controls={`${id}-list`}
      aria-expanded="true"
      aria-label={$t.jump}
      autocomplete="off"
      oninput={event => {
        query.set(event.currentTarget.value)
        picked = 0
      }}
      placeholder={$t.jump}
      role="combobox"
      rows={1}
      spellcheck="false"
    ></textarea>
    <div
      id={`${id}-list`}
      class="palette_list"
      aria-label={$t.jump}
      role="listbox"
    >
      {#each groups as group (group.title)}
        <div aria-label={group.title} role="group">
          {#if group.title}
            <div class="palette_title" aria-hidden="true">{group.title}</div>
          {/if}
          {#each group.rows as row (row.id)}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <div
              id={`${id}-${row.id}`}
              class="palette_row"
              aria-selected={row === selected}
              onclick={() => {
                void choose(row)
              }}
              onpointermove={() => {
                picked = rows.indexOf(row)
              }}
              role="option"
              tabindex={-1}
            >
              {#if row.feed}
                <FeedAvatar
                  avatar={row.feed.avatar}
                  feedId={row.feed.id}
                  round={row.feed.round}
                />
              {:else}
                <Icon path={ICONS[row.id] ?? PAGE_ICONS.categories} />
              {/if}
              <span class="palette_name">{row.title}</span>
              {#if row.reading}
                <span class="palette_reading">
                  {$commonMessages[row.reading]}
                </span>
              {:else if $actions.includes(row) && row.id in HOTKEYS}
                <Hotkey hotkey={HOTKEYS[row.id as keyof typeof HOTKEYS]} />
              {/if}
            </div>
          {/each}
        </div>
      {/each}
    </div>
    <div class="palette_empty" role="status">
      {rows.length === 0 ? $t.empty : ''}
    </div>
  </div>
</dialog>

<style lang="postcss">
  :global {
    .palette {
      width: min(
        var(--max-content-width),
        calc(100vw - 2 * var(--page-padding))
      );
      max-width: none;
      max-height: min(32rem, 80dvh);
      margin: max(10dvh, var(--safe-top)) auto auto auto;
      overflow: visible;
      background: none;

      &::backdrop {
        background: var(--palette-backdrop);
      }
    }

    .palette_content {
      @mixin background var(--main-land-color);

      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      max-height: inherit;
      overflow: hidden;
      border-radius: calc(var(--base-radius) + 0.375rem);
      box-shadow: var(--popup-shadow);
    }

    .palette_field {
      box-sizing: border-box;
      field-sizing: content;
      width: stretch;
      max-height: 30dvh;
      padding: 0.5rem var(--control-padding);
      margin: 0.375rem;
      resize: none;
      background: --tune-background(--field);
      border: none;
      border-radius: var(--base-radius);
      box-shadow: var(--field-shadow);

      &::placeholder {
        color: var(--secondary-text-color);
      }

      &:focus-visible {
        outline: none;
      }
    }

    .palette_list {
      flex-shrink: 1;
      padding-inline: 0.375rem;
      padding-bottom: 0.375rem;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .palette_title {
      padding-block: 0.375rem 0.125rem;
      padding-inline: 0.625rem;
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }

    .palette_row {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      min-height: var(--control-height);
      padding-inline: 0.625rem;
      cursor: pointer;
      user-select: none;
      border-radius: var(--base-radius);

      &[aria-selected='true'] {
        background: --tune-background(--current);
        box-shadow: var(--current-shadow);
      }
    }

    .palette_name {
      flex: 1 1 0;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .palette_reading {
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }

    .palette_empty:not(:empty) {
      padding-inline: 1rem;
      padding-bottom: 0.75rem;
      color: var(--secondary-text-color);
    }
  }
</style>
