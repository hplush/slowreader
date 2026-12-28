<script lang="ts">
  import {
    getPostPopupParam,
    getPostTitle,
    isOpenedPost,
    openedPost,
    type ReaderPost
  } from '@slowreader/core'

  import { getPopupLink } from '../stores/url-router.ts'
  import LaterMark from './later-mark.svelte'
  import Links from './links.svelte'

  let {
    autoread,
    jump,
    label,
    list,
    moved
  }: {
    autoread?: boolean
    jump?: boolean
    label?: string
    list: readonly ReaderPost[]
    moved?: ReadonlySet<string>
  } = $props()

  let links = $derived(
    list.map(post => {
      if (moved?.has(post.id)) {
        return { id: post.id, item: post, note: true as const }
      }
      let param = getPostPopupParam(post, autoread)
      return {
        ...getPopupLink(undefined, 'post', param),
        id: post.id,
        item: post,
        variant: post.read ? ('read' as const) : undefined
      }
    })
  )
</script>

<Links
  anchor="post"
  current={list.find(post => isOpenedPost($openedPost, post))?.id}
  {jump}
  {label}
  {links}
>
  {#snippet item(post: ReaderPost)}
    {getPostTitle(post)}
  {/snippet}
  {#snippet note(post: ReaderPost)}
    <LaterMark id={post.id} read={post.read > 0} />
  {/snippet}
</Links>
