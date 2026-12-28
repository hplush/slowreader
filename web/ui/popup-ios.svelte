<script lang="ts">
  import {
    layoutType,
    popupsStatus,
    navbarMessages as t
  } from '@slowreader/core'
  import { onDestroy } from 'svelte'

  import { drawIosIcon, setIosToolbar } from '../wrapper/ios.ts'
  import type { PopupButtonProps } from './popup-button.svelte'

  let {
    buttons
  }: { buttons: ([PopupButtonProps, PopupButtonProps] | PopupButtonProps)[] } =
    $props()

  let links: Record<string, HTMLAnchorElement> = {}

  function onpress(id: string, hold: boolean): void {
    let button = buttons.flat().find(i => i.id === id)
    if (!button || button.disabled || button.loader) return
    if (hold) {
      button.hold?.onclick()
    } else if (button.onclick) {
      button.onclick()
    } else {
      links[id]!.click()
    }
  }

  $effect(() => {
    if ($popupsStatus.fullscreen) {
      setIosToolbar({ visible: false })
    } else {
      setIosToolbar(
        {
          backName: $t.back,
          buttons: buttons.flatMap((item, index) => {
            return [item].flat().map(button => ({
              color: button.color,
              disabled: !!button.disabled || !!button.loader,
              group: index === 0 ? 0 : 1,
              hideFirst: !!button.hideFirst,
              holdName: button.hold?.name,
              id: button.id,
              loading: !!button.loader,
              name: button.name,
              pngBase64: drawIosIcon(button.icon),
              pressed: !!button.pressed
            }))
          }),
          moreName: $t.more,
          visible: true,
          wholeScreen: $layoutType === 'mobile'
        },
        onpress
      )
    }
  })

  onDestroy(() => {
    setIosToolbar({ visible: false })
  })
</script>

<!-- Opening needs a click event: by it the post counts the reading
  and links to other sites go to the app -->
{#each buttons.flat() as button (button.id)}
  {#if button.href}
    <a
      bind:this={links[button.id]}
      hidden
      href={button.href}
      target={button['aria-controls'] ? undefined : '_blank'}
    >
      {button.name}
    </a>
  {/if}
{/each}
