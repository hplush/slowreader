import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, describe, test } from 'node:test'

import {
  getImageFile,
  parseDocument,
  parseRichTranslation,
  removeTrackers,
  sanitizeDOM,
  saveDataMode,
  setupEnvironment,
  truncateDOM
} from '../../index.ts'
import { getTestEnvironment, setupNodeDom } from '../utils.ts'

setupNodeDom()
setupEnvironment(getTestEnvironment())

function truncate(html: string, min: number, max: number): string {
  let body = parseDocument(html).body
  truncateDOM(body, min, max)
  return body.innerHTML
}

function sanitize(html: string): string {
  return sanitizeDOM(html).innerHTML
}

describe('html', () => {
  afterEach(() => {
    removeTrackers.set(true)
    saveDataMode.set('auto')
  })

  test('sanitizes HTML', () => {
    equal(
      sanitize(
        '<script>alert("XSS")</script>' +
          '<b>Safe</b>' +
          '<form></form>' +
          '<iframe//src=jAva&Tab;script:alert(3)>'
      ),
      '<b>Safe</b>'
    )
    equal(sanitize('A <post-marker>…</post-marker>'), 'A …')
  })

  test('keeps only attributes of the content', () => {
    equal(
      sanitize(
        '<figure style="position: relative" class="image" id="menu">' +
          '<img src="https://example.com/a.jpg" alt="A" width="10" ' +
          'style="position: absolute" data-id="1" aria-hidden="true" ' +
          'background="https://example.com/b.jpg" tabindex="0">' +
          '</figure>' +
          '<p popover="auto" role="button" name="x">' +
          '<a href="https://example.com/" title="B" ' +
          'popovertarget="menu" commandfor="menu" command="show-modal">' +
          'Link</a></p>'
      ),
      '<figure><img src="https://example.com/a.jpg" alt="A" width="10" ' +
        'loading="eager" decoding="async">' +
        '</figure><p><a href="https://example.com/" title="B">Link</a></p>'
    )
  })

  test('keeps only emoji, spoiler, and hashtag classes', () => {
    equal(
      sanitize(
        '<p class="emoji">A<img class="emoji big" src="https://a.com/e.png">' +
          '<img class="photo" src="https://a.com/p.png"></p>'
      ),
      '<p>A<img class="emoji" src="https://a.com/e.png" loading="eager" ' +
        'decoding="async"><img src="https://a.com/p.png" loading="eager" ' +
        'decoding="async"></p>'
    )
    equal(
      sanitize(
        '<p class="spoiler"><span class="big spoiler">A</span>' +
          '<span class="emoji">B</span><b class="spoiler">C</b>' +
          '<span class="hashtag big">#D</span><b class="hashtag">E</b>' +
          '<a class="mention hashtag" href="https://a.social/tags/f">#F</a></p>'
      ),
      '<p><span class="spoiler">A</span><span>B</span><b>C</b>' +
        '<span class="hashtag">#D</span><b>E</b>' +
        '<a class="hashtag" href="https://a.social/tags/f">#F</a></p>'
    )
  })

  test('keeps picture sources', () => {
    equal(
      sanitize(
        '<picture><source srcset="https://example.com/dark.avif" ' +
          'type="image/avif" media="(prefers-color-scheme: dark)">' +
          '<img src="https://example.com/a.jpg"></picture>'
      ),
      '<picture><source srcset="https://example.com/dark.avif" ' +
        'type="image/avif" media="(prefers-color-scheme: dark)">' +
        '<img src="https://example.com/a.jpg" loading="eager" ' +
        'decoding="async"></picture>'
    )
  })

  test('keeps absolute URLs', () => {
    equal(
      sanitize(
        '<a href="https://other.com/page">Link</a>' +
          '<a href="mailto:test@example.com">Email</a>' +
          '<img srcset="https://example.com/a.jpg 1x, ' +
          'https://example.com/b.jpg 2x">'
      ),
      '<a href="https://other.com/page">Link</a>' +
        '<a href="mailto:test@example.com">Email</a>' +
        '<img srcset="https://example.com/a.jpg 1x, ' +
        'https://example.com/b.jpg 2x" loading="eager" decoding="async">'
    )
  })

  test('keeps loader URL schema only in images', () => {
    equal(
      sanitize(
        '<img src="telegram:5/8/0" width="800">' +
          '<a href="telegram:5/8/0">Link</a>' +
          '<video src="telegram:5/8/0"></video>'
      ),
      '<img src="telegram:5/8/0" width="800" loading="eager" ' +
        'decoding="async"><a>Link</a>' +
        '<video controls="" preload="none"></video>'
    )
  })

  test('removes relative URLs', () => {
    equal(
      sanitize(
        '<p>Text <a href="/path">Link</a> more</p>' +
          '<p>Text <img src="image.png"> more</p>' +
          '<img src="https://example.com/a.jpg" ' +
          'srcset="https://example.com/a.jpg 1x, b.jpg 2x">'
      ),
      '<p>Text  more</p><p>Text  more</p>' +
        '<img src="https://example.com/a.jpg" loading="eager" ' +
        'decoding="async">'
    )
  })

  test('removes hidden content and tracking pixels', () => {
    equal(
      sanitize(
        '<p>Text</p><p hidden>SEO</p>' +
          '<div style="color: red; display:none">Share</div>' +
          '<span style="VISIBILITY: hidden">Tracking</span>' +
          '<img src="https://example.com/t.gif" width="1" height="1">' +
          '<img src="https://example.com/a.gif" width="1" height="10">'
      ),
      '<p>Text</p><img src="https://example.com/a.gif" width="1" ' +
        'height="10" loading="eager" decoding="async">'
    )
  })

  test('removes templates', () => {
    let html =
      '<p>A</p><template shadowrootmode="open"><style>p{}</style>' +
      '<Template><img src="https://example.com/a.png"></Template>B' +
      '</template><p>C</p>'
    equal(sanitize(html), '<p>A</p><p>C</p>')
    equal(parseDocument(html).body.innerHTML, '<p>A</p><p>C</p>')
    equal(
      parseDocument('<a><template>B</template></a>', 'text/xml').documentElement
        .outerHTML,
      '<a><template>B</template></a>'
    )
  })

  test('keeps tracking pixels by settings', () => {
    removeTrackers.set(false)
    equal(
      sanitize(
        '<p hidden>SEO</p>' +
          '<img src="https://example.com/t.gif" width="1" height="1">'
      ),
      '<img src="https://example.com/t.gif" width="1" height="1" ' +
        'loading="eager" decoding="async">'
    )
  })

  test('prefixes IDs for footnotes', () => {
    equal(
      sanitize(
        '<p id="intro">Text<sup id="ref1"><a href="#fn1">1</a></sup>' +
          '<a href="#missing">A</a></p>' +
          '<ol><li id="fn1">Note <a href="#ref1">↩</a></li></ol>' +
          '<h2 id="cookie">Title</h2>'
      ),
      '<p>Text<sup id="user-content-ref1">' +
        '<a href="#user-content-fn1">1</a></sup></p>' +
        '<ol><li id="user-content-fn1">Note ' +
        '<a href="#user-content-ref1">↩</a></li></ol>' +
        '<h2 id="user-content-cookie">Title</h2>'
    )
  })

  test('sets media behavior', () => {
    equal(
      sanitize(
        '<video src="https://example.com/a.mp4" autoplay preload="auto">' +
          '<track src="https://example.com/a.vtt" kind="subtitles" ' +
          'srclang="en" label="EN" default></video>' +
          '<audio src="https://example.com/a.mp3" controls></audio>' +
          '<img src="https://example.com/a.jpg" loading="eager" ' +
          'fetchpriority="high">'
      ),
      '<video src="https://example.com/a.mp4" controls="" preload="none">' +
        '<track src="https://example.com/a.vtt" kind="subtitles" ' +
        'srclang="en" label="EN" default=""></video>' +
        '<audio src="https://example.com/a.mp3" controls="" ' +
        'preload="none"></audio>' +
        '<img src="https://example.com/a.jpg" loading="eager" ' +
        'decoding="async">'
    )
  })

  test('delays media loading in Save Data mode', () => {
    saveDataMode.set('on')
    let node = sanitizeDOM(
      '<picture><source srcset="https://a.com/1.avif">' +
        '<img src="https://a.com/1.jpg" srcset="https://a.com/2.jpg 2x">' +
        '</picture>' +
        '<img src="https://a.com/3.jpg">' +
        '<img class="emoji" src="https://a.com/e.png" alt=":)">' +
        '<video poster="https://a.com/p.jpg" src="https://a.com/v.mp4"></video>'
    )
    equal(node.querySelectorAll('[src^="https://a.com/"]').length, 1)
    equal(node.querySelectorAll('[srcset], [poster], .emoji').length, 0)
    let [first, second] = node.querySelectorAll('img')
    equal(first!.getAttribute('data-src'), 'https://a.com/1.jpg')
    equal(first!.getAttribute('data-srcset'), 'https://a.com/2.jpg 2x')
    equal(second!.getAttribute('data-src'), 'https://a.com/3.jpg')
    equal(
      node.querySelector('source')!.getAttribute('data-srcset'),
      'https://a.com/1.avif'
    )
    equal(node.textContent, ':)')
    equal(
      node.querySelector('video')!.getAttribute('src'),
      'https://a.com/v.mp4'
    )
  })

  test('keeps table column groups, time, and translate', () => {
    equal(
      sanitize(
        '<table><colgroup span="2"><col span="1"></colgroup></table>' +
          '<p><time datetime="2026-10-02">Today</time> ' +
          '<code translate="no">npm</code></p>'
      ),
      '<table><colgroup span="2"><col span="1"></colgroup></table>' +
        '<p><time datetime="2026-10-02">Today</time> ' +
        '<code translate="no">npm</code></p>'
    )
  })

  test('converts translation Markdown', () => {
    equal(
      parseRichTranslation('- list\n- items\n\n<b>A</b>B'),
      '<ul><li>list</li>\n<li>items</li></ul><p>AB</p>'
    )
  })

  test('converts links in translation', () => {
    equal(
      parseRichTranslation('[Link] to example', 'https://example.com'),
      '<a href="https://example.com">Link</a> to example'
    )
  })

  test('converts ** to strong', () => {
    equal(
      parseRichTranslation('This is **bold** text'),
      'This is <strong>bold</strong> text'
    )
  })

  test('combines list with strong syntax', () => {
    equal(
      parseRichTranslation('* **item one**\n* item **two**'),
      '<ul><li><strong>item one</strong></li>\n<li>item <strong>two</strong></li></ul>'
    )
  })

  test('truncates HTML at character limit', () => {
    equal(truncate('<p>Short text</p>', 0, 50), '<p>Short text</p>')
  })

  test('truncates HTML and closes tags', () => {
    equal(
      truncate(
        '<p>This is a very long paragraph that should be truncated</p>',
        10,
        25
      ),
      '<p>This is a very long <post-marker>…</post-marker></p>'
    )
  })

  test('truncates HTML at paragraph boundary', () => {
    equal(
      truncate(
        '<p>First paragraph with enough text to be over min.</p><p>Second paragraph that will exceed the max limit.</p>',
        40,
        80
      ),
      '<p>First paragraph with enough text to be over min.</p><p><post-marker>…</post-marker></p>'
    )
  })

  test('truncates HTML at double break', () => {
    equal(
      truncate(
        'Sentence one here.<br />\n<br />\nSecond part that is longer than limit',
        10,
        30
      ),
      'Sentence one here.<p><post-marker>…</post-marker></p>'
    )
  })

  test('truncates HTML inside inline tag', () => {
    equal(
      truncate(
        '<p>First sentence here.</p>' +
          '<p>Second <strong>part which is longer than the limit</strong></p>',
        10,
        30
      ),
      '<p>First sentence here.</p><p><post-marker>…</post-marker></p>'
    )
  })

  test('does not truncate HTML in the middle of the code', () => {
    equal(
      truncate(
        '<p>Any library meets you with this:</p>' +
          '<pre>npm install super-carousel</pre><p>and the next step:</p>',
        10,
        45
      ),
      '<p>Any library meets you with this:</p>' +
        '<p><post-marker>…</post-marker></p>'
    )
    equal(
      truncate(
        '<p>Install it:</p><pre>npm install super-carousel</pre>' +
          '<p>And then import the carousel into your script.</p>',
        10,
        45
      ),
      '<p>Install it:</p><pre>npm install super-carousel</pre>' +
        '<p><post-marker>…</post-marker></p>'
    )
    equal(
      truncate(
        '<p>Dynamic imports. Use <code>import.meta.resolve()</code> too</p>',
        10,
        30
      ),
      '<p>Dynamic imports. Use <post-marker>…</post-marker></p>'
    )
    equal(
      truncate(
        'Run it:<pre><code>npm install super-carousel</code></pre>',
        5,
        20
      ),
      'Run it:<post-marker>…</post-marker>'
    )
    equal(
      truncate('<pre>npm install super-carousel</pre>', 5, 15),
      '<pre>npm install <post-marker>…</post-marker></pre>'
    )
  })

  test('cuts long paragraph after short title', () => {
    equal(
      truncate(
        '<p><b>Title</b></p>' +
          '<p>First sentence of the text. Second sentence is long.</p>',
        20,
        40
      ),
      '<p><b>Title</b></p><p>First sentence of the text. ' +
        '<post-marker>…</post-marker></p>'
    )
  })

  test('does not truncate HTML at dot inside domain', () => {
    equal(
      truncate('<p>Visit lamardecitas.net for more information</p>', 10, 25),
      '<p>Visit lamardecitas.net <post-marker>…</post-marker></p>'
    )
  })

  test('marks cut when text before it fills the limit exactly', () => {
    equal(
      truncate('<p>12345</p><p>67890</p>', 0, 5),
      '<p>12345</p><p><post-marker>…</post-marker></p>'
    )
    equal(
      truncate('<p>12345</p><br />67890', 0, 5),
      '<p>12345</p><br><post-marker>…</post-marker>'
    )
  })

  test('handles nested tags when truncating at paragraph', () => {
    equal(
      truncate(
        '<div><p>First paragraph text here.</p><p>Second paragraph with <strong>bold</strong> text.</p></div>',
        20,
        30
      ),
      '<div><p>First paragraph text here.</p><p><post-marker>…</post-marker></p></div>'
    )
  })

  test('finds the widest file of an image', () => {
    function file(html: string): ReturnType<typeof getImageFile> {
      return getImageFile(parseDocument(html).querySelector('img')!)
    }
    deepEqual(file('<img src="a.jpg">'), { url: 'a.jpg' })
    equal(file('<img>'), undefined)
    deepEqual(file('<img data-src="a.jpg" data-srcset="b.jpg 2x">'), {
      url: 'b.jpg'
    })
    deepEqual(file('<img src="a.jpg" srcset="b.jpg, c.jpg 1x">'), {
      url: 'a.jpg'
    })
    deepEqual(file('<img src="a.jpg" width="50%" srcset="b.jpg 2x">'), {
      url: 'b.jpg'
    })
    deepEqual(
      file('<img src="a.jpg" width="100" srcset="a.jpg 1x, b.jpg 3x">'),
      { copies: [{ url: 'a.jpg', width: 100 }], url: 'b.jpg' }
    )
    deepEqual(
      file(
        '<picture><source media="(max-width: 100px)" srcset="crop.jpg 2000w">' +
          '<source srcset="b.avif 800w"><img src="a.jpg" srcset="a.jpg 400w">' +
          '</picture>'
      ),
      { copies: [{ url: 'a.jpg', width: 400 }], url: 'b.avif' }
    )
  })
})
