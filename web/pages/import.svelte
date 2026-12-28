<script lang="ts">
  import {
    mdiBriefcaseDownloadOutline,
    mdiCheckCircleOutline,
    mdiUpload
  } from '@mdi/js'
  import {
    type ImportPage,
    isDemo,
    organizeMessages,
    importMessages as t
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import DemoNote from '../ui/demo-note.svelte'
  import ErrorList from '../ui/error-list.svelte'
  import Error from '../ui/error.svelte'
  import File from '../ui/file.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import Page from '../ui/page.svelte'
  import RichText from '../ui/rich-text.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { page }: { page: ImportPage } = $props()
  let { done, feedErrors, fileError, importFile } = $derived(page)
</script>

<Page padding thin title={[$t.title, $organizeMessages.feedsTitle]}>
  <Stack align="center" gap="xxl">
    {#if $isDemo}
      <DemoNote type="add" />
    {/if}
    {#if typeof $done === 'number'}
      <PageIcon path={mdiCheckCircleOutline}>
        <Stack align="center" gap="l">
          <Title center>
            {$t.feedsAdded($done)}
          </Title>
          <Button href={getURL('categories')} size="big">
            {$t.goToFeeds}
          </Button>
        </Stack>
      </PageIcon>
    {:else}
      <Stack align="center" gap="l">
        <PageIcon path={mdiBriefcaseDownloadOutline} />
        <Stack gap="l">
          <RichText text={$t.description} url={getURL('export')} />
          <File
            accept=".opml,.json,.xml"
            icon={mdiUpload}
            onchange={e => {
              let file = e.currentTarget.files?.[0]
              if (file) importFile(file)
              e.currentTarget.value = ''
            }}
            size="big"
            variant="main"
          >
            {$isDemo ? $t.demoSubmit : $t.submit}
          </File>

          {#if $fileError}
            <Error>
              {$t[`${$fileError}Error`]}
            </Error>
          {/if}
        </Stack>
      </Stack>
    {/if}

    {#if $feedErrors.length > 0}
      <Stack gap="m">
        <Title>{$t.loadError}</Title>
        <ErrorList
          list={$feedErrors.map(([url, error]) => ({
            errorText: $t[`${error}Error`],
            link: { href: url },
            title: url
          }))}
        />
      </Stack>
    {/if}
  </Stack>
</Page>
