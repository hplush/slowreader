import { restoreAll, spyOn } from 'nanospy'
import { deepEqual, equal, ok, rejects } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addFeed,
  addLaterPost,
  addPost,
  addSharedLinks,
  changeFeed,
  changePost,
  createDownloadTask,
  deleteAccount,
  deleteFeed,
  deleteFromLater,
  getTables,
  laterMessages,
  type Loader,
  loaders,
  loadPost,
  loadPosts,
  loadSavedSource,
  loadThreadPosts,
  moveToLater,
  moveToLaterById,
  onPostsMoved,
  type PostValue,
  returnFromLater,
  returnFromLaterById,
  saveOriginForLater,
  testAccount,
  testFeed,
  testPost
} from '../index.ts'
import {
  checkAndRemoveRequestMock,
  cleanClient,
  expectRequest,
  mockRequest,
  setTestNetwork,
  setupNodeDom,
  startClient,
  throws
} from './utils.ts'

setupNodeDom()

const TEXT =
  'Long paragraph of the article, which is long enough to look like ' +
  'a real text for Mozilla’s Readability, which skips short paragraphs. '

function page(head: string, body: string): string {
  return (
    `<!DOCTYPE html><html><head>${head}</head><body><article>` +
    `<p>${TEXT.repeat(4)}</p><p>${TEXT.repeat(4)}</p>${body}` +
    `<p>${TEXT.repeat(4)}</p></article></body></html>`
  )
}

async function load(id: string): Promise<PostValue> {
  let post = await loadPost(id)
  if (!post) throw new Error(`No post ${id}`)
  return post
}

async function laterPosts(): Promise<PostValue[]> {
  return (await loadPosts()).filter(post => post.later)
}

