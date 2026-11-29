import { atom, computed, type ReadableAtom } from 'nanostores'

import { getUserPostUrls } from '../account.ts'
import { HTTPStatusError } from '../errors.ts'
import { formatPublishedAt, humanizeUrl, i18nFormat } from '../format.ts'
import { createDownloadTask } from '../lib/download.ts'
import { loaders } from '../loader/index.ts'
import { commonMessages } from '../messages/index.ts'
import type { OriginPost } from '../post.ts'
import {
  createPostsList,
  type PostsList,
  type PostsListLoader
} from '../posts-list.ts'
import {
  getFeedReactions,
  getFeedStats,
  type ReactionValue
} from '../reactions.ts'
import {
  type CreatedLoadedPopup,
  definePopup,
  loadPopupFeed
} from './common.ts'
import { canOpenPostUrl } from './post.ts'

type ReactedType = 'disliked' | 'liked' | 'opened'

function getReactedType(reaction: ReactionValue): ReactedType {
  if (reaction.type === 'like') return 'liked'
  if (reaction.type === 'dislike') return 'disliked'
  return 'opened'
}

export const stats = definePopup('stats', async feedId => {
  let { $feed, unbindFeed } = await loadPopupFeed(feedId)

  let $reactions = atom<ReactionValue[]>([])
  let unbindReactions = getFeedReactions(feedId).subscribe(rows => {
    if (rows.status === 'ready') $reactions.set(rows.value)
  })

  let task = createDownloadTask({ cache: 'read' })
  let postLoader = loaders[$feed.get().loader]

  function loadPostsByUrls(urls: string[]): PostsListLoader {
    return async () => {
      let page = await Promise.all(
        urls.slice(0, 10).map(async (postUrl): Promise<OriginPost[]> => {
          try {
            let { author, ...post } = await postLoader.getPostByUrl!(
              task,
              postUrl
            )
            // The feed is the author of own posts
            return [
              author?.url === $feed.get().url ? post : { ...post, author }
            ]
          } catch (e) {
            // Author deleted the post
            if (HTTPStatusError.is(e, [404, 410])) return []
            throw e
          }
        })
      )
      return [
        page.flat(),
        urls.length > 10 ? loadPostsByUrls(urls.slice(10)) : undefined
      ]
    }
  }

  /**
   * Reacted posts are deleted after reading. Only some services can load
   * them again by URL, 10 posts per page to not hit the rate limits.
   */
  function getReactedPosts(
    type: ReactedType
  ): ReadableAtom<PostsList | undefined> {
    let loaded: string | undefined
    let list: PostsList | undefined
    return computed($reactions, reactions => {
      let urls = reactions.flatMap(reaction => {
        return getReactedType(reaction) === type &&
          reaction.url &&
          canOpenPostUrl(reaction.url)
          ? [reaction.url]
          : []
      })
      // Like of another post should not load the shown posts again
      if (urls.join(' ') !== loaded) {
        loaded = urls.join(' ')
        list =
          urls.length > 0 && postLoader.getPostByUrl
            ? createPostsList(loadPostsByUrls(urls))
            : undefined
      }
      return list
    })
  }

  let $stats = getFeedStats(atom([feedId]))

  return {
    destroy() {
      task.destroy()
      unbindFeed()
      unbindReactions()
    },
    dislikedPosts: getReactedPosts('disliked'),
    feed: $feed,
    likedPosts: getReactedPosts('liked'),
    openedPosts: getReactedPosts('opened'),
    reactions: computed(
      [$reactions, commonMessages, i18nFormat],
      (reactions, common, format) => {
        return reactions.flatMap(reaction => {
          if (!reaction.url) return []
          return {
            id: reaction.id,
            popup: canOpenPostUrl(reaction.url) ? reaction.url : undefined,
            reactedAt: formatPublishedAt(common, format, reaction.at),
            title: humanizeUrl(reaction.url, $feed.get().loader),
            type: getReactedType(reaction),
            url: reaction.url
          }
        })
      }
    ),
    stats: computed($stats, map => map.get(feedId)),
    userPostUrl: getUserPostUrls()
  }
})

export type StatsPopup = CreatedLoadedPopup<typeof stats>
