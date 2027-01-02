<script lang="ts">
  import {
    mdiBookmarkOutline,
    mdiContentPaste,
    mdiPlusCircleOutline
  } from '@mdi/js'
  import {
    type LaterPage,
    layoutType,
    navbarMessages as navbar,
    router,
    laterMessages as t
  } from '@slowreader/core'
  import { onMount } from 'svelte'

  import { startByArrow } from '../lib/start-by-arrow.ts'
  import { getPopupLink } from '../stores/url-router.ts'
  import Announce from '../ui/announce.svelte'
  import Button from '../ui/button.svelte'
  import ErrorText from '../ui/error-text.svelte'
  import Error from '../ui/error.svelte'
  import Feed from '../ui/feed/index.svelte'
  import Loader from '../ui/loader.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import Page from '../ui/page.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { page }: { page: LaterPage } = $props()
  let {
    added,
    adding,
    already,
    authors,
    failure,
    loading,
    pasteable,
    posts,
    userPostUrl
  } = $derived(page)

  onMount(() => startByArrow(() => $posts.length > 0))
</script>

<Page busy={$loading} title={[$t.title, $navbar.slow]}>
  <Stack height="stretch">
    <Stack align="center" justify="space-between" row wrap>
      <Title>{$t.title}</Title>
      <Stack gap="none" row width="auto">
        <Button
          {...getPopupLink($router, 'later', '1')}
          icon={mdiPlusCircleOutline}
          joined={$pasteable ? 'start' : undefined}
          size={$layoutType === 'mobile' ? 'icon' : 'inline'}
        >
          {$t.add}
        </Button>
        {#if $pasteable}
          <Button
            icon={mdiContentPaste}
            joined="end"
            loader={$adding}
            onclick={page.addFromClipboard}
            size={$layoutType === 'mobile' ? 'icon' : 'inline'}
          >
            {$t.paste}
          </Button>
        {/if}
      </Stack>
    </Stack>
    {#if $failure || $already}
      <Error align="end">
        {#if $failure}<ErrorText error={$failure} />{:else}{$t.already}{/if}
      </Error>
    {/if}
    <Announce text={$added ? $t.saved : ''} />
    {#if $loading}
      <Stack height="stretch" justify="center">
        <Loader track="later" />
      </Stack>
    {:else if $posts.length === 0}
      <Stack align="center">
        <PageIcon path={mdiBookmarkOutline}>{$t.empty}</PageIcon>
      </Stack>
    {:else}
      <Feed
        authors={$authors}
        label={$t.title}
        posts={$posts}
        userPostUrl={$userPostUrl}
      />
    {/if}
  </Stack>
</Page>
