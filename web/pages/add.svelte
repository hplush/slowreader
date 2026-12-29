<script lang="ts">
  import { mdiRss } from '@mdi/js'
  import {
    type AddPage,
    isDemo,
    organizeMessages,
    addMessages as t
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import DemoNote from '../ui/demo-note.svelte'
  import ErrorText from '../ui/error-text.svelte'
  import Error from '../ui/error.svelte'
  import Feeds from '../ui/feeds.svelte'
  import Input from '../ui/input.svelte'
  import Loader from '../ui/loader.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import Page from '../ui/page.svelte'
  import RichText from '../ui/rich-text.svelte'
  import SourceButtons from '../ui/source-buttons.svelte'
  import Stack from '../ui/stack.svelte'

  let { page }: { page: AddPage } = $props()
  let {
    avatars,
    candidates,
    error,
    needAccount,
    noResults,
    opened,
    searching,
    services
  } = $derived(page)
  let { url } = $derived(page.params)

  let hints = $derived(
    Object.fromEntries($candidates.map(i => [i.url, $t[`${i.name}Loader`]]))
  )

  // Menu button opens this page too, but moves the focus to the submenu
  let autofocus = !document.querySelector('.navbar :focus-visible')

  let empty = $derived(!$noResults && !$searching && !$url)

  let gap = $derived.by(() => {
    if ($searching || $error || $noResults || $needAccount) {
      return 'xl' as const
    } else {
      return 'm' as const
    }
  })
</script>

<Page bottom={false} title={[$t.title, $organizeMessages.feedsTitle]}>
  {#if $isDemo}
    <Stack align="center">
      <DemoNote type="add" />
    </Stack>
  {:else}
    <Stack align="center" {gap}>
      <Input
        anchor="add-url"
        aria-controls="add-results"
        {autofocus}
        errorId={$error || $noResults || $needAccount ? 'add-error' : undefined}
        label={$t.urlLabel}
        labelless
        oninput={value => {
          page.inputUrl(value)
        }}
        placeholder={$t.urlLabel}
        value={$url}
      />
      {#if empty}
        <PageIcon path={mdiRss}>
          <Stack align="center" gap="l">
            {$t.searchGuide}
            <Stack align="center">
              {$t.importGuide}
              <SourceButtons justify="center" services={$services} />
            </Stack>
          </Stack>
        </PageIcon>
      {:else if $searching}
        <Loader track="add-search" />
      {:else if $error}
        <Error id="add-error"><ErrorText error={$error} /></Error>
      {:else if $needAccount}
        <Error id="add-error">
          <RichText
            text={$t.needAccount({ service: $t[`${$needAccount}Loader`] })}
            url={getURL({
              params: { service: $needAccount },
              route: 'accounts'
            })}
          />
        </Error>
      {:else if $noResults}
        <Error id="add-error">
          <RichText
            text={$t.noResults}
            url="https://github.com/hplush/slowreader/issues"
          />
        </Error>
      {:else}
        <Feeds
          id="add-results"
          avatars={$avatars}
          current={$opened}
          {hints}
          list={$candidates}
        />
      {/if}
    </Stack>
  {/if}
</Page>
