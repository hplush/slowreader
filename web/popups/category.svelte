<script lang="ts">
  import {
    mdiFormatListChecks,
    mdiPageLayoutHeaderFooter,
    mdiRss,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    type CategoryPopup,
    commonMessages,
    getPopupId,
    organizeMessages as t
  } from '@slowreader/core'
  import { jumpTo } from 'keyux'

  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Input from '../ui/input.svelte'
  import Popup from '../ui/popup.svelte'
  import Radio from '../ui/radio.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { popup }: { popup: CategoryPopup } = $props()

  let { category, reader } = $derived(popup)

  async function remove(): Promise<void> {
    if (popup.general || !confirm($t.deleteCategoryConform)) return
    let keyboard = document.activeElement?.matches(':focus-visible')
    await popup.remove()
    if (keyboard) jumpTo(window, 'page')
  }
</script>

<Popup
  id={getPopupId(popup.name, popup.param)}
  buttons={[
    !popup.general && {
      color: 'dangerous',
      icon: mdiTrashCanOutline,
      id: 'delete',
      name: $t.deleteCategory,
      onclick: remove
    }
  ]}
>
  <Stack gap="l">
    {#if popup.general}
      <Title>{$category.title}</Title>
    {:else}
      <Input
        label={$commonMessages.categoryName}
        onchange={popup.rename}
        placeholder={$category.title}
        value={$category.title}
      />
    {/if}
    <Stack align="end" row="half-if-fits">
      <Radio
        anchor="reader"
        label={$t.view}
        onchange={popup.changeReader}
        size="wide"
        value={$reader}
        values={[
          ['list', $t.viewList, mdiFormatListChecks],
          ['feed', $t.viewFeed, mdiPageLayoutHeaderFooter]
        ]}
      />
      <Button
        href={getURL({ params: { q: popup.feedsQuery }, route: 'allFeeds' })}
        icon={mdiRss}
        size="wide"
      >
        {$t.showFeeds}
      </Button>
    </Stack>
  </Stack>
</Popup>
