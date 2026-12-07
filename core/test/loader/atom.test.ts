import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  createDownloadTask,
  createTextResponse,
  type DownloadTask,
  loaders,
  setRequestMethod,
  setupEnvironment,
  testFeed,
  type TextResponse
} from '../../index.ts'
import {
  checkAndRemoveRequestMock,
  cleanClient,
  expectNotMine,
  expectRequest,
  getTestEnvironment,
  mockRequest,
  loadedPostsValue,
  postsValue,
  setupNodeDom
} from '../utils.ts'

setupNodeDom()

function expectIcon(url: string): void {
  expectRequest(url).andRespond(200, 'IMAGE', 'image/png')
}

function expectNoSiteIcon(): void {
  expectRequest('https://example.com/').andRespond(404)
  expectRequest('https://example.com/favicon.ico').andRespond(404)
}

async function loadAvatar(
  response: TextResponse,
  task: DownloadTask,
  url: string
): Promise<string | undefined> {
  return (await loaders.atom.loadFeedData(task, url, { response }))?.avatar
}

describe('atom loader', () => {
  function exampleAtom(responseBody: string): TextResponse {
    return createTextResponse(responseBody, {
      headers: new Headers({
        'Content-Type': `application/atom+xml`
      })
    })
  }

  setupEnvironment(getTestEnvironment())

  beforeEach(() => {
    mockRequest()
  })

  afterEach(async () => {
    checkAndRemoveRequestMock()
    await cleanClient()
  })

  test('detects xml:base attribute', () => {
    deepEqual(
      loaders.atom.getMineLinksFromText(
        createTextResponse(
          `<html xml:base="http://example.com/today/"
            xmlns:xlink="http://www.w3.org/1999/xlink">
          <head>
            <title>Virtual Library</title>
          </head>
          <body>
            <olist>
              <item>
                <link type="application/atom+xml" href="1.xml">1</link>
              </item>
            </olist>
            <parent xml:base="/hotpicks/">
              <olist xml:base="fresh/">
                <item>
                  <link type="application/atom+xml" href="2.xml">2</link>
                </item>
                <parent xml:base="fruit/">
                  <item>
                    <link type="application/atom+xml" href="./3.xml">3</link>
                  </item>
                  <item>
                    <link type="application/atom+xml" href="../4.xml">4</link>
                  </item>
                </parent>
              </olist>
            </parent>
            <olist xml:base="http://other.com/new/">
              <item>
                <link type="application/atom+xml" href="../5.xml">#5</link>
              </item>
              <parent xml:base="/timeless/">
                <item>
                  <link type="application/atom+xml" href="6.xml">#6</link>
                </item>
              </parent>
              <parent xml:base="cars/">
                <item>
                  <link type="application/atom+xml" href="7.xml">#7</link>
                </item>
              </parent>
            </olist>
          </body>
          </html>`,
          {
            url: 'http://example.com'
          }
        )
      ),
      [
        'http://example.com/today/1.xml',
        'http://example.com/hotpicks/fresh/2.xml',
        'http://example.com/hotpicks/fresh/fruit/3.xml',
        'http://example.com/hotpicks/fresh/4.xml',
        'http://other.com/5.xml',
        'http://example.com/timeless/6.xml',
        'http://other.com/new/cars/7.xml'
      ]
    )
  })

  test('detects own URLs', () => {
    equal(
      typeof loaders.atom.isMineUrl(
        createDownloadTask(),
        new URL('https://dev.to/')
      ),
      'undefined'
    )
  })

  test('detects links', () => {
    deepEqual(
      loaders.atom.getMineLinksFromText(
        createTextResponse(
          `<!DOCTYPE html>
          <html>
            <head>
              <link rel="alternate" type="application/atom+xml" href="/a">
              <link rel="alternate" type="application/atom+xml" href="">
              <link rel="alternate" type="application/atom+xml" href="./b">
              <link rel="alternate" type="application/atom+xml" href="../c">
              <link type="application/atom+xml" href="http://other.com/d">
            </head>
          </html>`,
          {
            url: 'https://example.com/news/'
          }
        )
      ),
      [
        'https://example.com/a',
        'https://example.com/news/b',
        'https://example.com/c',
        'http://other.com/d'
      ]
    )
  })

  test('finds atom links in <a> elements', () => {
    deepEqual(
      loaders.atom.getMineLinksFromText(
        createTextResponse(
          `<!DOCTYPE html>
          <html>
            <body>
              <a href="/news/atom">Atom Feed</a>
              <a href="https://example.com/blog/feed.xml">Feed XML</a>
              <a href="/something.atom">Feed Atom</a>
              <a href="/feed.something?id=1">Feed Atom</a>
              <a href="https://feeds.service.com/name">Other Domain</a>
              <a href="/comments">Comments Feed</a>
              <a href="/news">ATOM</a>
              <a href="/news.xml">News</a>
            </body>
          </html>`,
          {
            headers: new Headers({
              Link: '</news/feed>; rel="alternate"; type="application/atom+xml"'
            }),
            url: 'https://example.com/news'
          }
        )
      ),
      [
        'https://example.com/news/feed',
        'https://example.com/news/atom',
        'https://example.com/blog/feed.xml',
        'https://example.com/something.atom',
        'https://example.com/feed.something?id=1',
        'https://feeds.service.com/name',
        'https://example.com/comments',
        'https://example.com/news'
      ]
    )
  })

  test('finds XML links in <a> elements if nothings found before', () => {
    deepEqual(
      loaders.atom.getMineLinksFromText(
        createTextResponse(
          `<!DOCTYPE html>
          <html>
            <body>
              <a href="/news.xml">News</a>
            </body>
          </html>`,
          {
            url: 'https://example.com/news'
          }
        )
      ),
      ['https://example.com/news.xml']
    )
  })

  test('ignores non-HTML documents for link search', () => {
    deepEqual(
      loaders.rss.getMineLinksFromText(
        createTextResponse(
          `<rss>
            <link rel="alternate" type="application/atom+xml" href="/a">
            <a href="/atom">Feed</a>
          </rss>`,
          {
            url: 'https://example.com/news'
          }
        )
      ),
      []
    )
  })

  test('returns default links', () => {
    deepEqual(
      loaders.atom.getSuggestedLinksFromText(
        createTextResponse('<!DOCTYPE html><html><head></head></html>', {
          url: 'https://example.com/news/'
        })
      ),
      ['https://example.com/feed', 'https://example.com/atom']
    )
  })

  test('ignores non-XML content', async () => {
    await expectNotMine(
      loaders.atom,
      createTextResponse('{}', {
        headers: new Headers({
          'Content-Type': `application/feed+json`
        })
      })
    )
  })

  test('loads feed avatar', async () => {
    let task = createDownloadTask()
    expectIcon('https://example.com/blog/icon.svg')
    equal(
      await loadAvatar(
        exampleAtom(
          `<feed xmlns="http://www.w3.org/2005/Atom" xml:base="/blog/">
            <icon>icon.svg</icon>
            <logo>logo.png</logo>
          </feed>`
        ),
        task,
        'https://example.com/'
      ),
      'https://example.com/blog/icon.svg'
    )
    expectNoSiteIcon()
    equal(
      await loadAvatar(
        exampleAtom(
          `<feed xmlns="http://www.w3.org/2005/Atom">
            <logo>logo.png</logo>
          </feed>`
        ),
        task,
        'https://example.com/'
      ),
      undefined
    )
    expectNoSiteIcon()
    deepEqual(
      await loaders.atom.loadFeedData(task, 'https://example.com/', {
        response: exampleAtom(
          '<feed xmlns="http://www.w3.org/2005/Atom"><title>Blog</title></feed>'
        )
      }),
      { avatar: undefined, title: 'Blog', url: 'https://example.com/' }
    )
  })

  test('finds site URL', () => {
    equal(
      loaders.atom.getSiteUrl!(
        exampleAtom(
          '<feed xmlns="http://www.w3.org/2005/Atom" xml:base="https://a.com/">' +
            '<link rel="self" href="/atom" />' +
            '<link rel="alternate" href="blog/" />' +
            '</feed>'
        )
      ),
      'https://a.com/blog/'
    )
    equal(
      loaders.atom.getSiteUrl!(
        exampleAtom('<feed><link href="https://b.com/" /></feed>')
      ),
      'https://b.com/'
    )
    equal(
      loaders.atom.getSiteUrl!(
        exampleAtom('<feed><link rel="self" href="/atom" /></feed>')
      ),
      undefined
    )
  })

  test('detects titles', async () => {
    deepEqual(
      loaders.atom.detectFeedInPage(
        createDownloadTask(),
        exampleAtom('<feed></feed>'),
        'https://example.com/'
      ),
      { title: '' }
    )
    deepEqual(
      loaders.atom.detectFeedInPage(
        createDownloadTask(),
        exampleAtom(
          `<?xml version="1.0" encoding="utf-8"?>
          <feed xmlns="http://www.w3.org/2005/Atom">
            <title>Test 2</title>
          </feed>`
        ),
        'https://example.com/'
      ),
      { title: 'Test 2' }
    )
    await expectNotMine(
      loaders.atom,
      exampleAtom('<unknown><title>No</title></unknown>')
    )
  })

  test('detects content type by content', () => {
    deepEqual(
      loaders.atom.detectFeedInPage(
        createDownloadTask(),
        createTextResponse('<feed><title>A</title></feed>', {
          headers: new Headers({ 'Content-Type': `text/html` })
        }),
        'https://example.com/'
      ),
      { title: 'A' }
    )
    deepEqual(
      loaders.atom.detectFeedInPage(
        createDownloadTask(),
        createTextResponse(
          '<?xml version="1.0" encoding="UTF-8"?> ' +
            '<feed><title>B</title></feed>'
        ),
        'https://example.com/'
      ),
      { title: 'B' }
    )
  })

  test('detects type', async () => {
    deepEqual(
      loaders.atom.detectFeedInPage(
        createDownloadTask(),
        exampleAtom('<feed></feed>'),
        'https://example.com/'
      ),
      { title: '' }
    )
    deepEqual(
      loaders.atom.detectFeedInPage(
        createDownloadTask(),
        exampleAtom(
          `<?xml version="1.0" encoding="utf-8"?>
          <feed xmlns="http://www.w3.org/2005/Atom">
            <title>Test 2</title>
          </feed>`
        ),
        'https://example.com/'
      ),
      { title: 'Test 2' }
    )
    await expectNotMine(
      loaders.atom,
      exampleAtom('<unknown><title>No</title></unknown>')
    )
  })

  test('detects popular XML mistakes', () => {
    deepEqual(
      loaders.atom.detectFeedInPage(
        createDownloadTask(),
        exampleAtom(
          `\r\n\r\n<?xml version="1.0" encoding="utf-8"?>
          <feed xmlns="http://www.w3.org/2005/Atom">
            <title>Space before XML</title>
          </feed>`
        ),
        'https://example.com/'
      ),
      { title: 'Space before XML' }
    )
  })

  test('ignores text & comment nodes when probing', () => {
    deepEqual(
      loaders.atom.detectFeedInPage(
        createDownloadTask(),
        exampleAtom(
          '<?xml-stylesheet type="text/xsl" href="/nope"?><feed><title>Test</title></feed>'
        ),
        'https://example.com/'
      ),
      { title: 'Test' }
    )
  })

  test('parses posts', async () => {
    let task = createDownloadTask()
    deepEqual(
      await loadedPostsValue(
        loaders.atom.getPosts(
          task,
          'https://example.com/news/',
          exampleAtom(
            `<?xml version="1.0"?>
          <feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
            <title>Feed</title>
            <entry>
              <title>1 <b>XSS</b></title>
              <link rel="alternate" href="https://example.com/1" />
              <content>Full 1</content>
              <id>1</id>
              <summary>Post 1 <b>XSS</b></summary>
              <published>2023-01-01T00:00:00Z</published>
              <updated>2023-06-01T00:00:00Z</updated>
            </entry>
            <entry xml:lang="de">
              <title>2</title>
              <id>2</id>
              <link rel="related" href="https://example.com/2" />
              <updated>2023-06-01T00:00:00Z</updated>
            </entry>
            <entry>
              <title>3</title>
              <id>3</id>
              <link href="https://example.com/3" />
              <published>broken</published>
            </entry>
            <entry>
              <title>4</title>
              <published></published>
            </entry>
            <entry>
              <id>5</id>
            </entry>
          </feed>`
          )
        )
      ),
      {
        error: undefined,
        hasNext: false,
        isLoading: false,
        list: [
          {
            full: 'Full 1',
            intro: 'Post 1 XSS',
            lang: 'en',
            media: undefined,
            originId: '1',
            publishedAt: 1672531200,
            title: '1 XSS',
            updatedAt: 1685577600,
            url: 'https://example.com/1'
          },
          {
            full: undefined,
            intro: undefined,
            lang: 'de',
            media: undefined,
            originId: '2',
            publishedAt: 1685577600,
            title: '2',
            updatedAt: undefined,
            url: undefined
          },
          {
            full: undefined,
            intro: undefined,
            lang: 'en',
            media: undefined,
            originId: '3',
            publishedAt: undefined,
            title: '3',
            updatedAt: undefined,
            url: 'https://example.com/3'
          },
          {
            full: undefined,
            intro: undefined,
            lang: 'en',
            media: undefined,
            originId: '5',
            publishedAt: undefined,
            title: undefined,
            updatedAt: undefined,
            url: undefined
          }
        ],
        unchanged: false
      }
    )
  })

  test('loads text to parse posts', async () => {
    expectRequest('https://example.com/news/').andRespond(
      200,
      `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <title>Feed</title>
          <entry>
            <title>1</title>
            <id>1</id>
          </entry>
        </feed>`,
      'application/atom+xml'
    )

    let task = createDownloadTask()
    let page = loaders.atom.getPosts(task, 'https://example.com/news/')
    deepEqual(postsValue(page), {
      error: undefined,
      hasNext: true,
      isLoading: true,
      list: [],
      unchanged: false
    })

    await page.loading
    deepEqual(postsValue(page), {
      error: undefined,
      hasNext: false,
      isLoading: false,
      list: [
        {
          full: undefined,
          intro: undefined,
          media: undefined,
          originId: '1',
          publishedAt: undefined,
          title: '1',
          updatedAt: undefined,
          url: undefined
        }
      ],
      unchanged: false
    })
  })

  test('parses media', async () => {
    let task = createDownloadTask()
    let posts = loaders.atom.getPosts(
      task,
      'https://example.com/news/',
      exampleAtom(
        `<?xml version="1.0"?>
          <feed xmlns="http://www.w3.org/2005/Atom">
            <title>Feed</title>
            <entry>
              <title>1 <b>XSS</b></title>
              <link rel="alternate" href="https://example.com/1" />
              <content type="xhtml">
                <div xmlns="http://www.w3.org/1999/xhtml">
                  <img src="https://example.com/img_first.webp"/>
                  <b>Full</b> 1
                  <img src="https://example.com/img_second.webp"/>
                </div>
              </content>
              <id>1</id>
              <summary>Post 1 <b>XSS</b></summary>
              <published>2023-01-01T00:00:00Z</published>
              <updated>2023-06-01T00:00:00Z</updated>
            </entry>
            <entry>
              <title>2</title>
              <link rel="enclosure" type="image/png" title="Chart"
                href="https://example.com/img.png" />
              <content type="xhtml">
                <xhtml:div xmlns:xhtml="http://www.w3.org/1999/xhtml">
                  <xhtml:img src="https://example.com/img.webp"/>
                </xhtml:div>
              </content>
              <id>2</id>
              <summary>Post 2</summary>
              <published>2023-01-01T00:00:00Z</published>
              <updated>2023-06-01T00:00:00Z</updated>
            </entry>
          </feed>`
      )
    )
    deepEqual(await loadedPostsValue(posts), {
      error: undefined,
      hasNext: false,
      isLoading: false,
      list: [
        {
          full:
            '\n' +
            '                  <img src="https://example.com/img_first.webp"></img>\n' +
            '                  <b>Full</b> 1\n' +
            '                  <img src="https://example.com/img_second.webp"></img>\n' +
            '                ',
          intro: 'Post 1 XSS',
          media: [
            {
              fromText: true,
              type: 'image',
              url: 'https://example.com/img_first.webp'
            },
            {
              fromText: true,
              type: 'image',
              url: 'https://example.com/img_second.webp'
            }
          ],
          originId: '1',
          publishedAt: 1672531200,
          title: '1 XSS',
          updatedAt: 1685577600,
          url: 'https://example.com/1'
        },
        {
          full:
            '\n' +
            '                  <img src="https://example.com/img.webp"></img>\n' +
            '                ',
          intro: 'Post 2',
          media: [
            {
              type: 'image/png',
              url: 'https://example.com/img.png',
              name: 'Chart'
            },
            {
              fromText: true,
              type: 'image',
              url: 'https://example.com/img.webp'
            }
          ],
          originId: '2',
          publishedAt: 1672531200,
          title: '2',
          updatedAt: 1685577600,
          url: undefined
        }
      ],
      unchanged: false
    })
    deepEqual(posts.get().list[0]?.media, [
      {
        fromText: true,
        type: 'image',
        url: 'https://example.com/img_first.webp'
      },
      {
        fromText: true,
        type: 'image',
        url: 'https://example.com/img_second.webp'
      }
    ])
  })

  test('resolves images by xml:base', async () => {
    let posts = loaders.atom.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleAtom(
        `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom"
          xml:base="https://cdn.example.com/">
          <entry xml:base="posts/">
            <id>1</id>
            <link href="https://example.com/1" />
            <summary type="html">&lt;img src="a.png"&gt;</summary>
            <content type="html">&lt;picture&gt;&lt;source srcset="c.avif"&gt;&lt;img srcset="b.png 2x"&gt;&lt;/picture&gt;</content>
          </entry>
        </feed>`
      )
    )
    await posts.loading
    deepEqual(
      posts.get().list.map(i => [i.intro, i.full]),
      [
        [
          '<img src="https://cdn.example.com/posts/a.png">',
          '<picture><source srcset="https://cdn.example.com/posts/c.avif">' +
            '<img srcset="https://cdn.example.com/posts/b.png 2x"></picture>'
        ]
      ]
    )
  })
  test('resolves media URLs by xml:base', async () => {
    let posts = loaders.atom.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleAtom(
        `<?xml version="1.0"?>
        <feed
          xmlns="http://www.w3.org/2005/Atom"
          xmlns:media="http://search.yahoo.com/mrss/"
        >
          <entry xml:base="https://cdn.example.com/posts/">
            <id>1</id>
            <link href="https://example.com/1" />
            <link rel="enclosure" type="audio/mpeg" href="a.mp3" />
            <media:group>
              <media:content type="video/mp4" url="/b.mp4" />
              <media:thumbnail url="b.png" />
            </media:group>
          </entry>
        </feed>`
      )
    )
    await posts.loading
    deepEqual(posts.get().list[0]!.media, [
      { type: 'audio/mpeg', url: 'https://cdn.example.com/posts/a.mp3' },
      {
        poster: 'https://cdn.example.com/posts/b.png',
        type: 'video/mp4',
        url: 'https://cdn.example.com/b.mp4'
      }
    ])
  })

  test('finds resolved images in media', async () => {
    let posts = loaders.atom.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleAtom(
        `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry xml:base="https://cdn.example.com/">
            <id>1</id>
            <link href="https://example.com/1" />
            <content type="html">&lt;img src="p.gif" data-src="a.png"&gt;</content>
          </entry>
        </feed>`
      )
    )
    await posts.loading
    deepEqual(
      posts.get().list.map(i => i.media),
      [
        [
          {
            fromText: true,
            type: 'image',
            url: 'https://cdn.example.com/a.png'
          }
        ]
      ]
    )
  })

  test('detects pagination with rel="next" link', async () => {
    let $store = loaders.atom.getPosts(
      createDownloadTask(),
      'https://example.com/feed/',
      exampleAtom(
        `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <link rel="self" href="https://example.com/feeds/posts.atom"/>
          <link rel="next" href="https://example.com/feeds/posts-2024.atom"/>
        </feed>`
      )
    )
    await $store.loading
    equal($store.get().hasNext, true)
  })

  test('detects when there is no pagination', async () => {
    let $store = loaders.atom.getPosts(
      createDownloadTask(),
      'https://example.com/feed/',
      exampleAtom(
        `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
        </feed>`
      )
    )
    await $store.loading
    equal($store.get().hasNext, false)
  })

  test('loads first then second page', async () => {
    let task = createDownloadTask()

    expectRequest('https://example.com/feed').andRespond(
      200,
      `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <link rel="next" href="https://example.com/feed?page=2" />
        </feed>`,
      'application/atom+xml'
    )
    let posts = loaders.atom.getPosts(task, 'https://example.com/feed')
    await posts.loading

    expectRequest('https://example.com/feed?page=2').andRespond(
      200,
      `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
        </feed>`,
      'application/atom+xml'
    )
    await posts.next()
  })

  test('loads posts page by page', async () => {
    let task = createDownloadTask()

    expectRequest('https://example.com/feed').andRespond(
      200,
      `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <link rel="next" href="https://example.com/feed?page=2" />
          <entry>
            <title>Post on page 1</title>
            <id>1</id>
            <published>2023-01-01T00:00:00Z</published>
          </entry>
        </feed>`,
      'application/atom+xml'
    )
    let posts = loaders.atom.getPosts(task, 'https://example.com/feed')
    await posts.loading

    expectRequest('https://example.com/feed?page=2').andRespond(
      200,
      `<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <title>Post on page 2</title>
            <id>2</id>
            <published>2023-01-02T00:00:00Z</published>
          </entry>
        </feed>`,
      'application/atom+xml'
    )
    let page2 = await posts.next()

    equal(page2.length, 1)
    equal(page2[0]?.title, 'Post on page 2')
    deepEqual(
      posts.get().list.map(post => post.title),
      ['Post on page 1', 'Post on page 2']
    )
  })

  test('returns post source', async () => {
    let xml = `<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>Feed</title>
        <entry>
          <title>Post 1</title>
          <id>entry-1</id>
          <content>Content 1</content>
        </entry>
        <entry>
          <title>Post 2</title>
          <id>entry-2</id>
          <content>Content 2</content>
        </entry>
      </feed>`

    expectRequest('https://example.com/feed').andRespond(
      200,
      xml,
      'application/atom+xml'
    )
    equal(
      await loaders.atom.getPostSource(
        testFeed({ url: 'https://example.com/feed' }),
        'entry-2'
      ),
      `<entry xmlns="http://www.w3.org/2005/Atom">
          <title>Post 2</title>
          <id>entry-2</id>
          <content>Content 2</content>
        </entry>`
    )

    expectRequest('https://example.com/feed').andRespond(
      200,
      xml,
      'application/atom+xml'
    )
    equal(
      await loaders.atom.getPostSource(
        testFeed({ url: 'https://example.com/feed' }),
        'unknown'
      ),
      undefined
    )
  })

  test('handles conditional request when server returns 304', async () => {
    let callCount = 0
    let capturedOpts: RequestInit | undefined

    setRequestMethod((url, opts) => {
      if (++callCount === 1) {
        return Promise.resolve(
          new Response(
            `<?xml version="1.0"?>
            <feed xmlns="http://www.w3.org/2005/Atom">
              <title>Feed</title>
              <entry>
                <title>Test Post</title>
                <id>test-post</id>
                <link rel="alternate" href="https://example.com/1" />
              </entry>
            </feed>`,
            {
              headers: {
                'Content-Type': 'application/atom+xml',
                'Last-Modified': 'Thu, 01 Jan 2026 00:00:00 GMT'
              }
            }
          )
        )
      } else {
        capturedOpts = opts
        return Promise.resolve(new Response(null, { status: 304 }))
      }
    })

    let task = createDownloadTask()

    let page1 = loaders.atom.getPosts(task, 'https://example.com/news/')
    await page1.loading
    equal(page1.get().list.length, 1)

    let page2 = loaders.atom.getPosts(
      task,
      'https://example.com/news/',
      undefined,
      { refreshedAt: 1767225600 } // Thu, 01 Jan 2026 00:00:00 GMT
    )
    await page2.loading
    deepEqual(capturedOpts?.headers, {
      'If-Modified-Since': 'Thu, 01 Jan 2026 00:00:00 GMT'
    })
    equal(page2.get().list.length, 0)
    equal(page2.get().unchanged, true)
  })
})
