import { keepMount } from 'nanostores'
import {
  deepEqual,
  doesNotMatch,
  equal,
  match,
  notEqual
} from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addFeed,
  addFilter,
  addPost,
  cacheImages,
  changeFeed,
  encryptionKey,
  GENERAL_CATEGORY,
  getMediaOutsideText,
  getPost,
  getPostId,
  getPostIntro,
  getPostTitle,
  getQuotedText,
  getMediaPreview,
  isLoaderMedia,
  loadPost,
  loadPostsForExport,
  type PostCardText,
  sanitizeDOM,
  saveDataMode,
  slowPostsCount,
  testFeed,
  testPost,
  toPreviewPost,
  waitsClick
} from '../index.ts'
import { loadPostsPage, topCursor } from '../readers/common.ts'
import {
  cleanClient,
  setTestUser,
  setupNodeDom,
  setTestNetwork,
  startClient,
  waitFor
} from './utils.ts'

setupNodeDom()

function postIntro(
  post: PostCardText,
  threadPosition = 1,
  threadSize = 1
): [string, boolean] {
  let [node, more] = getPostIntro({ ...post, threadPosition, threadSize })
  return [node.innerHTML, more]
}

describe('post', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  function truncateBetweenParagraphs(text: string): void {
    let result = postIntro({ full: text, intro: null, more: 0, url: null })
    equal(result[1], true)
    match(result[0], /<p><post-marker>…<\/post-marker><\/p>$/)
  }

  function truncateBetweenSentences(text: string): void {
    let result = postIntro({ full: text, intro: null, more: 0, url: null })
    equal(result[1], true)
    match(result[0], /[.?] <post-marker>…<\/post-marker><\/p>/)
  }

  test('shows media outside of text', () => {
    let a = { fromText: true, type: 'image', url: 'https://example.com/a.jpg' }
    let b = { fromText: true, type: 'image', url: 'https://example.com/b.jpg' }
    let c = { type: 'image', url: 'https://example.com/c.jpg' }
    let text = sanitizeDOM('<img src="https://example.com/a.jpg">')
    deepEqual(getMediaOutsideText([a, b, c], text, false), [b, c])
    deepEqual(getMediaOutsideText([a, b, c], text, true), [c])

    let sized = sanitizeDOM(
      '<img src="https://example.com/b.jpg" ' +
        'srcset="https://example.com/b.jpg 300w, https://example.com/d.jpg 900w">'
    )
    let d = { fromText: true, type: 'image', url: 'https://example.com/d.jpg' }
    deepEqual(getMediaOutsideText([b, c, d], sized, false), [c])
  })

  test('chooses preview file of media', () => {
    let image = { type: 'image', url: 'https://example.com/a.jpg' }
    let video = {
      poster: 'https://example.com/a.jpg',
      type: 'video/mp4',
      url: 'https://example.com/a.mp4'
    }
    let downloaded = new Set(['https://example.com/a.jpg'])
    equal(getMediaPreview(image, false, new Set()), image.url)
    equal(getMediaPreview(image, true, new Set()), undefined)
    equal(getMediaPreview(image, true, downloaded), image.url)
    equal(getMediaPreview(video, false, new Set()), video.poster)
    equal(getMediaPreview(video, true, new Set([video.url])), undefined)
    equal(getMediaPreview(video, true, downloaded), video.poster)
    equal(
      getMediaPreview({ ...video, poster: undefined }, false, new Set()),
      undefined
    )
  })

  test('waits click for media in Save Data mode', () => {
    let image = { type: 'image', url: 'https://example.com/a.jpg' }
    let video = { type: 'video/mp4', url: 'https://example.com/a.mp4' }
    let audio = { type: 'audio/mpeg', url: 'https://example.com/a.mp3' }
    let loaded = new Set(['https://example.com/a.mp4'])
    equal(waitsClick(image, true, new Set()), true)
    equal(waitsClick(image, false, new Set()), false)
    equal(waitsClick(video, true, new Set()), true)
    equal(waitsClick(video, true, loaded), false)
    equal(waitsClick(video, false, new Set()), false)

    let whole = { type: 'video', url: 'telegram:5/4' }
    equal(waitsClick(whole, false, new Set()), true)
    equal(waitsClick(whole, false, new Set([whole.url])), false)
    equal(
      waitsClick({ ...whole, type: 'video;mode=gif' }, false, new Set()),
      false
    )
    equal(waitsClick({ ...whole, type: 'image' }, false, new Set()), false)

    equal(isLoaderMedia('telegram:5/4'), true)
    for (let url of [
      'https://example.com/a.jpg',
      'http://example.com/a.jpg',
      '/assets/a.jpg',
      'a.jpg',
      'data:image/png;base64,AA',
      'blob:https://example.com/1'
    ]) {
      equal(isLoaderMedia(url), false)
    }
    equal(waitsClick(audio, true, new Set()), false)
  })

  test('finds text media in Save Data mode', () => {
    saveDataMode.set('on')
    let a = { fromText: true, type: 'image', url: 'https://example.com/a.jpg' }
    let b = { type: 'image', url: 'https://example.com/b.jpg' }
    let text = sanitizeDOM('<img src="https://example.com/a.jpg">')
    saveDataMode.set('auto')
    deepEqual(getMediaOutsideText([a, b], text, false), [b])
  })

  test('preloads images by the setting', t => {
    let post = {
      full: null,
      intro: '<img src="https://example.com/a.jpg">',
      more: 0,
      threadPosition: 1,
      threadSize: 1,
      url: null
    }
    let loading = (): string | null =>
      getPostIntro(post)[0].querySelector('img')!.getAttribute('loading')
    equal(loading(), 'eager')

    t.after(() => {
      cacheImages.set('always')
    })
    cacheImages.set('never')
    equal(loading(), 'lazy')

    cacheImages.set('free')
    equal(loading(), 'eager')
    setTestNetwork({ saveData: false, type: 'paid' })
    equal(loading(), 'lazy')
    setTestNetwork({ saveData: false, type: 'free' })
    equal(loading(), 'eager')
    setTestNetwork({ saveData: true, type: 'free' })
    equal(loading(), 'lazy')
  })

  test('takes the post ID from the feed', () => {
    let post = { id: 'random', originId: 'origin', url: 'https://one.com/1' }
    equal(getPostId('feed', post), getPostId('feed', { ...post, id: 'other' }))
    notEqual(getPostId('feed', post), getPostId('other', post))
    notEqual(
      getPostId('feed', post),
      getPostId('feed', { ...post, originId: '' })
    )

    // Without the feed’s ID the URL is the only stable key
    let noOrigin = { ...post, originId: '' }
    equal(
      getPostId('feed', noOrigin),
      getPostId('feed', { ...noOrigin, id: 'x' })
    )

    // Nothing to recognize the post by, so posts must not share the ID
    let empty = { id: 'a', originId: '', url: '' }
    notEqual(getPostId('feed', empty), getPostId('feed', { ...empty, id: 'b' }))
  })

  test('takes protection of the post from its feed', async () => {
    let open = await addFeed(testFeed())
    let closed = await addFeed(testFeed({ protected: true }))
    let copyable = await addPost(testPost({ feedId: open, reading: 'slow' }))
    await addPost(testPost({ feedId: closed, reading: 'slow' }))

    // Author forbids to save posts of the feed
    deepEqual(
      (await loadPostsForExport(10, 0)).map(post => post.id),
      [copyable]
    )

    async function getProtection(filter: object): Promise<string[]> {
      let page = await loadPostsPage(
        { reading: 'slow', ...filter },
        topCursor(),
        10
      )
      return page
        .map(post => `${post.feedId} ${String(!!post.protected)}`)
        .toSorted((a, b) => a.localeCompare(b))
    }
    deepEqual(await getProtection({ feedId: open }), [`${open} false`])
    deepEqual(await getProtection({ feedId: closed }), [`${closed} true`])
    deepEqual(
      await getProtection({ categoryId: GENERAL_CATEGORY }),
      [`${open} false`, `${closed} true`].toSorted((a, b) => a.localeCompare(b))
    )
  })

  test('has helper to load post', async () => {
    let id = await addPost(testPost({ title: 'Test Post' }))
    let post = await loadPost(id)
    equal(post?.title, 'Test Post')
  })

  test('stores social network fields', async () => {
    let preview = {
      description: 'Description',
      image: 'https://example.com/img.webp',
      title: 'Title',
      url: 'https://example.com/'
    }
    let author = { title: 'Author', url: 'https://example.com/@author' }
    let quoted = {
      author: { title: 'Quoted' },
      full: 'Text',
      media: [{ type: 'image', url: 'https://example.com/img.webp' }],
      missing: false
    }
    let sizes = [{ approximate: true, height: 9, width: 16 }]
    let id = await addPost(
      testPost({
        author,
        mediaSizes: sizes,
        preview,
        quoted,
        repostedBy: { title: 'Reposter' },
        warning: 'Spoiler'
      })
    )
    let post = await loadPost(id)
    deepEqual(post!.author, author)
    deepEqual(post!.preview, preview)
    deepEqual(post!.quoted, quoted)
    deepEqual(post!.mediaSizes, sizes)
    deepEqual(post!.repostedBy, { title: 'Reposter' })
    equal(post!.warning, 'Spoiler')

    let $post = getPost(id)
    keepMount($post)
    await waitFor($post, row => row.status === 'ready')
    deepEqual($post.get(), { status: 'ready', value: post })
  })

  test('adds posts by a batch action', async () => {
    let feedId = await addFeed(testFeed())
    let ids = await addPost([
      { feedId, originId: 'a', publishedAt: 1, reading: 'fast', sortedAt: 1 },
      { feedId, originId: 'b', publishedAt: 2, reading: 'slow', sortedAt: 2 }
    ])
    equal(ids.length, 2)
    equal((await loadPost(ids[0]!))!.originId, 'a')
    equal((await loadPost(ids[1]!))!.reading, 'slow')
  })

  test('counts posts only after the encryption key is loaded', async () => {
    encryptionKey.set(undefined)
    keepMount(slowPostsCount)
    equal(slowPostsCount.get(), undefined)

    setTestUser()
    await addPost(testPost({ reading: 'slow' }))
    await waitFor(slowPostsCount, count => count === 1)
  })

  test('recalculates reading of feed’s unread posts', async () => {
    let feedId = await addFeed(testFeed({ reading: 'fast' }))
    let same = await addPost(testPost({ feedId, reading: 'fast', title: 'A' }))
    let toFast = await addPost(
      testPost({ feedId, reading: 'slow', title: 'B' })
    )
    let toSlow = await addPost(
      testPost({ feedId, reading: 'fast', title: 'Slow' })
    )
    let deleted = await addPost(
      testPost({ feedId, reading: 'fast', title: 'Trash' })
    )

    await addFilter({ action: 'slow', feedId, query: '"slow"' })
    await addFilter({ action: 'delete', feedId, query: '"trash"' })

    equal((await loadPost(same))!.reading, 'fast')
    equal((await loadPost(toFast))!.reading, 'fast')
    equal((await loadPost(toSlow))!.reading, 'slow')
    equal(await loadPost(deleted), undefined)

    await changeFeed(feedId, { reading: 'slow' })
    equal((await loadPost(same))!.reading, 'slow')
  })

  test('loads post title', () => {
    equal(
      getPostTitle({ originId: 'id', publishedAt: 1763900785 }),
      '11/23/2025'
    )
    equal(getPostTitle({ originId: 'id', publishedAt: undefined }), 'id')
    equal(
      getPostTitle({ full: '&lt;tag&gt; <img />', originId: 'id' }),
      '<tag>'
    )
    equal(getPostTitle({ full: 'b', intro: 'a<img />', originId: 'id' }), 'a')
    equal(
      getPostTitle({
        full: 'Killer is <span class="spoiler">the <b>cook</b></span>',
        originId: 'id'
      }),
      'Killer is …'
    )
    equal(
      getPostTitle({
        full: 'b',
        intro: 'a',
        originId: 'id',
        title: '<b>z</b>'
      }),
      'z'
    )
    equal(
      getPostTitle({
        intro:
          'Pretty long intro which container few sentences. ' +
          'But sentences is small enough to be cut by them',
        originId: 'id'
      }),
      'Pretty long intro which container few sentences. …'
    )
    equal(
      getPostTitle({
        intro:
          'Is it pretty long intro which container few sentences? ' +
          'But sentences is small enough to be cut by them',
        originId: 'id'
      }),
      'Is it pretty long intro which container few sentences? …'
    )
    equal(
      getPostTitle({
        intro:
          'Very long body without sentences to be able to cut ' +
          'the text in the middle of them for better readability',
        originId: 'id'
      }),
      'Very long body without sentences to be able ' +
        'to cut the text in the middle of …'
    )
    equal(
      getPostTitle({
        full:
          '<p>Опенсорс-инструмент для поиска «сит» в Испании.</p>' +
          '<p><a href="https://lamardecitas.net/">lamardecitas.net/</a></p>' +
          '<p>В отличие от кучи ботов — решение работает локально</p>',
        originId: 'id'
      }),
      'Опенсорс-инструмент для поиска «сит» в Испании. lamardecitas.net/ …'
    )
    equal(
      getPostTitle({
        intro:
          '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本' +
          '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本' +
          '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本',
        originId: 'id'
      }),
      '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本' +
        '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本' +
        '文本文本文本文本文本文本…'
    )
    equal(
      getPostTitle({
        intro:
          '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本' +
          '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本',
        originId: 'id'
      }),
      '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本' +
        '文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本文本'
    )
    equal(
      getPostTitle({
        originId: 'id',
        title:
          'Pretty long intro which container few sentences. ' +
          'But sentences is small enough to be cut by them.'
      }),
      'Pretty long intro which container few sentences. ' +
        'But sentences is small enough to be cut by them.'
    )
  })

  test('loads post content', () => {
    deepEqual(postIntro({ full: null, intro: null, more: 0, url: null }), [
      '',
      false
    ])
    deepEqual(postIntro({ full: 'short', intro: null, more: 0, url: null }), [
      'short',
      false
    ])
    deepEqual(postIntro({ full: null, intro: 'intro', more: 1, url: null }), [
      'intro<p><post-marker>…</post-marker></p>',
      true
    ])
    deepEqual(
      postIntro(
        { full: null, intro: '<p>intro</p>', more: 1, url: null },
        1,
        2
      ),
      [
        '<p>intro</p><p><post-marker>…</post-marker> ' +
          '<post-marker>1/2</post-marker></p>',
        true
      ]
    )
    deepEqual(postIntro({ full: null, intro: 'intro', more: 0, url: null }), [
      'intro',
      false
    ])
    deepEqual(
      postIntro({
        full: 'a'.repeat(600),
        intro: null,
        more: 0,
        url: null
      }),
      ['a'.repeat(500) + '<post-marker>…</post-marker>', true]
    )
    deepEqual(
      postIntro({
        full: null,
        intro: 'a'.repeat(600),
        more: 0,
        url: null
      }),
      ['a'.repeat(500) + '<post-marker>…</post-marker>', true]
    )
  })

  test('loads quoted post text', () => {
    let long = 'a'.repeat(600)
    equal(getQuotedText({ missing: false }, true).innerHTML, '')
    equal(
      getQuotedText({ full: long, missing: false }, true).innerHTML,
      'a'.repeat(500) + '<post-marker>…</post-marker>'
    )
    equal(getQuotedText({ full: long, missing: false }, false).innerHTML, long)
    equal(
      getQuotedText(
        {
          full: '<p>A</p>',
          missing: false,
          signals: { threadPosition: 5, threadSize: 30 }
        },
        false
      ).innerHTML,
      '<p>A <post-marker>5/30</post-marker></p>'
    )
    equal(
      getQuotedText({ full: 'A', missing: false, signals: {} }, true).innerHTML,
      'A'
    )
  })

  test('adds thread marker to the intro', () => {
    let short = {
      full: '<p>Short</p>',
      intro: null,
      more: 0,
      url: null
    } as const
    equal(postIntro(short)[0], '<p>Short</p>')
    equal(
      postIntro(short, 1, 3)[0],
      '<p>Short <post-marker>1/3</post-marker></p>'
    )
    equal(
      postIntro(short, 3, 3)[0],
      '<p>Short <post-marker>3/3</post-marker></p>'
    )
    equal(
      postIntro(
        {
          full: '<p>A</p><ul><li>B</li></ul>\n',
          intro: null,
          more: 0,
          url: null
        },
        1,
        2
      )[0],
      '<p>A</p><ul><li>B <post-marker>1/2</post-marker></li></ul>\n'
    )
    equal(
      postIntro(
        { full: '<p>A</p><pre>B</pre>', intro: null, more: 0, url: null },
        1,
        2
      )[0],
      '<p>A</p><pre>B</pre> <post-marker>1/2</post-marker>'
    )
    match(
      postIntro(
        {
          full: `<p>${'Long text of the thread start. '.repeat(10)}</p><p>${'Next. '.repeat(100)}</p>`,
          intro: null,
          more: 0,
          url: null
        },
        1,
        2
      )[0],
      /<\/p><p><post-marker>…<\/post-marker> <post-marker>1\/2<\/post-marker><\/p>$/
    )
  })

  test('truncates post full body 1', () => {
    truncateBetweenParagraphs(
      `\n<p>Xxx xxx xxx xxxxx xxx xxxxx. Xxx, xxx xxxxxxx, xxxxx xxx xx xxxxxxxx xxxx xxxx xxx xxxxxxxx. Xxx xxxx xxxxx xx xxxxx xxxxxxxxxxxx xxxxxx xx xxxxxxx xxxxxxx. Xx xxxxx xxxxx, xx xx xxxxxxxxxx (xxxxxxxx, xx "Xxxxx" xxx "Xxxxx") x xx xxxx xxxxx xxxxxxx xxxxxxxx.</p>\n<p>Xxxxxxx, xxx xxxxx xxxx, xxx xxxxxxx xx xxxxxxxx xxx xxxxxx xx xxxxxxx xxxxxxx xxxxxx, x xxxxx xxxxxxxx xxxxxxx xxxxx xxxxxxxxxxxx. Xxxxx, xxxxx, xxx xx xx xxxx xxxxxx. Xxxx-xxxx xx xxx xx Xxxxxx xxxxx xxxxxx xxxxxx, xxx xx xxxxxxxx xxxxxxxx, xxxxxxxx, xx xxx xx Xxxxxx.</p>\n<p>Xx xxxx xxxx xxxxx Xxxxxxxxxxx xxxx xxxx xxxxxxxxxxxx: xx xxx xxx Xxxxxxxxxxx xxxxxxxxxxx xx Xxxxx xxxxx, xxxxxx xxx xxxxx xxxxxx x xxxxxx xxx xxxxxxxxxx xxx xx Xxxxxxx.</p>\n<p>Xx-xxxxxx, xxxxxxx xxx xxx xxxxx, xxx xxx xxxx xxxxxxxxxxx. Xx-xxxxxxx, x xxxxxxxxxx xxxxx xxxxxx, xxx x xxxxx-xx xxxxx xxxxx, xxx xxxxxxxxxx xxxxxx xxx xxxxxxxx xx xxxxxxxxx xx xxxxxxx xxx xxx xxxxx obratno.</p>\n`
    )
  })

  test('truncates post full body 2', () => {
    truncateBetweenParagraphs(
      `\n<p>Xxx xxx xxx xxxxxxxx, x xxxxxxxx xxx xx xxxxxxxx "Xxxxx" x, xxxxxx, xxxxxxxxx xxx xxxxxx. Xxx xxxxxx! Xxxxx x xxx xx xxxxx xxxxx xx-xx xxxxxxx x xxx xxx xxxxxxxx xxx xxxxx xxxxxxx.</p>\n<p>Xxxxxx, xxxxxxx xxxx xxxxxxxxxxx — xxxxxxx xx x xxxx xxxxxx xxxx xxxxxxx? Xxx xxx xxxxxxx.</p>\n<p>Xxxx xx xxx, xxx "Xxxxx" — xxx xxxx xxxxxxxxxxx, x xx xxx xxxxxxx. Xxxxxxxx, xxx xxxxxxxxxxx xxxxx xxxxxxxxxxxxxx xx xxxxx xxxxxx. Xxx xxx xxxxxxx [xxxxx](xxxxx) xxx "Visually Interactive Object-oriented Language and Application".</p>\n<p>Xxxxxxx xx xxxxxxx xxxxxxxx "ViolaWWW". Xx xxxxxxx xxx xxxx xxxxx xxxxxxxxxx, xx xxxxxx xxxxxxxxxxx xxxxxxx, xxxxxx x xxxxx xxxxx xxxxxxxx xxx "Xxxxx". X xxx xxxxxxxxxxx, xxx xxxxxxx xx xxx xxxxxx xxx xxx xxxxxxxx xx xxxxx xx xxxx, xxxxx xx xxx xxx xxxxx xxxxxx xxxxxxx.</p>\n<p>X xxxxxx, xx xxx xxxxx xxx xxxxxxx xxxx — xxxxxxxx, xx xxxxxx "Internet World Magazine" xx xxxxxx 1995 xxxx xx xxx xxxxxxxx "Xxxxx", xxxxxx xxx xx xxxxxxxx.</p>\n<div class="e2-text-picture">\n<img src="https://example.com/xxx@2x.webp" width="750" height="300" alt="" />\n<div class="e2-text-caption">Xxxxxx xx xxxxxx "Internet World Magazine" xx xxxxxx 1995 xxxx, xxxxxxx 36</div>\n</div>\n`
    )
  })

  test('truncates post full body 4', () => {
    truncateBetweenParagraphs(
      `<img src='/images/blog/2025-12-xxxx-xxxxx/xxx.webp' style='border: 0;box-shadow: none;' alt="Xxx xxxxxxx, xxxx xxxxxx: xxxxxxxxxx x xxxxxxx xxxx xxx xxxxxxxxxxx">\n<p>Xx xxx'xx xxxx xx xxxx xx x xxxxx xxxx xxxxx xxxx xxxx Xxxx Xxxxxxxx, <em>xxxx, x xxxx xxxx xxx xxxxxxx xxx xxx</em>. <a href="https://works-with.home-assistant.io/">Xxxxx xxxx Xxxx Xxxxxxxx</a> xx xxx xxxxxxxxxxx xxxxxxx xxxx xxxxxx xxxxxxx xxxx xxxxxxxxxxx xxx xxxxxxx, xxx xxxx xxxxxx xxxx xxxx xx.</p>\n<p>Xxx xxx xxxx xxxx xxx Xxxx Xxxxxxxx xxxxxxx xxx xxxxxxxxx 12 xxxxxxx xxxxxx 12 xxxxxx? Xxxx'x xxxx xxxx xxxx xxxxxxxxx xx xxx xxx xxxx xxxxx xxx <a href="/blog/2022/07/12/partner-program/">xxxxxxx xxxxxxx xx 2022</a>! Xxx xxxx xxxx xx xxxxxxx xx xxxxxx xxxx xxxx (<a href="https://tests-test.xxxx-xxxxxxxxx.io/certified-products/">xxxxxx, xx xxxx xx xxxxxxxxxxx</a>). Xx xxxx xxx xxxx xxxxxx xxxx xxxx xxx, x xxx xx xxxxxxxxxxx xxxxxx xxxx xxxx xxxxxxxx xxxxxx xxx xxxxxx.</p>`
    )
  })

  test('truncates post full body 5', () => {
    truncateBetweenSentences(
      `<p>Xx xxxx xxxxxxx xxx, x xxxx xxxxxxxxx xx <a href="/blog/2021/03/07/new-pet-project/en/">xxxxxxx xxxx</a> xx xxx xxxxx xxxxx xx xxx xxxxxx <em>xx xxx</em>, xxxxx xxxxx x xxxx xxxxxxx xx xxxxxx xx xx. Xxx xxxx, xxx xxxxxx xxxxx… Xx xxx xxxxxxx xxxxxx xx xxxxx xxxxxxxxxxxx xx xxxxx xxxx xx xxx xx xx xxxxxxxxxxxx. Xx x xxx xxxxx xxx, xxxxx xxx xxxxxx xxx xxx xxxxxxxxx xxx x xxxx, x xxxxxx xxxxx xxxxxxxx xxx xxxxx xx xxxxxxx xx xxx xxxx xxx xxxxxx xx xxxxxx xxxxxxxxxxxxxx xxxxxxx. Xxx xxxxxxx xxx xxxx xxxxxxx xxxx x xxx xx x xxxxx xxxxxxxxx xxxx xxxxx xxxxxx xxxxx xxx xxxxxxx xxx xxxxxxx xxxxx xx xxxxx <em>xx xxx xxxx</em>.</p>`
    )
  })

  test('truncates post full body 6', () => {
    doesNotMatch(
      postIntro({
        intro: null,
        more: 0,
        url: null,
        full: `\n<p>Xxx xxxx xxxxx xx xxx xxxxxxx "Xxx-xxxxxx". X xxxxx xxxxx xxxx xxxxxxx xx 250 xxxxxxxxxxx, xxx xxx xxxx xxxxxxx.</p>\n<p>X xxxxxxxx xxxxxxxxx xxxxx x xxxxxxx xxxxxxxxx xxxxxxxx Xxxxx — xxxx, xxxxxxx xxx xx xxx xx xxxxxxxxx. Xxxxx xxxxxxx xxxxxxxxxxxxxx x xxxxxxxxxxx xx xxxxxxx xxxxxxxxxx <a href="https://example.ru/all/video-iz-1991-goda/">xxxxx xxxxxxxxxxxx xxxx</a>, xxx Xxxxx xxxxx xxxx xxxxxx x xxxxx xxxxxxxxx xxxxxxx.</p>\n<p>Xxxxx x xx xxxxxxxxxxx, xxxxx xxx xxxxxxxxxxxx, xx x xxxxxx xxxxx xxxxx xxxxxxx:</p>\n<blockquote>\n<p>Xx xxxx xxxxxxx x xxxxxx xx xxxxx xxx xxx. Xxxx xxxxxxxxx xxx xxxxxxxxxxx x xxxxxx xxxxxxxxxxxxx xxx. X xxxxxxxx xxxxxx xxxxx xxxx, xxxx xx xxxxxxx x xxx xxxxxxxxxx, xxxxxxx xxxxx xxxxxxxxxxx.</p>\n</blockquote>\n`
      })[0],
      /<blockquote>$/
    )
  })

  test('truncates post full body 7', () => {
    truncateBetweenParagraphs(
      `\n<p>"Xxxxx", xxxxxxxx, xxxxxxx xxxxx xxxx xxxxxxxxx xxxx — xx xxxxxxxx xxx xxxxxx x xxxxxx xxxxxxxx xxx xxxx xxxxxxx xx xxxxxxx xx xxx xxxxxxxxxx. Xxxxx xxxxx, xxxxxxxxxxxxx xxx xxx xx xxx xxx xxx xx xxxxxxx xxxx, x xxxxxxx xxxxxxxxx xxxxx — xxxxxxxxxxxxx xxxxxxxxx xxxxxxx xxxxxxxxx.</p>\n<p>Xxxxxxx xxxxxxxx xxxx xxxxxxxxxx xxxxx xxxxxx, xxxxxx x xxxxxx xxxxxxx xxxx xxxxxxx. X "Xxxxx" xxx xxx xxx xxxxxxxxx — "Hot List", xxxxxxxxxxx xxxxxxx xxxxxxxxx xxxxxx xxxxxxx. Xx "Hot List" xxxx xxxxxx x xxxxxxxxxxx. X xxxxxxx xx xxxx, xxxxxxx xxxxxxxxxxx xxxxxxx xxxxx x xxx xx xxxxxxxxx xxxxxxxxx, xxxxxxxx xxxxxxxxx xxx xxx, xxx xxxxxx xxxxxxxx xxxxxxxxxxxx.</p>\n`
    )
  })

  test('truncates post full body 8', () => {
    truncateBetweenParagraphs(
      `\n<p>Xxxxx xxxxxxx xx xxxxxxxx xxxxx XXX. Xxxxx xxxx xxxxxxxxx, x x xxx xxxxxxx: xxxxxxx xxxxxx xxxxxxxxxxx xxxx xxxxxxxx xxxxxxxxxxxx xxxxxx x x xxxxxxxx xxxxxxx xxxxx xxx, xxxx xxx xxxxxx, xxxxxxxxx xxxxxxx xx xxx xxxxx.</p>\n<p>Xxxxxxxxxxxx xxxxxxxxxxx xx xxxx — xxx xx xxxxxxxxx xxxxx, xxx xxxxxx xxxxxx xxxxxxxx, xxxxxx xxxxxx xxxxxxxxx xxxxxx x xx xxxxxx xxxxx. Xxxxx xxx xxxx xxxxxxxxxxxx xxx xxxxxxxxxx xxxxxxxxx.</p>\n<p>Xxxx xxxxxxx xxxxx xx xxxxxxxxx — xxxxxxxxx xxxxxxx xx xxx xxxx xxxxx, xxxxxx xxxxxxx xx xxx x xxxx xxxxxxxxxx xxxxx xxxx. X xxxxxxx xxxxx xxxxxx xx xxxxxxx xxxxx, x xxx xxx xxxxxx, xx xxxxxxx xx xxxxx xxxx xxxxxxxxx xxxxxxx.</p>`
    )
  })

  test('truncates post full body 9', () => {
    truncateBetweenParagraphs(
      `\n<p>Xxxx x xxx xxxxxxxxx xxxxxxxxx xxx xxxxxxxxx, xxxxxxxxx xxxxxx xxxxxxx xxx xxx xxxx-xx xxxx xxxxxxx — xxxxxxxx, xxxx xxx xxxxxxxxxxxxxxx (x xxxx xxxxx xxxxxxxxxx xx xxxxxxx) xx xxx xxxxxx xxxxxxxx xxxx xxxxx xxxx-xxxxxxxxxx <i>Jikes</i>, xxxxxxxx xx Xx++. Xxxxxx xxxxxxxxx xxxxxxxx <a href="https://github.com/xxxxx/xxxx"><i>XXXX</i></a> x xxxxxxxxxxx Xxxx xxxxxx 5, 6 x 7.</p>\n<p>Xxx xxxxx xxxx xxxxx, xxxxxxxx, xxx "xxxxxxxxxxx" — xxxxx xxxx x "xxxx", xx xxxxxxxxxxx xxxxxx xxxx-xxxxxxxxx + xxxxxxx + xxxxxxxxxxx, xxx xxxxxxxxx xxxxxxxx xxxxxxxxxx.</p>\n<p>X xxxxxxx x xxxx xxxxxx xxxx xxxxxxxxx. Xxxxx xx xxxxxxxxx, xx xxxxxxx xxxxxxxxx xxxxx xxxxxxxxx x xxxxxxxx. X xxxxxx, xxxx xxxxx x xxx xxxxxxxxxx.</p>\n<p>Xxxxxx, xx xxxx xxxxxxxx xxxxxx <i>XXXX</i> xxxxx x xxxxxxx xxx xxxxx xxxxxxx <tt>rt.jar</tt> (xxx xxxxxxx xxxxxx xxxxxxxxxxx xxxxxxxxxxxx), xx xxx xxxxxxxxx xxxxxx, xxxxx xxxxxxxxxxx xxx xxxxx.</p>\n<p>X xxxxxx, xxxxxx xxxxx: xxxxxxx xxxxxxxxxx, xx xxx xx xxxxx <i>XXXX</i>, xxxxx xxxxxxxxx, xxxxx x xxxxxxxxxxx, xxxxxx xxxxxxxx xxxxxxxxxxx xx <tt>class</tt> xxxxxxx xxxxx. X xxxx x xxxxxxx xxxxxxxxxxx Xxxxx.</p>\n<div class="e2-text-picture">\n<img src="https://example.ru/pictures/2025.12.06.1@2x.webp" width="1000" height="562" alt="" />\n</div>\n<p><i>Xxxxxxxxx xxxxxxxxx</i>: xx xxxxx xxxx xxx xxxxxxx, xxxxx-xx xxxxx xxxxx:</p>\n<div class="e2-text-picture">\n<img src="https://example.ru/pictures/2025.12.07@2x.webp" width="456" height="220" alt="" />\n</div>\n`
    )
  })

  test('truncates post full body with br', () => {
    truncateBetweenParagraphs(
      `<br />Xxxx, xx xxxxxxx xxxxx xx xxxxxxxxx xxxxxxx xxxxxxxxxxxxxxx xx xxxxxxxxx xxxxxxxxx.<br />Xxxxxxxxx, xxx xxx xxxx xxxxxx xxxxxxxxx xxxxxxx xxxx xxxx-xx xxxxxxxxxx xxxxxxxx xxxx xx xxxxxxx xxxxxxxxx xxxxxxx - XX-21.<br />Xxxxxxxx xxxxxxxxxx xxxx-xxxxxxx x ???????? x xxxxxxxx, xxx ????????? ????????? ?????????? ????????????? ? ????????? ????????????.<br />X ????????? ????????? ?????? ??????? ????? ????????? ?????? ?????????? ?????? ?????? ???? ?????????? ??????????.<br /><br />?????????, ???????? ???????? XX-21 - ??? ?????? ?? ??????? Xxx xxxx xxxxxx xxxxxxx ??????? ????????????? ???????????? ????????????.<br /><br />`
    )
  })

  test('truncates post full body with <style>', () => {
    let result = postIntro({
      full: `<style>${'*{padding:0;}'.repeat(50)}</style><p>X xxx xxxxxxx xxxxx, xxx xxxx WebGL, xxxxxxxxxxx, xxxxx xxxxxxxx xxxx xxxxxxxxx xxxxxxxxxxxxx xxxxxxxxxx xx xxxxxx, xxx xxxxxxx lastwrd.</p>`,
      intro: null,
      more: 0,
      url: null
    })
    match(result[0], /lastwrd/)
    equal(result[1], false)
  })

  test('does not touch image if it fits truncate', () => {
    let result = postIntro({
      full: `<img src="https://exampl.com/img.png"/><br/><br/>`,
      intro: null,
      more: 0,
      url: null
    })
    match(result[0], /img/)
    equal(result[1], false)
  })

  test('converts feed preview post to card', () => {
    let image = { type: 'image/png', url: 'https://example.com/a.png' }
    let size = { height: 1, width: 2 }
    let part = { id: '2', originId: '2' }
    deepEqual(
      toPreviewPost(
        {
          full: 'Full',
          id: '1',
          intro: 'Intro',
          media: [image],
          mediaSizes: [size],
          originId: '1',
          threadParts: [part],
          url: 'https://example.com/1'
        },
        'rss'
      ),
      {
        loader: 'rss',
        full: null,
        id: '1',
        intro: 'Intro',
        media: [{ ...image, size }],
        mediaSizes: [size],
        more: 1,
        origin: {
          full: 'Full',
          id: '1',
          intro: 'Intro',
          media: [image],
          mediaSizes: [size],
          originId: '1',
          threadParts: [part],
          url: 'https://example.com/1'
        },
        originId: '1',
        threadParts: [part],
        threadPosition: 1,
        threadSize: 2,
        url: 'https://example.com/1'
      }
    )
    deepEqual(
      toPreviewPost({ id: '1', intro: 'Intro', originId: '1' }, 'rss'),
      {
        loader: 'rss',
        full: null,
        id: '1',
        intro: 'Intro',
        media: [],
        more: 0,
        origin: { id: '1', intro: 'Intro', originId: '1' },
        originId: '1',
        threadPosition: 1,
        threadSize: 1,
        url: null
      }
    )
    deepEqual(toPreviewPost({ full: 'Full', id: '1', originId: '1' }, 'rss'), {
      loader: 'rss',
      full: 'Full',
      id: '1',
      intro: null,
      media: [],
      more: 0,
      origin: { full: 'Full', id: '1', originId: '1' },
      originId: '1',
      threadPosition: 1,
      threadSize: 1,
      url: null
    })
    equal(toPreviewPost({ id: '1', originId: '1' }, 'rss').full, null)
  })
})
