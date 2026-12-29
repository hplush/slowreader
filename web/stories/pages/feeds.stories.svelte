<script lang="ts" module>
  import {
    changePost,
    COACH_FEED,
    type CoachMessage,
    currentTime,
    deviceSessions,
    type FeedsPage as FeedsPageStore,
    GENERAL_CATEGORY,
    loaders,
    moveToLaterById,
    navigate,
    pages,
    postMessages,
    type PostValue,
    saveDataMode,
    syncStatus
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'
  import type { StoryContext } from 'storybook/internal/types'

  import FeedsPage from '../../pages/feeds/index.svelte'
  import FocusArrows from '../../ui/focus-arrows.svelte'
  import Navbar from '../../ui/navbar/index.svelte'
  import videoExample from '../assets/example.webm'
  import imgExample from '../assets/long_width_example.avif'
  import emojiExample from '../assets/short_width_example.avif'
  import smallExample from '../assets/small_example.png'
  import {
    answerNightTaskWrong,
    keepCopied,
    lockAtNight,
    systemFocusLock
  } from '../environment.ts'
  import Scene from '../scene.svelte'

  const NOW = Math.round(currentTime() / 1000)

  const COACH_SUGGESTIONS: CoachMessage = {
    feeds: [
      { action: 'unfollow', id: 'noisy', title: 'Noisy News' },
      { action: 'unfollow', id: 'gone', title: 'Unfollowed Blog' },
      {
        action: 'filter',
        id: 'mixed',
        title:
          'Linux Patches Improve Intel Nested VM Memory Performance Weekly Digest'
      },
      { action: 'toFun', id: 'long', title: 'Long Reads' },
      { action: 'toUseful', id: 'gem', title: 'Rare Gem' },
      { action: 'toUseful', id: 'kept', title: 'Kept Feed' }
    ],
    type: 'suggestions'
  }

  const COACH_DEAD: CoachMessage = {
    feeds: [
      { id: 'broken', reason: 'missing', title: 'Broken Feed' },
      { id: 'silent', reason: 'twoYears', title: 'Silent Blog' },
      { id: 'quiet', reason: 'year', title: 'Quiet Blog' }
    ],
    more: 7,
    type: 'deadFeeds'
  }

  const POSTS = [
    {
      feedId: 'feed',
      full: 'The long text',
      intro: 'Post',
      reading: 'slow',
      title: 'My next chapter with Mastodon'
    },
    {
      feedId: 'feed',
      media: [{ alt: 'Wide image', type: 'image', url: imgExample }],
      reading: 'slow'
    },
    {
      feedId: 'feed',
      full: `<img alt="Wide image" src="${new URL(imgExample, location.href).href}">`,
      intro: 'Image from text is visible, since card shows summary',
      media: [
        {
          alt: 'Wide image',
          fromText: true,
          type: 'image',
          url: imgExample
        }
      ],
      reading: 'slow',
      title: 'The Future is Ours to Build - Together'
    },
    {
      feedId: 'feed',
      full:
        '<p>Image is not repeated</p>' +
        `<img alt="Wide image" src="${new URL(imgExample, location.href).href}">`,
      intro: null,
      media: [
        {
          alt: 'Wide image',
          fromText: true,
          type: 'image',
          url: imgExample
        }
      ],
      reading: 'slow'
    },
    { feedId: 'feed', full: '', intro: '', reading: 'slow', title: '' },
    {
      feedId: 'feed',
      reading: 'slow',
      title:
        'Linux Patches Improve Intel Nested VM Memory Performance Up To ~2353x In Synthetic Test'
    },
    {
      feedId: 'feed',
      reading: 'slow',
      title: '&lt;tag&gt;'
    },
    {
      feedId: 'feed',
      full: 'Short',
      intro:
        'Pretty long intro which container few sentences. ' +
        'But sentences is small enough to be cut by them.',
      reading: 'slow'
    },
    {
      feedId: 'feed',
      full:
        'Very long body without sentences to be able to cut ' +
        'the text in the middle of them for better readability',
      intro: '',
      reading: 'slow'
    },
    {
      feedId: 'feed',
      intro:
        '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文' +
        '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文' +
        '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文',
      reading: 'slow'
    },
    {
      feedId: 'feed',
      full: '<p>Vertical video with HLS stream and MP4 fallback</p>',
      intro: null,
      media: [
        {
          alt: 'Video',
          poster: emojiExample,
          sources: [
            {
              type: 'application/vnd.apple.mpegurl',
              url: 'https://example.com/playlist.m3u8'
            }
          ],
          type: 'video',
          url: 'https://example.com/original.mp4'
        }
      ],
      mediaSizes: [{ height: 1128, width: 800 }],
      reading: 'slow'
    }
  ] satisfies Partial<PostValue>[]

  const EMOJI =
    `<img class="emoji" src="${new URL(emojiExample, location.href).href}" ` +
    'alt=":blob:" title=":blob:">'

  const AUTHOR = {
    avatar: imgExample,
    title: 'Jane Doe',
    url: 'https://mastodon.social/@jane'
  }

  const LIST_THREAD = [1, 2].map(index => {
    return {
      feedId: 'feed',
      full: `<p>The post number ${index} of the thread</p>`,
      intro: null,
      merged: index > 1,
      originId: `thread-${index}`,
      publishedAt: 2000 + index,
      reading: 'slow',
      sortedAt: 2002,
      threadId: 'thread-1'
    } satisfies Partial<PostValue>
  })

  function album(
    title: string,
    sizes: ([number, number] | null)[]
  ): Partial<PostValue> {
    return {
      feedId: 'mastodon',
      full: `<p>${title}</p>`,
      intro: null,
      media: sizes.map((_, index) => ({
        alt: `Photo ${index + 1}`,
        type: 'image',
        url: imgExample
      })),
      mediaSizes: sizes.map(
        size => size && { height: size[1] * 300, width: size[0] * 300 }
      ),
      originId: title,
      publishedAt: 4,
      reading: 'fast'
    }
  }

  const MASTODON = [
    {
      accountId: 'account-me',
      author: {
        title: 'Alice',
        url: 'https://mastodon.social/@alice'
      },
      feedId: null,
      full: '<p>Repost from the home timeline of the account</p>',
      intro: null,
      originId: 'from-account',
      publishedAt: 10,
      reading: 'fast',
      repostedBy: { title: 'Bob', url: 'https://mastodon.social/@bob' }
    },
    {
      feedId: 'mastodon',
      full:
        '<p>The post is long to be cut between paragraphs.</p>' +
        '<p>' +
        'Its second paragraph does not fit into the card of the feed reader, '.repeat(
          10
        ) +
        '</p>',
      intro: null,
      originId: 'long',
      publishedAt: 6,
      reading: 'fast'
    },
    {
      feedId: 'mastodon',
      full:
        '<p>The post with one long paragraph is cut inside it. ' +
        'Its sentences do not fit into the card of the feed reader. '.repeat(
          10
        ) +
        '</p>',
      intro: null,
      originId: 'long-paragraph',
      publishedAt: 6,
      reading: 'fast'
    },
    {
      feedId: 'mastodon',
      full: '<p>The first post of the thread</p>',
      intro: null,
      originId: 'thread',
      publishedAt: 7,
      reading: 'fast',
      sortedAt: 9,
      threadId: 'thread'
    },
    {
      feedId: 'mastodon',
      full: '<p>The second post of the thread</p>',
      intro: null,
      merged: true,
      originId: 'thread-2',
      publishedAt: 8,
      reading: 'fast',
      threadId: 'thread'
    },
    {
      feedId: 'mastodon',
      full: '<p>The third post of the thread</p>',
      intro: null,
      merged: true,
      originId: 'thread-3',
      publishedAt: 9,
      reading: 'fast',
      threadId: 'thread'
    },
    ...[1, 2, 3].map(index => {
      return {
        author: AUTHOR,
        feedId: 'mastodon',
        full: `<p>The post number ${index} of the reposted thread</p>`,
        intro: null,
        merged: index !== 2,
        originId: `reposted-${index}`,
        publishedAt: index,
        reading: 'fast',
        sortedAt: 6,
        threadId: 'reposted-1',
        ...(index === 2 ? { repostedBy: { title: 'Mastodon' } } : {})
      } satisfies Partial<PostValue>
    }),
    {
      author: AUTHOR,
      feedId: 'mastodon',
      full: `<p>Reposted reply with a link card ${EMOJI}</p>`,
      intro: null,
      preview: {
        description: 'Description of the link from the page’s meta tags',
        image: imgExample,
        title: 'Link title',
        url: 'https://example.com/article'
      },
      publishedAt: 6,
      reading: 'fast',
      replied: {
        author: { title: 'Bob', url: 'https://mastodon.social/@bob' },
        full: '<p>The question, which the reposted post answers</p>',
        missing: false,
        url: 'https://mastodon.social/@bob/1'
      },
      repostedBy: { title: 'Mastodon' }
    },
    {
      feedId: 'mastodon',
      full: '<p>Poll from another server</p>',
      intro: null,
      poll: {
        options: [
          { title: `Cats ${EMOJI}` },
          { title: 'Dogs with a long name to check how the option wraps' }
        ]
      },
      publishedAt: 5,
      reading: 'fast',
      url: 'https://other.social/@jane/5'
    },
    {
      feedId: 'mastodon',
      full: '<p>Spoiler of the movie</p>',
      intro: null,
      publishedAt: 5,
      reading: 'fast',
      warning: `Movie spoilers ${EMOJI}`
    },
    {
      ...album('Album of 2 photos with sticker', [
        [4, 3],
        [4, 3]
      ]),
      media: [
        { alt: '👍', type: 'image;mode=sticker', url: emojiExample },
        { alt: 'Photo 1', type: 'image', url: imgExample },
        { alt: 'Photo 2', type: 'image', url: imgExample }
      ],
      mediaSizes: [
        { height: 512, width: 512 },
        { height: 900, width: 1200 },
        { height: 900, width: 1200 }
      ]
    },
    album('Album with tall first photo', [
      [3, 4],
      [4, 3],
      [4, 3]
    ]),
    album('Album of 4 portraits', [
      [3, 4],
      [3, 4],
      [3, 4],
      [3, 4]
    ]),
    album('Album of 4 squares', [
      [1, 1],
      [1, 1],
      [1, 1],
      [1, 1]
    ]),
    album('Album of 5 photos', [
      [4, 3],
      [4, 3],
      [4, 3],
      [4, 3],
      [4, 3]
    ]),
    album(
      'Album of 10 mixed photos',
      Array.from({ length: 10 }, (_, index) => (index % 2 ? [3, 4] : [4, 3]))
    ),
    album(
      'Album of 12 photos',
      Array.from({ length: 12 }, () => [4, 3])
    ),
    album('Album without sizes', [null, null, null]),
    {
      ...album('', []),
      full:
        '<p>Photos in text</p>' +
        [1, 2]
          .map(i => {
            let url = new URL(`${imgExample}#${i}`, location.href).href
            return `<p><img alt="Photo ${i}" src="${url}"></p>`
          })
          .join('\n') +
        '<p>Small image in text</p>' +
        `<p><img alt="Small" src="${new URL(smallExample, location.href).href}"></p>`,
      media: [{ alt: 'Small attached', type: 'image', url: smallExample }],
      mediaSizes: [null],
      originId: 'Photos in text'
    },
    album('Album with panorama', [
      [3, 1],
      [4, 3],
      [4, 3]
    ]),
    {
      feedId: 'mastodon',
      full: '<p>Album with video and GIF</p>',
      intro: null,
      media: [
        { alt: 'Photo', type: 'image', url: imgExample },
        { alt: 'Video', poster: imgExample, type: 'video', url: videoExample },
        {
          alt: 'GIF',
          poster: imgExample,
          type: 'video;mode=gif',
          url: 'https://example.com/gif.mp4'
        }
      ],
      mediaSizes: [
        { height: 1200, width: 900 },
        { bytes: 4_400_000, height: 180, width: 320 },
        { height: 900, width: 1200 }
      ],
      originId: 'album-video',
      publishedAt: 4,
      reading: 'fast'
    },
    {
      feedId: 'mastodon',
      full: '<p>Quoting post with album</p>',
      intro: null,
      publishedAt: 4,
      quoted: {
        author: AUTHOR,
        full: '<p>Quoted album</p>',
        media: [
          { alt: 'Photo 1', type: 'image', url: imgExample },
          { alt: 'Photo 2', type: 'image', url: imgExample },
          { alt: 'Photo 3', type: 'image', url: imgExample }
        ],
        mediaSizes: [
          { height: 900, width: 1200 },
          { height: 900, width: 1200 },
          { height: 900, width: 1200 }
        ],
        missing: false,
        url: 'https://mastodon.social/@jane/3'
      },
      reading: 'fast'
    },
    {
      feedId: 'mastodon',
      full: '<p>Photos and video with alt text</p>',
      intro: null,
      media: [
        { alt: 'Wide image', sensitive: true, type: 'image', url: imgExample },
        {
          alt: 'Video',
          poster: imgExample,
          sensitive: true,
          type: 'video',
          url: videoExample
        },
        {
          alt: 'GIF',
          poster: imgExample,
          sensitive: true,
          type: 'video;mode=gif',
          url: 'https://example.com/gif.mp4'
        }
      ],
      mediaSizes: [
        { height: 441, width: 700 },
        { height: 180, width: 320 },
        { height: 441, width: 700 }
      ],
      publishedAt: 4,
      reading: 'fast'
    },
    {
      feedId: 'mastodon',
      full: '<p>Quoting other post</p>',
      intro: null,
      publishedAt: 3,
      quoted: {
        author: AUTHOR,
        full: '<p>Quoted post, which quotes another one</p>',
        media: [{ alt: 'Wide image', type: 'image', url: imgExample }],
        missing: false,
        quotedUrl: 'https://mastodon.social/@other/2',
        signals: { threadPosition: 5, threadSize: 30 },
        url: 'https://mastodon.social/@jane/1'
      },
      reading: 'fast'
    },
    {
      feedId: 'mastodon',
      full: '<p>Quoting deleted post with unsupported content</p>',
      intro: null,
      publishedAt: 2,
      quoted: { missing: true },
      reading: 'fast',
      unsupported: true
    }
  ] satisfies Partial<PostValue>[]

  /**
   * Readers load only unread posts, so the read style is visible only
   * for the posts, which the user read without leaving the page.
   */
  function readAfterLoading(page: FeedsPageStore, ids: string[]): void {
    let unbind = page.postsLoading.listen(loading => {
      if (!loading) {
        unbind()
        void changePost(ids, { read: 1 })
      }
    })
  }

  function moveAfterLoading(page: FeedsPageStore, id: string): void {
    let moved = false
    page.posts.subscribe(reader => {
      if (reader?.name !== 'feed' && reader?.name !== 'list') return
      reader.list.subscribe(list => {
        if (!moved && list.some(post => post.id === id)) {
          moved = true
          void moveToLaterById(id)
        }
      })
    })
  }

  function openNextPage(page: FeedsPageStore): void {
    let unbind = page.postsLoading.listen(loading => {
      let reader = page.posts.get()
      if (
        !loading &&
        (reader?.name === 'feed' || reader?.name === 'list') &&
        reader.pagination.type === 'next'
      ) {
        unbind()
        let from = reader.pagination.nextFrom.get()
        navigate(current =>
          current.route === 'fast'
            ? { ...current, params: { ...current.params, from } }
            : current
        )
      }
    })
  }

  async function holdShare({ canvas }: StoryContext): Promise<void> {
    let buttons = await canvas.findAllByRole('button', {
      name: postMessages.get().share
    })
    await keepCopied(canvas, () => {
      buttons[0]!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, isPrimary: true })
      )
    })
  }

  async function focusSecond({ canvas }: StoryContext): Promise<void> {
    let posts = await canvas.findAllByRole('listitem')
    posts[1]!.focus()
  }

  function multiply<Value>(array: Value[], count: number): Value[] {
    let result: Value[] = []
    for (let i = 0; i < count; i++) {
      result.push(...array)
    }
    return result
  }

  let { Story } = defineMeta({
    component: FeedsPage,
    title: 'Pages/Feeds'
  })
