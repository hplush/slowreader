import { atom, computed, type ReadableAtom } from 'nanostores'

import { getUserPostUrls } from '../account.ts'
import { HTTPStatusError } from '../errors.ts'
import { formatPublishedAt, humanizeUrl, i18nFormat } from '../format.ts'
import { createDownloadTask } from '../lib/download.ts'
import { loaders } from '../loader/index.ts'
import { commonMessages } from '../messages/index.ts'
import type { ParsedPost } from '../post.ts'
import {
  createPostsList,
  type PostsList,
  type PostsListLoader
} from '../posts-list.ts'
import {
  deleteFeedStats,
  getFeedReactions,
  getFeedStats,
  loadSamples,
  type ReactionValue,
  sampleToPost
} from '../reactions.ts'
import { lazyDbQuery } from '../schema.ts'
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

  let $sampled = lazyDbQuery(
    db => db.store<{ id: string }>`
      SELECT "id" FROM "samples" WHERE "id" IN (
        SELECT "id" FROM "reactions" WHERE "feedId" = ${feedId}
      )
    `,
    rows => new Set(rows.map(row => row.id))
  )

  let task = createDownloadTask({ cache: 'read' })
  let postLoader = loaders[$feed.get().loader]

  async function loadPostByUrl(postUrl: string): Promise<ParsedPost[]> {
    try {
      let { author, ...post } = await postLoader.getPostByUrl!(task, postUrl)
      return [author?.url === $feed.get().url ? post : { ...post, author }]
    } catch (e) {
      if (HTTPStatusError.is(e, [404, 410])) return []
      throw e
    }
  }

  function loadReactedPosts(reactions: ReactionValue[]): PostsListLoader {
    return async () => {
      let page = reactions.slice(0, 10)
      let loaded = await loadSamples(page.map(reaction => reaction.id))
      let samples = new Map(loaded.map(sample => [sample.id, sample]))
      let posts = await Promise.all(
        page.map(async reaction => {
          let sample = samples.get(reaction.id)
          if (sample) return [sampleToPost(sample, reaction.url)]
          return reaction.url ? loadPostByUrl(reaction.url) : []
        })
      )
      return [
        posts.flat(),
        reactions.length > 10
          ? loadReactedPosts(reactions.slice(10))
          : undefined
      ]
    }
  }

  function hasCard(
    reaction: ReactionValue,
    sampled: ReadonlySet<string>
  ): boolean {
    return (
      sampled.has(reaction.id) ||
      (!!postLoader.getPostByUrl &&
        !!reaction.url &&
        canOpenPostUrl(reaction.url))
    )
  }

  function getReactedPosts(
    type: ReactedType
  ): ReadableAtom<PostsList | undefined> {
    let loaded: string | undefined
    let list: PostsList | undefined
    return computed([$reactions, $sampled], (reactions, sampled) => {
      if (!sampled) return undefined
      let cards = reactions.filter(reaction => {
        return getReactedType(reaction) === type && hasCard(reaction, sampled)
      })
      let key = cards
        .map(reaction => `${reaction.id}:${sampled.has(reaction.id)}`)
        .join(' ')
      // Like of another post should not load the shown posts again
      if (key !== loaded) {
        loaded = key
        list =
          cards.length > 0
            ? createPostsList(loadReactedPosts(cards))
            : undefined
      }
      return list
    })
  }

  let $stats = getFeedStats(atom([feedId]))
  let $resetting = atom(false)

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
      [$reactions, $sampled, commonMessages, i18nFormat],
      (reactions, sampled, common, format) => {
        if (!sampled) return []
        return reactions.flatMap(reaction => {
          if (!reaction.url || hasCard(reaction, sampled)) return []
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
    async reset(): Promise<void> {
      $resetting.set(true)
      try {
        await deleteFeedStats([feedId])
      } finally {
        $resetting.set(false)
      }
    },
    resetting: $resetting,
    stats: computed($stats, map => map.get(feedId)),
    userPostUrl: getUserPostUrls()
  }
})

export type StatsPopup = CreatedLoadedPopup<typeof stats>
