<script lang="ts">
  import type { FeedReader } from '@slowreader/core'

  import Feed from '../../ui/feed/index.svelte'

  let {
    feedUrl,
    label,
    reader
  }: {
    feedUrl?: string
    label?: string
    reader: FeedReader
  } = $props()
  let { authors, list, moved, userPostUrl } = $derived(reader)
</script>

<Feed
  authors={$authors}
  autoread
  {feedUrl}
  {label}
  moved={$moved}
  posts={$list}
  userPostUrl={$userPostUrl}
/>