</script>

<Story name="Slow Welcome" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene route="slow">
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="Fast Welcome" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene route="fast">
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story name="Slow Empty" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene feeds={[{}]} route="slow">
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="Fast Empty" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene feeds={[{}]} route="fast">
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story name="Fast Category Empty" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    categories={[
      { id: 'read', title: 'Comics' },
      { id: 'unread', title: 'Photo' }
    ]}
    feeds={[
      { categoryId: 'read', id: 'comics', reading: 'fast', title: 'Comics' },
      { categoryId: 'unread', id: 'photo', reading: 'fast', title: 'Photo' }
    ]}
    posts={[{ feedId: 'photo', reading: 'fast' }]}
    route={{ params: { category: 'read' }, route: 'fast' }}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story name="Slow Feed Read" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    accounts={[{ credentials: null, id: 'telegram', service: 'telegram' }]}
    feeds={[
      {
        accountId: 'telegram',
        id: 'feed',
        loader: 'telegram',
        reading: 'slow',
        title: 'Telegram Channel',
        url: 'https://t.me/channel'
      },
      { id: 'other', reading: 'slow', title: 'WebKit Blog' }
    ]}
    posts={[{ feedId: 'other', reading: 'slow' }]}
    route={{ params: { feed: 'feed' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="Loading" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[{ id: 'feed', reading: 'slow', title: 'The Mozilla Blog' }]}
    oninit={() => {
      setTimeout(() => {
        pages.slow().posts.get()?.loading.set(true)
      }, 100)
      setTimeout(() => {
        pages.slow().posts.get()?.loading.set(true)
      }, 500)
    }}
    posts={[{ feedId: 'feed', reading: 'slow' }]}
    route={{ params: { feed: 'feed' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="List" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      {
        id: 'feed',
        reader: 'list',
        reading: 'slow',
        title: 'The Mozilla Blog'
      },
      { id: 'popular', reading: 'slow' }
    ]}
    posts={[...LIST_THREAD, ...POSTS]}
    reactions={[
      { at: NOW, feedId: 'feed', id: 'liked', type: 'like' },
      { at: NOW, feedId: 'feed', id: 'opened1', type: 'open' },
      { at: NOW, feedId: 'feed', id: 'opened2', type: 'link' },
      { at: NOW, feedId: 'feed', id: 'disliked', type: 'dislike' }
    ]}
    route={{ params: { feed: 'feed' }, route: 'slow' }}
    seen={{ feed: 2400, popular: 4000 }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="List All Read" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      { id: 'feed', reader: 'list', reading: 'slow', title: 'The Mozilla Blog' }
    ]}
    oninit={() => {
      readAfterLoading(pages.slow(), ['post-1'])
      moveAfterLoading(pages.slow(), 'post-2')
    }}
    posts={POSTS.slice(0, 2)}
    route={{ params: { feed: 'feed' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="List Read" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      { id: 'feed', reader: 'list', reading: 'slow', title: 'The Mozilla Blog' }
    ]}
    oninit={() => {
      readAfterLoading(pages.slow(), ['post-2', 'post-3'])
      moveAfterLoading(pages.slow(), 'post-5')
    }}
    posts={POSTS}
    route={{ params: { feed: 'feed' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="List Opened" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      { id: 'feed', reader: 'list', reading: 'slow', title: 'The Mozilla Blog' }
    ]}
    posts={POSTS}
    route={{
      hash: 'post=read:post-1',
      params: { feed: 'feed' },
      route: 'slow'
    }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="List Pagination" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      {
        avatar:
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
              '<rect width="16" height="16" fill="#0060df"/></svg>'
          ),
        id: 'feed',
        reader: 'list',
        reading: 'slow',
        title:
          'Very long feed title which does not fit into the header ' +
          'and must be cut with ellipsis to keep the reader switch in place'
      }
    ]}
    posts={multiply(POSTS, 10)}
    route={{
      params: { feed: 'feed' },
      route: 'slow'
    }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="Feed" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      {
        avatar:
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
              '<circle cx="8" cy="8" r="8" fill="#e66000"/></svg>'
          ),
        id: 'feed',
        reading: 'fast',
        title: 'The Mozilla Blog'
      }
    ]}
    oninit={() => moveAfterLoading(pages.fast(), 'post-3')}
    posts={POSTS.map(i => ({ ...i, reading: 'fast' }))}
    reactions={[
      { at: 1600000000, feedId: 'feed', id: 'post-1', type: 'like' },
      { at: 1600000000, feedId: 'feed', id: 'post-2', type: 'dislike' }
    ]}
    route={{ params: { category: GENERAL_CATEGORY }, route: 'fast' }}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story name="Feed Mastodon" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    accounts={[{ id: 'account-me' }]}
    feeds={[
      {
        avatar: imgExample,
        id: 'mastodon',
        loader: 'mastodon',
        reading: 'fast',
        title: 'Mastodon',
        url: 'https://mastodon.social/@Mastodon'
      }
    ]}
    posts={MASTODON}
    route={{ params: { category: GENERAL_CATEGORY }, route: 'fast' }}
    share={false}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story
  name="Feed Telegram Protected"
  asChild
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    accounts={[{ credentials: null, id: 'account', service: 'telegram' }]}
    feeds={[
      {
        accountId: 'account',
        id: 'shop',
        loader: 'telegram',
        protected: true,
        reading: 'slow',
        title: 'Channel with ads, which forbids copying',
        url: 'https://t.me/shop'
      }
    ]}
    oninit={() => {
      deviceSessions.set({ account: { device: 'name', service: 'telegram' } })
      loaders.telegram.loadFeedData = () => Promise.resolve(undefined)
      loaders.telegram.getDynamicPosts = () => {
        return Promise.resolve([
          {
            dynamic: 'sponsored',
            full:
              '<p>Service demands to show its ads under the posts.</p>' +
              '<p><a href="https://example.com/shop">Open site</a></p>' +
              '<p>Shop Inc.</p><p>18+</p>',
            media: [{ type: 'image', url: imgExample }],
            mediaSizes: [{ height: 441, width: 700 }],
            originId: '1',
            title: 'Shop of long names, which do not fit into one line',
            url: 'https://example.com/shop'
          },
          {
            dynamic: 'recommended',
            full:
              '<p>Short text</p>' +
              '<p><a href="https://t.me/another">View channel</a></p>',
            originId: '2',
            title: 'Another channel',
            url: 'https://t.me/another'
          }
        ])
      }
    }}
    posts={[
      {
        expiresAt: 9999999999,
        feedId: 'shop',
        full: '<p>Disappearing post can not be liked or saved for later</p>',
        publishedAt: 3,
        reading: 'slow',
        url: 'https://t.me/shop/s/12'
      },
      {
        feedId: 'shop',
        full:
          '<p>Text can not be selected or copied. The image has no menu ' +
          'to save it and can not be dragged out. The post is hidden ' +
          'on print.</p>',
        media: [{ type: 'image', url: imgExample }],
        reading: 'slow'
      },
      {
        author: {
          avatar: imgExample,
          title:
            'Another channel with a very long name, which does not fit ' +
            'into one line of the card even on a wide screen of a desktop',
          url:
            'https://t.me/another_channel_with_a_very_long_address_which_' +
            'does_not_fit_into_one_line_of_the_card_even_on_a_wide_screen'
        },
        feedId: 'shop',
        full: '<p>Repost from a channel with a long name</p>',
        publishedAt: 2,
        reading: 'slow',
        repostedBy: {
          title:
            'Channel with ads, which forbids copying and has a long name ' +
            'to wrap the line even on a wide screen of a desktop'
        }
      },
      {
        author: {
          title:
            'Author with a very long name, which does not fit into one ' +
            'line of the card too even on a wide screen of a desktop'
        },
        feedId: 'shop',
        full: '<p>Signed post</p>',
        publishedAt: 1,
        reading: 'slow'
      },
      {
        feedId: 'shop',
        intro: null,
        paid: true,
        publishedAt: 0,
        reading: 'slow',
        url: 'https://t.me/shop/5'
      }
    ]}
    route={{ params: { feed: 'shop' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story name="Feed Save Data" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    accounts={[{ id: 'account-me' }]}
    feeds={[
      {
        avatar: imgExample,
        id: 'mastodon',
        loader: 'mastodon',
        reading: 'fast',
        title: 'Mastodon',
        url: 'https://mastodon.social/@Mastodon'
      }
    ]}
    oninit={() => {
      saveDataMode.set('on')
    }}
    posts={MASTODON}
    route={{ params: { category: GENERAL_CATEGORY }, route: 'fast' }}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story name="Feed Opened" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[{ id: 'feed', reading: 'fast', title: 'The Mozilla Blog' }]}
    posts={POSTS.map(i => ({ ...i, reading: 'fast' }))}
    route={{
      hash: 'post=id:post-1',
      params: { category: GENERAL_CATEGORY },
      route: 'fast'
    }}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story name="Feed Pagination" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      {
        id: 'feed',
        reading: 'fast',
        title:
          'The Mozilla Blog with very long name, which does not fit into the card',
        url: 'https://www.example.com/blog/very/long/path/to/the/feed/which/does/not/fit.xml'
      }
    ]}
    oninit={() => openNextPage(pages.fast())}
    posts={multiply(
      POSTS.map(i => ({ ...i, reading: 'fast' })),
      5
    )}
    route={{ params: { category: GENERAL_CATEGORY }, route: 'fast' }}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story
  name="Fast List Pagination"
  asChild
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    categories={[{ id: 'list', reader: 'list', title: 'Photo' }]}
    feeds={[
      {
        categoryId: 'list',
        id: 'feed',
        reading: 'fast',
        title: 'The Mozilla Blog'
      }
    ]}
    oninit={() => openNextPage(pages.fast())}
    posts={multiply(
      POSTS.map(i => ({ ...i, reading: 'fast' })),
      10
    )}
    route={{ params: { category: 'list' }, route: 'fast' }}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story
  name="Slow Feed Pagination"
  asChild
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    feeds={[
      {
        id: 'feed',
        reader: 'feed',
        reading: 'slow',
        title: 'The Mozilla Blog'
      }
    ]}
    posts={multiply(POSTS, 5)}
    route={{ params: { feed: 'feed', from: '1' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>

<Story
  name="Slow Category"
  asChild
  parameters={{ layout: 'fullscreen' }}
  play={focusSecond}
>
  <Scene
    categories={[{ id: 'browsers', title: 'Browsers' }]}
    feeds={[
      { categoryId: 'browsers', id: 'feed', title: 'The Mozilla Blog' },
      { categoryId: 'browsers', id: 'chrome', title: 'Chrome Releases' }
    ]}
    posts={[
      ...POSTS,
      { feedId: 'chrome', reading: 'slow', title: 'Stable Channel Update' }
    ]}
    route={{ params: { category: 'browsers' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
    <FocusArrows />
  </Scene>
</Story>

<Story
  name="Mobile Slow Menu"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    categories={[
      { id: 'browsers', title: 'Browsers' },
      { id: 'socials', title: 'Social Medias' }
    ]}
    feeds={[
      { categoryId: 'browsers', id: 'mozilla', title: 'The Mozilla Blog' },
      { categoryId: 'socials', id: 'mastadon', title: 'Mastodon Blog' },
      ...Array.from({ length: 24 }, (_, i) => ({
        categoryId: 'socials',
        id: `blog${i}`,
        title: `Blog ${i + 1}`
      }))
    ]}
    oninit={() => {
      syncStatus.set('disconnected')
    }}
    posts={[
      { feedId: null, later: NOW, reading: 'slow' },
      { feedId: 'mozilla', reading: 'slow' },
      { feedId: 'mastadon', reading: 'slow' },
      ...Array.from({ length: 24 }, (_, i) => ({
        feedId: `blog${i}`,
        reading: 'slow' as const
      }))
    ]}
    route="slow"
  >
    <FeedsPage page={pages.slow()} />
    <Navbar />
  </Scene>
</Story>

<Story
  name="Mobile Menu"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    categories={[
      { id: 'browsers', title: 'Browsers' },
      { id: 'socials', title: 'Social Medias' }
    ]}
    feeds={[
      { categoryId: 'browsers', id: 'mozilla', title: 'The Mozilla Blog' },
      { categoryId: 'socials', id: 'mastadon', title: 'Mastodon Blog' }
    ]}
    oninit={() => {
      syncStatus.set('sending')
    }}
    route="fast"
  >
    <FeedsPage page={pages.fast()} />
    <Navbar />
  </Scene>
</Story>

<Story
  name="Mobile Slow Empty"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene feeds={[{}]} route="slow">
    <FeedsPage page={pages.slow()} />
    <Navbar />
  </Scene>
</Story>

<Story
  name="Mobile Empty"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene feeds={[{}]} route="fast">
    <FeedsPage page={pages.fast()} />
    <Navbar />
  </Scene>
</Story>

<Story
  name="Mobile Feed"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
  play={holdShare}
>
  <Scene
    feeds={[{ id: 'feed', reading: 'fast', title: 'The Mozilla Blog' }]}
    posts={POSTS.map(i => ({ ...i, reading: 'fast' }))}
    route={{ params: { category: GENERAL_CATEGORY }, route: 'fast' }}
  >
    <FeedsPage page={pages.fast()} />
    <Navbar />
  </Scene>
</Story>

<Story
  name="Mobile List"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    feeds={[
      { id: 'feed', reader: 'list', reading: 'slow', title: 'The Mozilla Blog' }
    ]}
    posts={POSTS}
    route={{ params: { feed: 'feed' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
    <Navbar />
  </Scene>
</Story>

<Story
  name="Fast Locked"
  asChild
  parameters={{ layout: 'fullscreen', themes: { themeOverride: 'dark' } }}
>
  <Scene
    feeds={[{ id: 'feed', reading: 'fast', title: 'The Mozilla Blog' }]}
    oninit={lockAtNight}
    posts={POSTS.map(i => ({ ...i, reading: 'fast' }))}
    route={{ params: { category: GENERAL_CATEGORY }, route: 'fast' }}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story
  name="Fast Locked Wrong"
  asChild
  parameters={{ layout: 'fullscreen', themes: { themeOverride: 'dark' } }}
>
  <Scene
    feeds={[{ id: 'feed', reading: 'fast', title: 'The Mozilla Blog' }]}
    oninit={() => {
      systemFocusLock.set(true)
      answerNightTaskWrong('fast')
    }}
    posts={POSTS.map(i => ({ ...i, reading: 'fast' }))}
    route={{ params: { category: GENERAL_CATEGORY }, route: 'fast' }}
  >
    <FeedsPage page={pages.fast()} />
  </Scene>
</Story>

<Story name="Coach" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    categories={[{ id: 'slowreader', title: 'Slow Reader' }]}
    feeds={[
      {
        categoryId: 'slowreader',
        id: COACH_FEED,
        loader: 'coach',
        reading: 'slow',
        title: 'Slow Reader Coach',
        url: 'slowreader:coach'
      },
      { id: 'noisy', reading: 'fast', title: 'Noisy News' },
      {
        id: 'mixed',
        reading: 'slow',
        title:
          'Linux Patches Improve Intel Nested VM Memory Performance Weekly Digest'
      },
      { id: 'long', reading: 'fast', title: 'Long Reads' },
      { id: 'gem', reading: 'fast', title: 'Rare Gem' },
      { id: 'kept', keptAt: NOW, reading: 'fast', title: 'Kept Feed' },
      { id: 'broken', reading: 'fast', title: 'Broken Feed' },
      { id: 'silent', keptAt: NOW, reading: 'fast', title: 'Silent Blog' },
      { id: 'quiet', reading: 'fast', title: 'Quiet Blog' }
    ]}
    posts={[
      {
        feedId: COACH_FEED,
        loaderData: JSON.stringify(COACH_SUGGESTIONS),
        publishedAt: NOW - 60,
        reading: 'slow',
        title: 'Suggested changes to your feeds on December 10, 2026'
      },
      {
        feedId: COACH_FEED,
        loaderData: JSON.stringify(COACH_DEAD),
        publishedAt: NOW - 60,
        reading: 'slow',
        title: 'Broken and silent feeds on December 10, 2026'
      },
      {
        feedId: COACH_FEED,
        loaderData: JSON.stringify({ type: 'localData' }),
        publishedAt: NOW - 60,
        reading: 'slow',
        title: 'Back up your app state'
      },
      {
        feedId: COACH_FEED,
        loaderData: JSON.stringify({ type: 'news' }),
        publishedAt: NOW - 60,
        reading: 'slow',
        title: 'From newer app'
      }
    ]}
    route={{ params: { category: 'slowreader' }, route: 'slow' }}
  >
    <FeedsPage page={pages.slow()} />
  </Scene>
</Story>
