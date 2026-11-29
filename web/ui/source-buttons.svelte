<script lang="ts">
  import { mdiRss, mdiSend } from '@mdi/js'
  import {
    type AccountService,
    addMessages,
    welcomeMessages
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from './button.svelte'
  import brandBluesky from './icons/bluesky.svg?path'
  import brandMastodon from './icons/mastodon.svg?path'
  import Stack from './stack.svelte'

  let {
    justify = 'start',
    services
  }: { justify?: 'center' | 'start'; services: readonly AccountService[] } =
    $props()
</script>

<Stack gap="m" {justify} row wrap>
  {#if services.includes('bluesky')}
    <Button
      href={getURL({ params: { service: 'bluesky' }, route: 'accounts' })}
      icon={brandBluesky}
    >
      {$addMessages.blueskyLoader}
    </Button>
  {/if}
  {#if services.includes('telegram')}
    <Button
      href={getURL({ params: { service: 'telegram' }, route: 'accounts' })}
      icon={mdiSend}
    >
      {$addMessages.telegramLoader}
    </Button>
  {/if}
  {#if services.includes('mastodon')}
    <Button
      href={getURL({ params: { service: 'mastodon' }, route: 'accounts' })}
      icon={brandMastodon}
    >
      {$addMessages.mastodonLoader}
    </Button>
  {/if}
  <Button href={getURL('import')} icon={mdiRss}>
    {$welcomeMessages.openImport}
  </Button>
</Stack>
