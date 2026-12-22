<script lang="ts">
  import {
    pageNames,
    welcomeMessages as t,
    type WelcomePage,
    welcomeTodo,
    wrapperState
  } from '@slowreader/core'

  import { extensionStore } from '../main/extension.ts'
  import { mobileInstall } from '../stores/install.ts'
  import { tabletMedia } from '../stores/media-queries.ts'
  import { getURL } from '../stores/url-router.ts'
  import Page from '../ui/page.svelte'
  import RichText from '../ui/rich-text.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'
  import WelcomeTodo from '../ui/welcome-todo.svelte'

  let { page }: { page: WelcomePage } = $props()
  let { services } = $derived(page)
</script>

<Page padding thin title={$t.pageTitle}>
  <Stack gap="xl">
    <Title>{$t.title}</Title>
    <WelcomeTodo
      extension={$tabletMedia || $wrapperState ? undefined : $extensionStore}
      install={$mobileInstall}
      services={$services}
      todo={$welcomeTodo}
    />
    <RichText
      secondary
      text={$t.reset({ storage: $pageNames.storage })}
      url={getURL('storage')}
    />
  </Stack>
</Page>