describe('read later', () => {
  beforeEach(() => {
    startClient()
    mockRequest()
  })

  afterEach(async () => {
    await cleanClient()
    restoreAll()
    checkAndRemoveRequestMock()
  })

  test('moves feed’s thread to Read later and back', async () => {
    let feedId = await addFeed(
      testFeed({
        avatar: 'https://a.com/icon.png',
        reading: 'slow',
        title: 'Blog',
        url: 'https://a.com/feed'
      })
    )
    await addPost([
      testPost({
        feedId,
        id: 'start',
        originId: 'start',
        read: 1,
        reading: 'slow',
        threadId: 'start'
      }),
      testPost({
        author: { title: 'Other', url: 'https://b.com/' },
        feedId,
        id: 'part',
        merged: true,
        originId: 'part',
        reading: 'slow',
        threadId: 'start'
      })
    ])
    let moved: string[] = []
    let unbind = onPostsMoved(ids => {
      moved.push(...ids)
    })

    await moveToLater(await load('start'))
    await setTimeout(10)
    deepEqual(moved.toSorted(), ['part', 'start'])
    let start = await load('start')
    equal(start.feedId, null)
    equal(start.read, 0)
    equal(start.reading, 'slow')
    ok(start.later)
    deepEqual(start.author, {
      avatar: 'https://a.com/icon.png',
      feedId,
      loader: 'rss',
      title: 'Blog',
      url: 'https://a.com/feed'
    })
    deepEqual((await load('part')).author, {
      feedId,
      title: 'Other',
      url: 'https://b.com/'
    })
    equal((await getTables().reactions.get('start'))?.type, 'open')
    equal((await loadSavedSource(start))?.feed?.id, feedId)

    await changeFeed(feedId, { reading: 'fast' })
    await changePost(['start', 'part'], { read: 1 })
    moved = []
    await returnFromLater(start, false)
    unbind()
    deepEqual(moved.toSorted(), ['part', 'start'])
    start = await load('start')
    equal(start.feedId, feedId)
    equal(start.later, null)
    equal(start.author, null)
    equal(start.reading, 'fast')
    equal(start.read, 0)
    equal((await load('part')).read, 0)
    deepEqual((await load('part')).author, {
      title: 'Other',
      url: 'https://b.com/'
    })
  })

  test('keeps saved threads with the same ID apart', async () => {
    let first = await addFeed(testFeed({ reading: 'slow' }))
    let second = await addFeed(testFeed({ reading: 'slow' }))
    await addPost(
      [first, second].flatMap(feedId => [
        testPost({ feedId, id: `${feedId}-1`, originId: '1', threadId: '1' }),
        testPost({
          feedId,
          id: `${feedId}-2`,
          merged: true,
          originId: '2',
          threadId: '1'
        })
      ])
    )
    await moveToLater(await load(`${first}-1`))
    await moveToLater(await load(`${second}-1`))

    await returnFromLater(await load(`${first}-1`), false)
    equal((await load(`${first}-2`)).feedId, first)
    equal((await load(`${second}-2`)).feedId, null)

    await moveToLater(await load(`${first}-1`))
    await deleteFromLater(await load(`${first}-1`))
    deepEqual((await laterPosts()).map(post => post.id).toSorted(), [
      `${second}-1`,
      `${second}-2`
    ])
  })

  test('moves post to Read later and back by ID', async () => {
    let blog = testFeed({ reading: 'slow', title: 'Blog' })
    let feedId = await addFeed(blog)
    await addPost(testPost({ feedId, id: 'post' }))
    await addPost(testPost({ feedId, id: 'story', story: true }))
    await moveToLaterById('post')
    let post = await load('post')
    equal(post.feedId, null)
    ok(post.later)
    equal(post.author?.feedId, feedId)

    await returnFromLaterById('post', true)
    let back = await load('post')
    equal(back.feedId, feedId)
    equal(back.later, null)
    equal(back.read, 1)
    equal(back.reading, 'slow')

    await moveToLaterById('story')
    equal((await load('story')).reading, 'slow')
    await returnFromLaterById('story', false)
    equal((await load('story')).reading, 'fast')

    await rejects(moveToLaterById('unknown'), { name: 'NotFoundError' })
    await rejects(returnFromLaterById('unknown', false), {
      name: 'NotFoundError'
    })

    equal(await returnFromLaterById('post', false), true)
    equal((await load('post')).read, 1)
    await moveToLaterById('post')
    await deleteFeed(feedId)
    await addFeed({ ...blog, id: 'again' })
    await returnFromLaterById('post', false)
    back = await load('post')
    equal(back.feedId, 'again')
    equal(back.author, null)
  })

  test('moves account’s post back to the account', async () => {
    let accountId = await addAccount(testAccount())
    await addPost(
      testPost({
        accountId,
        author: { title: 'Alice', url: 'https://mastodon.social/@alice' },
        feedId: null,
        id: 'own',
        reading: 'fast'
      })
    )
    await moveToLater(await load('own'))
    let own = await load('own')
    equal(own.accountId, null)
    deepEqual(own.author, {
      accountId,
      title: 'Alice',
      url: 'https://mastodon.social/@alice'
    })

    await addPost(
      testPost({ accountId, feedId: null, id: 'authorless', reading: 'fast' })
    )
    await moveToLater(await load('authorless'))
    equal((await load('authorless')).author, null)

    await returnFromLater(own, false)
    own = await load('own')
    equal(own.accountId, accountId)
    equal(own.reading, 'fast')
    deepEqual(own.author, {
      title: 'Alice',
      url: 'https://mastodon.social/@alice'
    })
  })

  test('always removes posts from Read later', async () => {
    let feedId = await addFeed(testFeed())
    await addFeed(testFeed({ url: 'https://b.com/' }))
    let accountId = await addAccount(testAccount())
    await addPost([
      testPost({ feedId: null, id: 'link', later: 1 }),
      testPost({ feedId: null, id: 'lost' }),
      testPost({
        author: { title: 'Other', url: 'https://b.com/' },
        feedId,
        id: 'start',
        originId: 's',
        threadId: 's'
      }),
      testPost({ feedId, id: 'part', merged: true, threadId: 's' }),
      testPost({
        accountId,
        author: { title: 'Alice' },
        feedId: null,
        id: 'own'
      })
    ])
    await moveToLater(await load('link'))
    await moveToLater(await load('start'))
    await moveToLater(await load('own'))
    await rejects(moveToLater(await load('lost')), {
      name: 'UnexpectedError'
    })
    equal((await laterPosts()).length, 4)
    await deleteFeed(feedId)
    await deleteAccount(accountId)
    equal((await laterPosts()).length, 4)

    let returned: string[] = []
    let unbind = onPostsMoved((ids, later) => {
      if (!later) returned.push(...ids)
    })
    for (let id of ['link', 'start', 'own']) {
      let post = await load(id)
      equal(await loadSavedSource(post), undefined)
      equal(await returnFromLater(post, false), false)
    }
    unbind()
    deepEqual(await laterPosts(), [])
    deepEqual(returned.toSorted(), ['link', 'own', 'part', 'start'])
  })

  test('saves post, which is not in the database', async () => {
    let feedId = await addFeed(testFeed())
    await addPost(
      testPost({ feedId, id: 'stored', url: 'https://a.com/stored' })
    )
    await saveOriginForLater({
      full: 'Stored',
      id: '1',
      originId: '1',
      url: 'https://a.com/stored'
    })
    deepEqual(
      (await laterPosts()).map(i => i.id),
      ['stored']
    )
    await saveOriginForLater({
      full: 'Stored',
      id: '1',
      originId: '1',
      url: 'https://a.com/stored'
    })
    equal((await laterPosts()).length, 1)

    await saveOriginForLater({
      author: { loaderData: 'data', title: 'Alice' },
      full: 'New',
      id: '2',
      originId: '2',
      publishedAt: 10
    })
    let created = (await laterPosts()).find(i => i.id !== 'stored')
    equal(created?.full, 'New')
    equal(created?.publishedAt, 10)
    deepEqual(created?.author, { title: 'Alice' })
    ok(created)
    equal(await loadSavedSource(created), undefined)
  })

  test('adds web page by a link', async () => {
    let task = createDownloadTask()
    expectRequest('https://a.com/post').andRespond(
      200,
      page(
        '<title>Page title</title>' +
          '<meta property="og:site_name" content="Site">',
        '<p><img src="/image.png"></p>'
      )
    )
    expectRequest('https://a.com/').andRespond(
      200,
      '<html><head><link rel="icon" href="/icon.svg"></head></html>'
    )
    expectRequest('https://a.com/icon.svg').andRespond(
      200,
      '<svg></svg>',
      'image/svg+xml'
    )
    equal(await addLaterPost(task, ' a.com/post '), 'added')
    let [post] = await laterPosts()
    ok(post)
    ok(post.full?.includes(TEXT))
    equal(post.title, 'Page title')
    equal(post.url, 'https://a.com/post')
    equal(post.feedId, null)
    equal(post.reading, 'slow')
    ok(post.publishedAt > 1000)
    deepEqual(post.author, {
      avatar: 'https://a.com/icon.svg',
      loader: 'page',
      title: 'Site',
      url: 'https://a.com/'
    })
    deepEqual(post.media, [
      { fromText: true, type: 'image', url: 'https://a.com/image.png' }
    ])
    equal(await loadSavedSource(post), undefined)

    equal(await addLaterPost(task, 'https://a.com/post'), 'already')
  })

  test('adds link without an article', async () => {
    let task = createDownloadTask()
    expectRequest('https://a.com/short').andRespond(
      200,
      '<html><head><title>Short</title></head><body>Hi</body></html>'
    )
    expectRequest('https://a.com/').andRespond(404)
    expectRequest('https://a.com/favicon.ico').andRespond(404)
    expectRequest('https://a.com/file.pdf').andRespond(
      200,
      'PDF',
      'application/pdf'
    )
    expectRequest('https://a.com/').andRespond(404)
    expectRequest('https://a.com/favicon.ico').andRespond(404)
    await addLaterPost(task, 'https://a.com/short')
    await addLaterPost(task, 'https://a.com/file.pdf')
    deepEqual(
      (await laterPosts())
        .toSorted((a, b) => String(a.title).localeCompare(String(b.title)))
        .map(i => [i.title, i.full, i.author]),
      [
        [
          'https://a.com/file.pdf',
          null,
          { loader: 'page', title: 'a.com', url: 'https://a.com/' }
        ],
        [
          'Short',
          null,
          { loader: 'page', title: 'a.com', url: 'https://a.com/' }
        ]
      ]
    )

    expectRequest('https://a.com/missing').andRespond(404)
    let saved = ['https://a.com/short', 'https://a.com/missing']
    deepEqual(await addSharedLinks(saved), saved)

    setTestNetwork({ online: false })
    expectRequest('https://a.com/offline').andFail()
    expectRequest('https://a.com/offline').andFail()
    expectRequest('https://a.com/offline').andFail()
    deepEqual(
      await addSharedLinks(['https://a.com/offline', 'https://a.com/next']),
      []
    )
    deepEqual(
      new Set((await laterPosts()).map(i => i.url)),
      new Set([...saved, 'https://a.com/file.pdf'])
    )
  })

  test('adds post of social network by its loader', async () => {
    let mastodon = loaders.mastodon as Required<Loader>
    spyOn(mastodon, 'isPostUrl', () => true)
    spyOn(mastodon, 'getPostByUrl', () =>
      Promise.resolve({
        author: {
          loaderData: 'data',
          title: 'Alice',
          url: 'https://mastodon.social/@alice'
        },
        full: '<p>Toot</p>',
        id: '1',
        originId: '1',
        publishedAt: 10
      })
    )
    spyOn(mastodon, 'getThreadDescendants', () => Promise.resolve([]))
    await addLaterPost(createDownloadTask(), 'https://mastodon.social/@a/1')
    let [post] = await laterPosts()
    equal(post?.full, '<p>Toot</p>')
    equal(post?.url, 'https://mastodon.social/@a/1')
    ok(post && post.publishedAt > 10)
    deepEqual(post?.author, {
      title: 'Alice',
      url: 'https://mastodon.social/@alice'
    })
  })

  test('adds whole thread of social network', async () => {
    let mastodon = loaders.mastodon as Required<Loader>
    spyOn(mastodon, 'isPostUrl', () => true)
    spyOn(mastodon, 'getPostByUrl', () =>
      Promise.resolve({
        author: { title: 'Alice', url: 'https://mastodon.social/@alice' },
        full: '<p>2</p>',
        id: '2',
        originId: '2',
        publishedAt: 20,
        selfReplyTo: '1'
      })
    )
    spyOn(mastodon, 'getThreadAncestors', () =>
      Promise.resolve([
        {
          full: '<p>1</p>',
          originId: '1',
          publishedAt: 10,
          url: 'https://mastodon.social/@alice/1'
        }
      ])
    )
    spyOn(mastodon, 'getThreadDescendants', () =>
      Promise.resolve([
        {
          full: '<p>3</p>',
          originId: '3',
          publishedAt: 30,
          url: 'https://mastodon.social/@alice/3'
        }
      ])
    )
    equal(
      await addLaterPost(
        createDownloadTask(),
        'https://mastodon.social/@alice/2'
      ),
      'added'
    )
    let parts = await loadThreadPosts(undefined, '1')
    deepEqual(
      parts.map(i => [i.full, i.merged, i.threadId, i.author?.title]),
      [
        ['<p>2</p>', true, '1', 'Alice'],
        ['<p>3</p>', true, '1', 'Alice'],
        ['<p>1</p>', false, '1', 'Alice']
      ]
    )
    equal(
      await addLaterPost(
        createDownloadTask(),
        'https://mastodon.social/@alice/3'
      ),
      'already'
    )

    await deleteFromLater(parts.find(i => !i.merged)!)
    deepEqual(await laterPosts(), [])
  })

  test('rejects wrong links', async () => {
    let error = await throws(() => {
      return addLaterPost(createDownloadTask(), 'ftp://a.com/file')
    })
    equal(error.message, laterMessages.get().notUrl)
  })
})
