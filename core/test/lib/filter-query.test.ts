import { deepEqual, equal } from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  type FilterAnswer,
  type FilterSource,
  parseFilterQuery,
  prepareFilterQuery,
  printFilterQuery,
  type QueryNode,
  setupEnvironment,
  toFilterPost
} from '../../index.ts'
import { getTestEnvironment, setupNodeDom } from '../utils.ts'

setupNodeDom()
setupEnvironment(getTestEnvironment())

function check(
  query: string,
  source: FilterSource,
  sample = false
): FilterAnswer {
  return prepareFilterQuery(query)(toFilterPost(source, undefined, sample))
}

function print(query: string): string {
  let parsed = parseFilterQuery(query)
  if (!parsed.valid) throw new Error(`${query}: ${parsed.error.code}`)
  return printFilterQuery(parsed.tree)
}

function error(query: string): unknown {
  let parsed = parseFilterQuery(query)
  if (parsed.valid) throw new Error(`${query} is valid`)
  return parsed.error
}

describe('filter query', () => {
  test('prints queries in one form', () => {
    equal(print('"erid" OR "#ad"'), '"erid" or "#ad"')
    equal(
      print('  is:repost   And NOT  "svelte" '),
      'is:repost and not "svelte"'
    )
    equal(print('"a" or "b" and "c"'), '"a" or ("b" and "c")')
    equal(print('("a" or "b") and "c"'), '("a" or "b") and "c"')
    equal(print('(("a" and "b")) and ("c")'), '"a" and "b" and "c"')
    equal(print('"a" or ("b" or "c")'), '"a" or "b" or "c"')
    equal(print('not ("a" or "b")'), 'not ("a" or "b")')
    equal(print('not not "a"'), 'not not "a"')
    equal(print('Has:Photo and IS:"repost"'), 'has:photo and is:repost')
    equal(
      print('title:weekly and text:photo*'),
      'title:"weekly" and text:"photo*"'
    )
    equal(
      print('title:a\\b and title:a\\\\b'),
      'title:"a\\\\b" and title:"a\\\\b"'
    )
    equal(print('title:a\\*'), 'title:"a\\*"')
    equal(print('link:"youtube.com"'), 'link:youtube.com')
    equal(
      print('link:https://youtube.com/watch'),
      'link:https://youtube.com/watch'
    )
    equal(print('length:<500 and media:>3'), 'length:<500 and media:>3')
    equal(print('"  many   spaces "'), '"many spaces"')
    equal(print('"a\\"b\\\\c\\*d\\ne"'), '"a\\"b\\\\c\\*d\\\\ne"')
    equal(print('"a"and"b"'), '"a" and "b"')
    equal(
      print('about:politics and future:"x y" and size:>1'),
      'about:politics and future:"x y" and size:>1'
    )
  })

  test('returns errors with positions', () => {
    deepEqual(error(''), { code: 'empty', position: 0 })
    deepEqual(error('   '), { code: 'empty', position: 0 })
    deepEqual(error('"a" or erid'), { code: 'text', position: 7 })
    deepEqual(error('"a" or "b'), { code: 'quote', position: 7 })
    deepEqual(error('"a\\'), { code: 'quote', position: 0 })
    deepEqual(error('""'), { code: 'emptyText', position: 0 })
    deepEqual(error('" * "'), { code: 'emptyText', position: 0 })
    deepEqual(error('title:*'), { code: 'emptyText', position: 6 })
    deepEqual(error('title:'), { code: 'value', position: 6 })
    deepEqual(error('title: "a"'), { code: 'value', position: 6 })
    deepEqual(error('a.b:c'), { code: 'name', position: 0 })
    deepEqual(error(':c'), { code: 'name', position: 0 })
    deepEqual(error('length:<5a'), { code: 'number', position: 8 })
    deepEqual(error('length:500'), { code: 'number', position: 7 })
    deepEqual(error('title:<5'), { code: 'value', position: 6 })
    deepEqual(error('has:<5'), { code: 'value', position: 4 })
    deepEqual(error('lang:"e n"'), { code: 'value', position: 5 })
    deepEqual(error('has:photoo'), {
      code: 'value',
      position: 4,
      values: ['audio', 'gif', 'link', 'media', 'photo', 'video', 'warning']
    })
    deepEqual(error('"a" "b"'), { code: 'operator', position: 4 })
    deepEqual(error('"a" ("b")'), { code: 'operator', position: 4 })
    deepEqual(error('"a" not "b"'), { code: 'operator', position: 4 })
    deepEqual(error('"a" and'), { code: 'expected', position: 7 })
    deepEqual(error('not  '), { code: 'expected', position: 3 })
    deepEqual(error('and "a"'), { code: 'expected', position: 0 })
    deepEqual(error('()'), { code: 'expected', position: 1 })
    deepEqual(error('("a"'), { code: 'paren', position: 0 })
    deepEqual(error('"a")'), { code: 'extraParen', position: 3 })
    deepEqual(error('"a".repeat'), { code: 'text', position: 3 })
    deepEqual(error(`${'('.repeat(21)}"a"${')'.repeat(21)}`), {
      code: 'depth',
      position: 20
    })
    equal(print(`${'('.repeat(20)}"a"${')'.repeat(20)}`), '"a"')
    deepEqual(error(Array(101).fill('"a"').join(' or ')), {
      code: 'terms',
      position: 700
    })
    equal(parseFilterQuery(Array(100).fill('"a"').join(' or ')).valid, true)
    deepEqual(error(`"${'a'.repeat(1999)}"`), { code: 'long', position: 2000 })
    deepEqual(error('include(text)'), { code: 'text', position: 0 })
  })

  test('skips comments', () => {
    equal(
      print('# Ads\n"erid" or # Russian ads\n"#ad" # and "#реклама"'),
      '"erid" or "#ad"'
    )
    equal(print('link:a.com/#x'), 'link:a.com/#x')
    deepEqual(error('# only comment'), { code: 'empty', position: 0 })
    deepEqual(error('# comment\n"a" "b"'), { code: 'operator', position: 14 })
  })

  test('closes old parser bug with object keys', () => {
    equal(check('constructor:x', { title: 'a' }), undefined)
    equal(check('tostring:x or valueof:y', { title: 'a' }), undefined)
    equal(check('__proto__:x', { title: 'a' }), undefined)
  })

  test('prints and parses random trees back', () => {
    let terms: QueryNode[] = [
      { name: null, type: 'term', value: { text: 'a b\\"c', type: 'string' } },
      { name: 'has', type: 'term', value: { type: 'word', word: 'photo' } },
      {
        name: 'length',
        type: 'term',
        value: { compare: '<', number: 10, type: 'compare' }
      },
      { name: 'title', type: 'term', value: { text: 'x*', type: 'string' } },
      { name: 'future', type: 'term', value: { type: 'word', word: 'a:b' } }
    ]
    let seed = 1
    function random(max: number): number {
      seed = (seed * 16807) % 2147483647
      return seed % max
    }
    function build(depth: number): QueryNode {
      let kind = depth > 3 ? 0 : random(4)
      if (kind === 0) return terms[random(terms.length)]!
      if (kind === 1) return { part: build(depth + 1), type: 'not' }
      let type: 'and' | 'or' = kind === 2 ? 'and' : 'or'
      let parts: QueryNode[] = []
      for (let i = 0; i < 2 + random(2); i++) {
        let part = build(depth + 1)
        if (part.type === type) {
          parts.push(...part.parts)
        } else {
          parts.push(part)
        }
      }
      return { parts, type }
    }
    for (let i = 0; i < 300; i++) {
      let tree = build(0)
      let parsed = parseFilterQuery(printFilterQuery(tree))
      deepEqual(parsed, { tree, valid: true })
    }
  })

  test('matches whole words', () => {
    equal(check('"ad"', { full: '<p>Buy bread</p>' }), false)
    equal(check('"ad"', { full: '<p>An AD here</p>' }), true)
    equal(check('"ad"', { full: 'ad' }), true)
    equal(check('"ad"', { full: 'ad2' }), false)
    equal(check('"ad"', { full: '(ad)' }), true)
    equal(check('"#ad"', { full: 'x#ad' }), true)
    equal(check('"#ad"', { full: '#adv' }), false)
    equal(check('"ad!"', { full: 'ad!x' }), true)
    equal(check('"erid"', { full: 'Érid erid' }), true)
    equal(check('"érid"', { full: 'Érid' }), true)
    equal(check('"érid"', { full: 'xérid' }), false)
    equal(check('"новости"', { full: 'Новости дня' }), true)
    equal(check('"нов"', { full: 'Новости дня' }), false)
    equal(check('"東京"', { full: '東京都に行く' }), true)
    equal(check('"ad"', { full: '東京ad' }), true)
    equal(check('"a b"', { full: '<p>a</p>\n<p>  b</p>' }), true)
    equal(check('"a b"', { full: 'a&nbsp;b' }), true)
    equal(check('"a b"', { intro: 'a', title: 'b' }), false)
    equal(check('"1 < 2"', { title: '1 &lt; 2' }), true)
    equal(check('"strong"', { full: '<strong>Hi</strong>' }), false)
    equal(check('"hidden"', { full: '<script>hidden</script>a' }), false)
  })

  test('supports star', () => {
    equal(check('"photo*"', { full: 'Photography' }), true)
    equal(check('"photo*"', { full: 'photo' }), true)
    equal(check('"photo*"', { full: 'telephoto' }), false)
    equal(check('"*coin*"', { full: 'Bitcoins' }), true)
    equal(check('"*coin"', { full: 'Bitcoins' }), false)
    equal(check('"a*b"', { full: 'axxbyy axb' }), true)
    equal(check('"a*b"', { full: 'axxbyy' }), false)
    equal(check('"a*b"', { full: 'a b' }), false)
    equal(check('"a*b*c"', { full: 'abbbbbbc' }), true)
    equal(check('"a\\*b"', { full: 'a*b' }), true)
    equal(check('"a\\*b"', { full: 'axb' }), false)
    equal(check('"a\\\\b"', { full: 'a\\b' }), true)
    equal(check('"a\\"b"', { full: 'a"b' }), true)
    equal(check('"нов*"', { full: 'Новости' }), true)
    equal(check('"н*сти"', { full: 'Новости' }), true)
    equal(check('"*a*a*a*a*a*b"', { full: 'a'.repeat(5000) }), false)
  })

  test('searches text everywhere the user reads', () => {
    equal(check('"x"', { title: 'x' }), true)
    equal(check('"x"', { intro: 'x' }), true)
    equal(check('"x"', { full: 'x' }), true)
    equal(check('"x"', { quoted: { full: 'x' } }), true)
    equal(check('"x"', { quoted: { title: 'x' } }), true)
    equal(check('"x"', { quoted: { warning: 'x' } }), true)
    equal(
      check('"x"', { quoted: { poll: { options: [{ title: 'x' }] } } }),
      true
    )
    equal(
      check('"x"', { quoted: { preview: { description: 'x', url: 'a' } } }),
      true
    )
    equal(check('"x"', { preview: { title: 'x', url: 'a' } }), true)
    equal(check('"x"', { preview: { description: 'x', url: 'a' } }), true)
    equal(check('"x"', { media: [{ alt: 'x', type: 'image' }] }), true)
    equal(check('"x"', { media: [{ alt: 'x', type: 'image' }] }, true), false)
    equal(check('"x"', { media: [{ type: 'image' }] }), false)
    equal(check('"x"', { poll: { options: [{ title: 'x' }] } }), true)
    equal(check('"x"', { warning: 'x' }), true)
    equal(check('"x"', { author: { title: 'x' } }), false)
    equal(check('"x"', {}), false)
  })

  test('searches text in one field', () => {
    let post: FilterSource = {
      author: { title: 'Alice', url: 'https://mastodon.social/@alicebot' },
      full: '<p>full</p>',
      intro: 'intro',
      media: [{ alt: 'alt', type: 'image' }],
      poll: { options: [{ title: 'poll' }] },
      preview: { title: 'preview', url: 'https://a.com' },
      quoted: { full: 'quote' },
      title: 'title',
      warning: 'warning'
    }
    equal(check('title:"title"', post), true)
    equal(check('title:"intro"', post), false)
    equal(check('text:"intro" and text:"full"', post), true)
    equal(check('text:"title"', post), false)
    equal(check('quote:"quote"', post), true)
    equal(check('quote:"full"', post), false)
    equal(check('preview:"preview"', post), true)
    equal(check('alt:"alt"', post), true)
    equal(check('alt:"alt"', post, true), undefined)
    equal(check('alt:"alt"', {}), false)
    equal(check('poll:"poll"', post), true)
    equal(check('author:"alice"', post), true)
    equal(check('author:"alicebot"', post), true)
    equal(check('author:"bot"', post), false)
    equal(check('author:"x"', {}), false)
    equal(check('"warning" and not text:"warning"', post), true)
  })

  test('checks links', () => {
    let post: FilterSource = {
      full:
        '<a href="https://www.YouTube.com/watch?v=1">v</a>' +
        '<a href="https://mastodon.social/@a" class="u-url mention">@a</a>' +
        '<a href="https://mastodon.social/tags/b" class="hashtag">#b</a>' +
        '<a href="/relative">r</a>',
      preview: { url: 'https://youtu.be/1' }
    }
    equal(check('link:youtube.com', post), true)
    equal(check('link:https://www.youtube.com/', post), true)
    equal(check('link:youtube.com/watch', post), true)
    equal(check('link:youtube.com/shorts', post), false)
    equal(check('link:tube.com', post), false)
    equal(check('link:youtu.be', post), true)
    equal(check('link:mastodon.social', post), false)
    equal(check('link:m.youtube.com', post), false)
    equal(
      check('link:youtube.com', { full: '<a href="https://m.youtube.com/">' }),
      true
    )
    equal(check('link:youtube.com', {}), false)
    equal(check('has:link', post), true)
    equal(check('has:link', { preview: { url: 'https://a.com' } }), true)
    equal(check('has:link', { intro: '<a href="https://a.com">a</a>' }), true)
    equal(
      check('has:link', {
        full: '<a class="mention" href="https://a.com">a</a>'
      }),
      false
    )
    equal(check('has:link', {}), false)
  })

  test('checks flags', () => {
    equal(check('is:repost', { repostedBy: { title: 'a' } }), true)
    equal(check('is:repost', {}), false)
    equal(check('is:quote', { quoted: {} }), true)
    equal(check('is:quote', {}), false)
    equal(check('is:reply', { replied: {} }), true)
    equal(check('is:reply', { replied: null }), false)
    equal(check('is:thread', { threadId: '1' }), true)
    equal(check('is:thread', { selfReplyTo: '1' }), true)
    equal(check('is:thread', { signals: { threadSize: 2 } }), true)
    equal(check('is:thread', { signals: { threadSize: 1 } }), false)
    equal(check('is:thread', {}), false)
    equal(check('is:thread', { threadId: '1' }, true), undefined)
    equal(check('is:poll', { poll: { options: [] } }), true)
    equal(check('is:poll', {}), false)
    equal(check('is:paid', { paid: true }), true)
    equal(check('is:paid', { paid: null }), false)
    equal(check('is:story', { story: true }), true)
    equal(check('is:story', { story: null }), false)
    equal(check('is:edited', { updatedAt: -1 }), true)
    equal(check('is:edited', { updatedAt: null }), false)
    equal(check('has:warning', { warning: 'a' }), true)
    equal(check('has:warning', {}), false)
  })

  test('checks media', () => {
    let photo = { type: 'image/jpeg' }
    let sticker = { type: 'image;mode=sticker' }
    let gif = { type: 'video;mode=gif' }
    let imageGif = { type: 'image/gif' }
    let video = { type: 'video/mp4' }
    let audio = { type: 'audio/mpeg' }
    equal(check('has:media', { media: [audio] }), true)
    equal(check('has:media', { media: [] }), false)
    equal(check('has:media', {}), false)
    equal(check('has:photo', { media: [photo] }), true)
    equal(check('has:photo', { media: [sticker, gif, imageGif] }), false)
    equal(check('has:gif', { media: [gif] }), true)
    equal(check('has:gif', { media: [imageGif] }), true)
    equal(check('has:gif', { media: [photo, video] }), false)
    equal(check('has:video', { media: [video] }), true)
    equal(check('has:video', { media: [gif] }), false)
    equal(check('has:audio', { media: [audio] }), true)
    equal(check('has:audio', { media: [video] }), false)
    equal(check('media:>1', { media: [photo, video] }), true)
    equal(check('media:>1', { media: [photo] }), false)
    equal(check('media:<1', {}), true)
  })

  test('checks language and length', () => {
    equal(check('lang:en', { lang: 'en' }), true)
    equal(check('lang:EN', { lang: 'en-US' }), true)
    equal(check('lang:en', { lang: 'eng' }), false)
    equal(check('lang:en', {}), false)
    equal(check('length:<5', { full: '<b>abcd</b>', intro: 'too long' }), true)
    equal(check('length:<5', { intro: 'abcde' }), false)
    equal(check('length:>4', { intro: 'abcde' }), true)
    equal(check('length:>5', { intro: 'a  b  c' }), false)
    equal(check('length:<1', {}), true)
  })

  test('checks category and source', () => {
    let post = toFilterPost({}, { category: 'Tech News', via: 'mastodon' })
    equal(prepareFilterQuery('category:"tech news"')(post), true)
    equal(prepareFilterQuery('category:news')(post), true)
    equal(prepareFilterQuery('category:"games"')(post), false)
    equal(prepareFilterQuery('via:Mastodon')(post), true)
    equal(prepareFilterQuery('via:rss')(post), false)
    equal(check('category:"tech" or via:rss', {}), undefined)
    deepEqual(parseFilterQuery('via:x'), {
      error: {
        code: 'value',
        position: 4,
        values: ['bluesky', 'mastodon', 'rss', 'telegram']
      },
      valid: false
    })
  })

  test('answers with three values', () => {
    let post: FilterSource = { title: 'a' }
    equal(check('future:x', post), undefined)
    equal(check('not future:x', post), undefined)
    equal(check('future:x and "b"', post), false)
    equal(check('future:x and "a"', post), undefined)
    equal(check('future:x or "a"', post), true)
    equal(check('future:x or "b"', post), undefined)
    equal(check('"a" and "b"', post), false)
    equal(check('"a" or "b"', post), true)
    equal(check('"b" or "c"', post), false)
    equal(check('not "a"', post), false)
    equal(check('include(a)', post), undefined)
  })

  test('builds visible text once', () => {
    let post = toFilterPost({ full: '<p>a</p>' }, undefined)
    equal(prepareFilterQuery('"a"')(post), true)
    equal(post.html.size, 1)
    equal(prepareFilterQuery('length:<5 and link:a.com')(post), false)
    equal(post.html.size, 1)
  })
})
