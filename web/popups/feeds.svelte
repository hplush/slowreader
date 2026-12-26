<script lang="ts">
  import { mdiFilterRemoveOutline } from '@mdi/js'
  import {
    type FeedsPopup,
    getPopupId,
    layoutType,
    organizeMessages,
    router,
    allFeedsMessages as t
  } from '@slowreader/core'

  import { getHashWithoutLastPopup } from '../stores/url-router.ts'
  import Announce from '../ui/announce.svelte'
  import Button from '../ui/button.svelte'
  import Popup from '../ui/popup.svelte'
  import Radio from '../ui/radio.svelte'
  import Select from '../ui/select.svelte'
  import Slider from '../ui/slider.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { popup }: { popup: FeedsPopup } = $props()

  let {
    account,
    accounts,
    categories,
    category,
    changes,
    disliked,
    dislikedOutput,
    found,
    lastNewer,
    lastNewerOptions,
    lastOlder,
    lastOlderOptions,
    liked,
    likedOutput,
    reading,
    readings,
    seen,
    seenOutput,
    sort,
    sorts,
    source,
    sources
  } = $derived(popup)
</script>

<Popup id={getPopupId(popup.name, popup.param)}>
  {#snippet header()}
    {#if $changes > 0}
      <Button
        icon={mdiFilterRemoveOutline}
        onclick={popup.reset}
        variant="toolbar"
      >
        {$t.resetFilters}
      </Button>
    {/if}
  {/snippet}
  <Stack gap="l">
    <Title>{$t.sortAndFilter}</Title>
    <Select
      label={$t.sort}
      onchange={value => {
        sort.set(value)
      }}
      value={$sort}
      values={$sorts}
    />
    <Stack row="half-if-fits">
      <Select
        label={$t.category}
        onchange={value => {
          category.set(value)
        }}
        value={$category}
        values={$categories}
      />
      <Radio
        label={$organizeMessages.type}
        onchange={value => {
          reading.set(value)
        }}
        size="wide"
        value={$reading}
        values={$readings}
      />
    </Stack>
    <Stack row="half-if-fits">
      <Select
        label={$t.source}
        onchange={value => {
          source.set(value)
        }}
        value={$source}
        values={$sources}
      />
      {#if $accounts.length > 1}
        <Select
          label={$t.account}
          onchange={value => {
            account.set(value)
          }}
          value={$account}
          values={$accounts}
        />
      {/if}
    </Stack>
    <Slider
      label={$t.liked}
      max={100}
      min={5}
      oninput={value => {
        liked.set(value)
      }}
      output={$likedOutput}
      step={5}
      value={$liked}
    />
    <Slider
      label={$t.disliked}
      max={95}
      min={0}
      oninput={value => {
        disliked.set(value)
      }}
      output={$dislikedOutput}
      step={5}
      value={$disliked}
    />
    <Slider
      label={$t.seen}
      max={9}
      min={0}
      oninput={value => {
        seen.set(value)
      }}
      output={$seenOutput}
      value={$seen}
    />
    <Stack row="half-if-fits">
      <Select
        label={$t.lastNewer}
        onchange={value => {
          lastNewer.set(value)
        }}
        value={$lastNewer}
        values={$lastNewerOptions}
      />
      <Select
        label={$t.lastOlder}
        onchange={value => {
          lastOlder.set(value)
        }}
        value={$lastOlder}
        values={$lastOlderOptions}
      />
    </Stack>
    {#if $layoutType === 'mobile' && $found !== undefined}
      <Button
        href={getHashWithoutLastPopup($router)}
        size="wide"
        variant="main"
      >
        {$t.showFeeds($found)}
      </Button>
    {/if}
  </Stack>
  {#if $found !== undefined}
    <Announce text={$t.found($found)} />
  {/if}
</Popup>
