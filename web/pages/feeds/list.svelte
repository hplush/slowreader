<script lang="ts">
  import type { ListReader } from '@slowreader/core'

  import PostLinks from '../../ui/post-links.svelte'

  let { label, reader }: { label?: string; reader: ListReader } = $props()
  let { list, moved } = $derived(reader)
</script>

<PostLinks autoread jump {label} list={$list} moved={$moved} />
