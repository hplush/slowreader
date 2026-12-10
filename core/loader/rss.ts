import {
  downloadText,
  type DownloadTask,
  type TextResponse
} from '../lib/download.ts'
import { onlyWebLink } from '../lib/html.ts'
import { type ParsedPost, type PostMedia, uniqueMedia } from '../post.ts'
import { createPostsList } from '../posts-list.ts'
import { findMRSS } from './atom.ts'
import {
  createUrlsResolver,
  fetchIfModified,
  findAnchorHrefs,
  findDocumentLinks,
  findFeedIcon,
  findHeaderLinks,
  findMediaInText,
  findOwnChild,
  findXmlBase,
  type Loader,
  MIN_ICON_SIZE,
  toAbsoluteUrl,
  toLang,
  toTime
} from './common.ts'

function parsePostSources(text: TextResponse): Element[] {
  let document = text.parseXml()
  return [...document.querySelectorAll('item')].filter(
    item =>
      item.querySelector('guid')?.textContent ||
      item.querySelector('link')?.textContent
  )
}

function parsePosts(
  task: DownloadTask,
  text: TextResponse
): Promise<ParsedPost[]> {
  let resolveUrls = createUrlsResolver(task)
  let lang = toLang(
    text.parseXml().querySelector('channel > language')?.textContent
  )
  return Promise.all(
    parsePostSources(text).map(async item => {
      let url = item.querySelector('link')?.textContent ?? undefined
      function resolveText(
        element: Element | null
      ): Promise<string | undefined> {
        return resolveUrls(
          element?.textContent ?? undefined,
          findXmlBase(element, text.url),
          url ?? text.url
        )
      }
      let description = await resolveText(findOwnChild(item, 'description'))
      let encoded = findOwnChild(
        item,
        'encoded',
        'http://purl.org/rss/1.0/modules/content/'
      )
      let full = encoded?.textContent.trim()
        ? await resolveText(encoded)
        : description
      let intro = description?.trim() !== full?.trim() ? description : undefined

      let textMedia = findMediaInText(full)
      let postMedia: PostMedia[] = []
      let base = findXmlBase(item, text.url) ?? text.url
      let enclosures = item.querySelectorAll('enclosure')
      for (let enclosure of enclosures) {
        let enclosureUrl = toAbsoluteUrl(enclosure.getAttribute('url'), base)
        let type = enclosure.getAttribute('type')
        if (enclosureUrl && type) {
          postMedia.push({ type, url: enclosureUrl })
        }
      }
      postMedia = postMedia.concat(findMRSS(item, base))
      let cover = toAbsoluteUrl(
        findOwnChild(
          item,
          'image',
          'http://www.itunes.com/dtds/podcast-1.0.dtd'
        )?.getAttribute('href'),
        base
      )
      if (cover) postMedia.push({ type: 'image', url: cover })

      return {
        full,
        ...(intro && { intro }),
        ...(lang && { lang }),
        media: uniqueMedia([...postMedia, ...textMedia]),
        originId:
          item.querySelector('guid')?.textContent ||
          item.querySelector('link')!.textContent,
        publishedAt: toTime(item.querySelector('pubDate')?.textContent),
        title: findOwnChild(item, 'title')?.textContent ?? undefined,
        url
      }
    })
  )
}

export const rss: Loader = {
  getMineLinksFromText(text) {
    let type = 'application/rss+xml'
    let headerLinks = findHeaderLinks(text, type)
    return [
      ...headerLinks,
      ...findDocumentLinks(text, type),
      ...findAnchorHrefs(text, /\.rss|\/rss/i, /rss/i)
    ]
  },

  getPosts(task, url, text, last) {
    if (text) {
      return createPostsList(async () => [
        await parsePosts(task, text),
        undefined
      ])
    } else {
      return createPostsList(() =>
        fetchIfModified(task, url, last, async response => [
          await parsePosts(task, response),
          undefined
        ])
      )
    }
  },

  async getPostSource(feed, originId) {
    let xml = await downloadText(feed.url)
    return parsePostSources(xml).find(i => {
      return (
        i.querySelector('guid')?.textContent === originId ||
        i.querySelector('link')?.textContent === originId
      )
    })?.outerHTML
  },

  getSiteUrl(text) {
    let channel = text.parseXml().querySelector('rss > channel')
    let link = channel && findOwnChild(channel, 'link')
    return onlyWebLink(link?.textContent, text.url)
  },

  getSuggestedLinksFromText(text) {
    return [new URL('/rss', new URL(text.url).origin).href]
  },

  async loadFeedData(task, url, opts = {}) {
    let text = opts.response ?? (await task.text(url))
    let channel = text.parseXml().querySelector('channel')
    let image = channel?.querySelector(':scope > image')
    // WordPress puts 32×32 icon here, while the site has a bigger one
    let small = ['width', 'height'].some(side => {
      let size = parseInt(image?.querySelector(side)?.textContent ?? '')
      return size < MIN_ICON_SIZE
    })
    return {
      avatar: await findFeedIcon(
        task,
        url,
        small
          ? undefined
          : toAbsoluteUrl(image?.querySelector('url')?.textContent, text.url)
      ),
      title: channel?.querySelector(':scope > title')?.textContent ?? '',
      url
    }
  },

  detectFeedInPage(task, text) {
    let document = text.parseXml()
    if (document.firstElementChild?.nodeName === 'rss') {
      return {
        title: document.querySelector('channel > title')?.textContent ?? ''
      }
    } else {
      return false
    }
  },

  isMineUrl() {
    return undefined
  }
}
