import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  createDownloadTask,
  createTextResponse,
  type DownloadTask,
  loaders,
  setRequestMethod,
  testFeed,
  type TextResponse
} from '../../index.ts'
import {
  checkAndRemoveRequestMock,
  expectNotMine,
  expectRequest,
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
  return (await loaders.rss.loadFeedData(task, url, { response }))?.avatar
}

describe('rss loader', () => {
  function exampleRss(responseBody: string): TextResponse {
    return createTextResponse(responseBody, {
      headers: new Headers({
        'Content-Type': `application/rss+xml`
      })
    })
  }

  beforeEach(() => {
    mockRequest()
  })

  afterEach(() => {
    checkAndRemoveRequestMock()
  })

  test('detects own URLs', () => {
    equal(
      typeof loaders.rss.isMineUrl(
        createDownloadTask(),
        new URL('https://dev.to/')
      ),
      'undefined'
    )
  })

  test('detects links', () => {
    deepEqual(
      loaders.rss.getMineLinksFromText(
        createTextResponse(
          `<!DOCTYPE html>
          <html>
            <head>
              <link rel="alternate" type="application/rss+xml" href="/a">
              <link rel="alternate" type="application/rss+xml" href="">
              <link rel="alternate" type="application/rss+xml" href="./b">
              <link rel="alternate" type="application/rss+xml" href="../c">
              <link type="application/rss+xml" href="http://other.com/d">
            </head>
          </html>`,
          {
            headers: new Headers({
              Link: '</news/rss>; rel="alternate"; type="application/rss+xml"'
            }),
            url: 'https://example.com/news/'
          }
        )
      ),
      [
        'https://example.com/news/rss',
        'https://example.com/a',
        'https://example.com/news/b',
        'https://example.com/c',
        'http://other.com/d'
      ]
    )
  })

  test('finds rss links in <a> elements', () => {
    deepEqual(
      loaders.rss.getMineLinksFromText(
        createTextResponse(
          `<!DOCTYPE html>
          <html>
            <body>
              <a href="/news/rss">RSS Feed</a>
              <a href="/something.rss?id=1">Feed RSS</a>
              <a href="/news">RSS</a>
            </body>
          </html>`,
          {
            url: 'https://example.com/news'
          }
        )
      ),
      [
        'https://example.com/news/rss',
        'https://example.com/something.rss?id=1',
        'https://example.com/news'
      ]
    )
  })

  test('ignores non-HTML documents for link search', () => {
    deepEqual(
      loaders.rss.getMineLinksFromText(
        createTextResponse(
          `<rss>
            <link rel="alternate" type="application/rss+xml" href="/a">
            <a href="/rss">Feed</a>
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
      loaders.rss.getSuggestedLinksFromText(
        createTextResponse('<!DOCTYPE html><html><head></head></html>', {
          url: 'https://example.com/news/'
        })
      ),
      ['https://example.com/rss']
    )
  })

  test('ignores non-XML content', async () => {
    await expectNotMine(
      loaders.rss,
      createTextResponse('{}', {
        headers: new Headers({
          'Content-Type': `application/feed+json`
        })
      })
    )
  })

  test('loads feed avatar', async () => {
    let task = createDownloadTask()
    expectIcon('https://example.com/logo.png')
    equal(
      await loadAvatar(
        exampleRss(
          `<rss version="2.0">
            <channel>
              <image><url> /logo.png </url></image>
            </channel>
          </rss>`
        ),
        task,
        'https://example.com/'
      ),
      'https://example.com/logo.png'
    )
    expectIcon('https://example.com/big.png')
    equal(
      await loadAvatar(
        exampleRss(
          `<rss version="2.0">
            <channel>
              <image>
                <url>/big.png</url>
                <width>144</width>
                <height>144</height>
              </image>
            </channel>
          </rss>`
        ),
        task,
        'https://example.com/'
      ),
      'https://example.com/big.png'
    )
    expectNoSiteIcon()
    equal(
      await loadAvatar(
        exampleRss(
          `<rss version="2.0">
            <channel>
              <image>
                <url>/small.png?fit=32%2C32</url>
                <width>32</width>
                <height>32</height>
              </image>
            </channel>
          </rss>`
        ),
        task,
        'https://example.com/'
      ),
      undefined
    )
    expectNoSiteIcon()
    equal(
      await loadAvatar(
        exampleRss('<rss version="2.0"><channel></channel></rss>'),
        task,
        'https://example.com/'
      ),
      undefined
    )
    expectNoSiteIcon()
    deepEqual(
      await loaders.rss.loadFeedData(task, 'https://example.com/', {
        response: exampleRss(
          '<rss version="2.0"><channel><title>Blog</title></channel></rss>'
        )
      }),
      { avatar: undefined, title: 'Blog', url: 'https://example.com/' }
    )
  })

  test('finds site URL', () => {
    equal(
      loaders.rss.getSiteUrl!(
        exampleRss(
          '<rss><channel>' +
            '<atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="/rss" />' +
            '<link> /blog/ </link></channel></rss>'
        )
      ),
      'https://example.com/blog/'
    )
    equal(
      loaders.rss.getSiteUrl!(
        exampleRss(
          '<rss><channel><link>javascript:alert(1)</link></channel></rss>'
        )
      ),
      undefined
    )
    equal(
      loaders.rss.getSiteUrl!(exampleRss('<rss><channel></channel></rss>')),
      undefined
    )
  })

  test('detects titles', async () => {
    deepEqual(
      loaders.rss.detectFeedInPage(
        createDownloadTask(),
        exampleRss(
          `<?xml version="1.0"?>
          <rss version="2.0">
            <channel>
              <title>Test 1 <b>XSS</b></title>
            </channel>
          </rss>`
        ),
        'https://example.com/'
      ),
      { title: 'Test 1 XSS' }
    )
    deepEqual(
      loaders.rss.detectFeedInPage(
        createDownloadTask(),
        exampleRss('<rss version="2.0"></rss>'),
        'https://example.com/'
      ),
      { title: '' }
    )
    await expectNotMine(
      loaders.rss,
      exampleRss('<unknown><title>No</title></unknown>')
    )
  })

  test('detects content type by content', () => {
    deepEqual(
      loaders.rss.detectFeedInPage(
        createDownloadTask(),
        createTextResponse('<rss><channel><title>A</title></channel></rss>', {
          headers: new Headers({ 'Content-Type': `text/html` })
        }),
        'https://example.com/'
      ),
      { title: 'A' }
    )
    deepEqual(
      loaders.rss.detectFeedInPage(
        createDownloadTask(),
        createTextResponse(
          '<?xml version="1.0" encoding="UTF-8"?> ' +
            '<rss><channel><title>B</title></channel></rss>'
        ),
        'https://example.com/'
      ),
      { title: 'B' }
    )
  })

  test('ignores text & comment nodes when probing', () => {
    deepEqual(
      loaders.rss.detectFeedInPage(
        createDownloadTask(),
        exampleRss(
          `<?xml-stylesheet type="text/xsl" href="/nope"?>
          <rss version="2.0">
            <channel>
              <title>Test</title>
            </channel>
          </rss>`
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
        loaders.rss.getPosts(
          task,
          'https://example.com/news/',
          exampleRss(
            `<?xml version="1.0"?>
          <rss version="2.0">
            <channel>
              <title>Feed</title>
              <item>
                <title>1 <b>XSS</b></title>
                <link>https://example.com/1</link>
                <description>Post 1 <b>XSS</b></description>
                <pubDate>Mon, 01 Jan 2023 00:00:00 GMT</pubDate>
              </item>
              <item>
                <title>2</title>
                <link>https://example.com/2</link>
                <guid>2</guid>
              </item>
              <item>
                <title>3</title>
              </item>
              <item>
                <guid>4</guid>
              </item>
              <item>
                <title>5</title>
                <link>https://example.com/5</link>
                <guid></guid>
              </item>
            </channel>
          </rss>`
          )
        )
      ),
      {
        error: undefined,
        hasNext: false,
        isLoading: false,
        list: [
          {
            full: 'Post 1 XSS',
            media: undefined,
            originId: 'https://example.com/1',
            publishedAt: 1672531200,
            title: '1 XSS',
            url: 'https://example.com/1'
          },
          {
            full: undefined,
            media: undefined,
            originId: '2',
            publishedAt: undefined,
            title: '2',
            url: 'https://example.com/2'
          },
          {
            full: undefined,
            media: undefined,
            originId: '4',
            publishedAt: undefined,
            title: undefined,
            url: undefined
          },
          {
            full: undefined,
            media: undefined,
            originId: 'https://example.com/5',
            publishedAt: undefined,
            title: '5',
            url: 'https://example.com/5'
          }
        ],
        unchanged: false
      }
    )
  })

  test('parses language', async () => {
    let task = createDownloadTask()
    let langs: (string | undefined)[] = []
    for (let lang of ['en-us', ' zh_TW ', 'English', 'en-a']) {
      let page = loaders.rss.getPosts(
        task,
        'https://example.com/news/',
        exampleRss(
          `<?xml version="1.0"?>
          <rss version="2.0">
            <channel>
              <language>${lang}</language>
              <item><guid>1</guid></item>
            </channel>
          </rss>`
        )
      )
      await page.loading
      langs.push(page.get().list[0]!.lang)
    }
    deepEqual(langs, ['en-US', 'zh-TW', undefined, undefined])
  })

  test('loads text to parse posts', async () => {
    expectRequest('https://example.com/news/').andRespond(
      200,
      `<?xml version="1.0"?>
        <rss version="2.0">
          <channel>
            <title>Feed</title>
            <item>
              <title>1</title>
              <link>https://example.com/1</link>
            </item>
          </channel>
        </rss>`,
      'application/rss+xml'
    )

    let task = createDownloadTask()
    let page = loaders.rss.getPosts(task, 'https://example.com/news/')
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
          media: undefined,
          originId: 'https://example.com/1',
          publishedAt: undefined,
          title: '1',
          url: 'https://example.com/1'
        }
      ],
      unchanged: false
    })
  })

  test('parses media', async () => {
    let task = createDownloadTask()
    deepEqual(
      await loadedPostsValue(
        loaders.rss.getPosts(
          task,
          'https://example.com/news/',
          exampleRss(
            `<?xml version="1.0"?>
            <rss
              xmlns:atom="http://www.w3.org/2005/Atom"
              xmlns:content="http://purl.org/rss/1.0/modules/content/"
              xmlns:dc="http://purl.org/dc/elements/1.1/"
              xmlns:media="http://search.yahoo.com/mrss/"
              version="2.0"
            >
              <channel>
                <title>Feed</title>
                <item>
                  <title>1 <b>XSS</b></title>
                  <link>https://example.com/1</link>
                  <media:content
                    medium="image"
                    url="https://example.com/image_from_media_content.webp"
                  />
                  <description>Post 1 <b>XSS</b></description>
                  <pubDate>Mon, 01 Jan 2023 00:00:00 GMT</pubDate>
                </item>
                <item>
                  <title>2</title>
                  <link>https://example.com/2</link>
                  <media:content medium="image" type="image/png">
                    <media:thumbnail url="https://example.com/thumbnail.png" />
                  </media:content>
                  <description>2 text</description>
                  <pubDate>Mon, 01 Jan 2023 00:00:00 GMT</pubDate>
                </item>
                <item>
                  <title>3</title>
                  <link>https://example.com/3</link>
                  <enclosure url="https://example.com/image.jpg"
                    length="1024" type="image/jpeg"/>
                    <media:content
                      medium="image"
                      url="https://example.com/image.jpg"
                    >
                      <media:description> Cat </media:description>
                    </media:content>
                  <description>
                    &lt;img src="https://example.com/img.webp"/&gt;
                  </description>
                  <pubDate>Mon, 01 Jan 2023 00:00:00 GMT</pubDate>
                </item>
                <item>
                  <title>4</title>
                  <link>https://example.com/4</link>
                  <media:group>
                    <media:content
                      type="video/mp4"
                      url="https://example.com/video.mp4"
                    >
                      <media:title>Video</media:title>
                    </media:content>
                    <media:thumbnail url="https://example.com/poster.png" />
                  </media:group>
                  <pubDate>Mon, 01 Jan 2023 00:00:00 GMT</pubDate>
                </item>
              </channel>
            </rss>`
          )
        )
      ),
      {
        error: undefined,
        hasNext: false,
        isLoading: false,
        list: [
          {
            full: 'Post 1 XSS',
            media: [
              {
                type: 'image',
                url: 'https://example.com/image_from_media_content.webp'
              }
            ],
            originId: 'https://example.com/1',
            publishedAt: 1672531200,
            title: '1 XSS',
            url: 'https://example.com/1'
          },
          {
            full: '2 text',
            media: [
              { type: 'image/png', url: 'https://example.com/thumbnail.png' }
            ],
            originId: 'https://example.com/2',
            publishedAt: 1672531200,
            title: '2',
            url: 'https://example.com/2'
          },
          {
            full:
              '\n                    ' +
              '<img src="https://example.com/img.webp"/>' +
              '\n                  ',
            media: [
              {
                type: 'image/jpeg',
                url: 'https://example.com/image.jpg',
                alt: 'Cat'
              },
              {
                fromText: true,
                type: 'image',
                url: 'https://example.com/img.webp'
              }
            ],
            originId: 'https://example.com/3',
            publishedAt: 1672531200,
            title: '3',
            url: 'https://example.com/3'
          },
          {
            full: undefined,
            media: [
              {
                type: 'video/mp4',
                url: 'https://example.com/video.mp4',
                name: 'Video',
                poster: 'https://example.com/poster.png'
              }
            ],
            originId: 'https://example.com/4',
            publishedAt: 1672531200,
            title: '4',
            url: 'https://example.com/4'
          }
        ],
        unchanged: false
      }
    )
  })

  test('reads full post, episode cover and image sizes', async () => {
    let list = loaders.rss.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleRss(
        `<?xml version="1.0"?>
          <rss
            xmlns:content="http://purl.org/rss/1.0/modules/content/"
            xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
            xmlns:media="http://search.yahoo.com/mrss/"
            xmlns:other="https://example.com/other"
            version="2.0"
          >
            <channel>
              <item>
                <link>https://example.com/1</link>
                <description><![CDATA[<p>Summary</p>]]></description>
                <other:encoded>Wrong</other:encoded>
                <content:encoded><![CDATA[
                  <p>Full</p>
                  <img src="/a-300.jpg" alt="A"
                    srcset="/a-300.jpg 300w, /a-1200.jpg 1200w, /a-600.jpg 600w">
                  <img src="/b.jpg" width="400" srcset="/b@2x.jpg 2x">
                ]]></content:encoded>
                <itunes:image href="https://example.com/episode.jpg" />
                <media:thumbnail url="https://example.com/thumbnail.jpg" />
              </item>
              <item>
                <link>https://example.com/2</link>
                <description><![CDATA[<p>Same</p>]]></description>
                <content:encoded><![CDATA[<p>Same</p>]]></content:encoded>
              </item>
              <item>
                <link>https://example.com/3</link>
                <description><![CDATA[<p>Only description</p>]]></description>
                <content:encoded>  </content:encoded>
              </item>
            </channel>
          </rss>`
      )
    )
    await list.loading
    let posts = list.get().list
    deepEqual(
      posts.map(i => [i.full?.replace(/\s+/g, ' ').trim(), i.intro]),
      [
        [
          '<p>Full</p> <img src="https://example.com/a-300.jpg" alt="A" ' +
            'srcset="https://example.com/a-300.jpg 300w, ' +
            'https://example.com/a-1200.jpg 1200w, ' +
            'https://example.com/a-600.jpg 600w"> ' +
            '<img src="https://example.com/b.jpg" width="400" ' +
            'srcset="https://example.com/b@2x.jpg 2x">',
          '<p>Summary</p>'
        ],
        ['<p>Same</p>', undefined],
        ['<p>Only description</p>', undefined]
      ]
    )
    deepEqual(posts[0]!.media, [
      { type: 'image', url: 'https://example.com/thumbnail.jpg' },
      { type: 'image', url: 'https://example.com/episode.jpg' },
      {
        alt: 'A',
        copies: [
          { url: 'https://example.com/a-300.jpg', width: 300 },
          { url: 'https://example.com/a-600.jpg', width: 600 }
        ],
        fromText: true,
        type: 'image',
        url: 'https://example.com/a-1200.jpg'
      },
      {
        copies: [{ url: 'https://example.com/b.jpg', width: 400 }],
        fromText: true,
        type: 'image',
        url: 'https://example.com/b@2x.jpg'
      }
    ])
  })

  test('resolves images by xml:base and site root', async () => {
    let posts = loaders.rss.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleRss(
        `<?xml version="1.0"?>
        <rss version="2.0">
          <channel>
            <item xml:base="https://cdn.example.com/files/">
              <link>https://example.com/posts/1</link>
              <description><![CDATA[<img src="a.png" alt="">]]></description>
            </item>
            <item>
              <link>https://example.com/posts/2</link>
              <description><![CDATA[<img src="/b.png" alt=" Cat "><img class="emoji" src="/e.png">]]></description>
            </item>
          </channel>
        </rss>`
      )
    )
    await posts.loading
    deepEqual(
      posts.get().list.map(i => [i.full, i.media]),
      [
        [
          '<img src="https://cdn.example.com/files/a.png" alt="">',
          [
            {
              fromText: true,
              type: 'image',
              url: 'https://cdn.example.com/files/a.png'
            }
          ]
        ],
        [
          '<img src="https://example.com/b.png" alt=" Cat ">' +
            '<img class="emoji" src="https://example.com/e.png">',
          [
            {
              alt: 'Cat',
              fromText: true,
              type: 'image',
              url: 'https://example.com/b.png'
            }
          ]
        ]
      ]
    )
  })

  test('resolves lazy-load images', async () => {
    let posts = loaders.rss.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleRss(
        `<?xml version="1.0"?>
        <rss version="2.0">
          <channel>
            <item xml:base="https://cdn.example.com/files/">
              <link>https://example.com/posts/1</link>
              <description><![CDATA[
                <img src="p.gif" data-src="a.png" data-srcset="a.png 1x, b.png 2x">
                <img data-lazy-src="c.png" data-lazy-srcset="d.png 2x">
                <picture><source data-srcset="e.avif"><img data-original="f.png"></picture>
              ]]></description>
            </item>
          </channel>
        </rss>`
      )
    )
    await posts.loading
    deepEqual(
      posts.get().list.map(i => [i.full!.trim(), i.media]),
      [
        [
          '<img src="https://cdn.example.com/files/a.png" ' +
            'srcset="https://cdn.example.com/files/a.png 1x, ' +
            'https://cdn.example.com/files/b.png 2x">\n' +
            '                <img src="https://cdn.example.com/files/c.png" ' +
            'srcset="https://cdn.example.com/files/d.png 2x">\n' +
            '                <picture><source ' +
            'srcset="https://cdn.example.com/files/e.avif">' +
            '<img src="https://cdn.example.com/files/f.png"></picture>',
          [
            {
              fromText: true,
              type: 'image',
              url: 'https://cdn.example.com/files/b.png'
            },
            {
              fromText: true,
              type: 'image',
              url: 'https://cdn.example.com/files/d.png'
            },
            {
              fromText: true,
              type: 'image',
              url: 'https://cdn.example.com/files/f.png'
            }
          ]
        ]
      ]
    )
  })

  test('resolves links and media', async () => {
    let posts = loaders.rss.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleRss(
        `<?xml version="1.0"?>
        <rss version="2.0">
          <channel>
            <item>
              <link>https://example.com/posts/1</link>
              <description><![CDATA[<p><a href="/page">A</a><sup id="ref1"><a href="#fn1">1</a></sup><a href="#top">B</a></p><video src="a.mp4"><track src="/a.vtt"></video><ol><li id="fn1"><a href="#ref1">C</a></li></ol>]]></description>
            </item>
            <item>
              <link>https://example.com/posts/2</link>
              <description><![CDATA[<p><a href="https://other.com/">A</a></p>]]></description>
            </item>
          </channel>
        </rss>`
      )
    )
    await posts.loading
    deepEqual(
      posts.get().list.map(i => i.full),
      [
        '<p><a href="https://example.com/page">A</a>' +
          '<sup id="ref1"><a href="#fn1">1</a></sup>' +
          '<a href="https://example.com/posts/1#top">B</a></p>' +
          '<video src="https://example.com/posts/a.mp4">' +
          '<track src="https://example.com/a.vtt"></video>' +
          '<ol><li id="fn1"><a href="#ref1">C</a></li></ol>',
        '<p><a href="https://other.com/">A</a></p>'
      ]
    )
  })

  test('resolves media URLs by the feed URL', async () => {
    let posts = loaders.rss.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleRss(
        `<?xml version="1.0"?>
        <rss
          xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
          xmlns:media="http://search.yahoo.com/mrss/"
          version="2.0"
        >
          <channel>
            <item>
              <link>https://other.com/posts/1</link>
              <enclosure url="/a.mp3" type="audio/mpeg" />
              <enclosure url="http://[broken" type="image/png" />
              <media:thumbnail url="img/b.jpg" />
              <itunes:image href="/c.jpg" />
            </item>
          </channel>
        </rss>`
      )
    )
    await posts.loading
    deepEqual(posts.get().list[0]!.media, [
      { type: 'audio/mpeg', url: 'https://example.com/a.mp3' },
      { type: 'image', url: 'https://example.com/img/b.jpg' },
      { type: 'image', url: 'https://example.com/c.jpg' }
    ])
  })

  test('removes scripts before resolving links', async () => {
    let posts = loaders.rss.getPosts(
      createDownloadTask(),
      'https://svelte.dev/blog/rss.xml',
      exampleRss(
        `<?xml version="1.0"?>
        <rss version="2.0">
          <channel>
            <item>
              <link>https://svelte.dev/blog/1</link>
              <description><![CDATA[<p>A</p><script async src="//cdn.changelog.com/embed.js"></script><script src="/logogen.js"></script>]]></description>
            </item>
          </channel>
        </rss>`
      )
    )
    await posts.loading
    deepEqual(
      posts.get().list.map(i => i.full),
      ['<p>A</p>']
    )
  })

  test('checks relative images by HTTP', async () => {
    expectRequest('https://example.com/posts/1/a.png').andRespond(200)
    let posts = loaders.rss.getPosts(
      createDownloadTask(),
      'https://example.com/feed',
      exampleRss(
        `<?xml version="1.0"?>
        <rss version="2.0">
          <channel>
            <item>
              <link>https://example.com/posts/1/</link>
              <description><![CDATA[<img src="a.png">]]></description>
            </item>
            <item>
              <link>https://example.com/posts/2/</link>
              <description><![CDATA[<img src="b.png">]]></description>
            </item>
          </channel>
        </rss>`
      )
    )
    await posts.loading
    deepEqual(
      posts.get().list.map(i => i.full),
      [
        '<img src="https://example.com/posts/1/a.png">',
        '<img src="https://example.com/posts/2/b.png">'
      ]
    )
  })

  test('uses site root for broken relative images', async () => {
    expectRequest(
      'https://www.linux.org.ru/news/development/images/1/500px.jpg'
    ).andRespond(404)
    let posts = loaders.rss.getPosts(
      createDownloadTask(),
      'https://www.linux.org.ru/section-rss.jsp?section=1',
      exampleRss(
        `<?xml version="1.0"?>
        <rss version="2.0">
          <channel>
            <item>
              <link>https://www.linux.org.ru/news/development/1</link>
              <description><![CDATA[
                <img src="https://www.linux.org.ru/images/1/1000px.jpg"
                  srcset="images/1/500px.jpg 500w,
                    https://www.linux.org.ru/images/1/original.png 900w">
              ]]></description>
            </item>
            <item>
              <link>https://www.linux.org.ru/news/development/2</link>
              <description><![CDATA[<img src="images/2/a.jpg">]]></description>
            </item>
          </channel>
        </rss>`
      )
    )
    await posts.loading
    deepEqual(
      posts.get().list.map(i => i.full?.trim()),
      [
        '<img src="https://www.linux.org.ru/images/1/1000px.jpg" ' +
          'srcset="https://www.linux.org.ru/images/1/500px.jpg 500w,\n' +
          '                    ' +
          'https://www.linux.org.ru/images/1/original.png 900w">',
        '<img src="https://www.linux.org.ru/images/2/a.jpg">'
      ]
    )
  })
  test('returns post source', async () => {
    let xml = `<?xml version="1.0"?>
    <rss version="2.0">
      <channel>
        <title>Feed</title>
        <item>
          <title>First Post</title>
          <link>https://example.com/1</link>
          <guid>post-1</guid>
          <description>Content 1</description>
        </item>
        <item>
          <title>First Post</title>
          <link>https://example.com/1</link>
          <guid>post-1</guid>
          <description>Content 1</description>
        </item>
        <item>
          <title>Second Post</title>
          <link>https://example.com/2</link>
          <guid>post-2</guid>
          <description>Content 2</description>
        </item>
      </channel>
    </rss>`

    expectRequest('https://example.com/feed').andRespond(
      200,
      xml,
      'application/rss+xml'
    )
    equal(
      await loaders.rss.getPostSource(
        testFeed({ url: 'https://example.com/feed' }),
        'post-2'
      ),
      `<item>
          <title>Second Post</title>
          <link>https://example.com/2</link>
          <guid>post-2</guid>
          <description>Content 2</description>
        </item>`
    )

    expectRequest('https://example.com/feed').andRespond(
      200,
      xml,
      'application/rss+xml'
    )
    equal(
      await loaders.rss.getPostSource(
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
            <rss version="2.0">
              <channel>
                <title>Feed</title>
                <item>
                  <title>Test Post</title>
                  <link>https://example.com/1</link>
                </item>
              </channel>
            </rss>`,
            {
              headers: {
                'Content-Type': 'application/rss+xml',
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

    let page1 = loaders.rss.getPosts(task, 'https://example.com/news/')
    await page1.loading
    equal(page1.get().list.length, 1)

    let page2 = loaders.rss.getPosts(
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
