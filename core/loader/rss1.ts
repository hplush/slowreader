import {
  downloadText,
  type DownloadTask,
  type TextResponse
} from '../lib/download.ts'
import { onlyWebLink } from '../lib/html.ts'
import { type ParsedPost, uniqueMedia } from '../post.ts'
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
  toAbsoluteUrl,
  toLang,
  toTime
} from './common.ts'

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#'
const RSS = 'http://purl.org/rss/1.0/'
const DC = 'http://purl.org/dc/elements/1.1/'

function findRoot(text: TextResponse): Element | undefined {
  let root = text.parseXml().documentElement
  if (root.localName === 'RDF' && root.namespaceURI === RDF) {
    return root
  } else {
    return undefined
  }
}

function getOriginId(item: Element): string | undefined {
  return (
    item.getAttributeNS(RDF, 'about') ||
    findOwnChild(item, 'link')?.textContent.trim() ||
    undefined
  )
}

function parsePostSources(text: TextResponse): Element[] {
  return [...(findRoot(text)?.children ?? [])].filter(i => {
    return i.localName === 'item' && i.namespaceURI === RSS && getOriginId(i)
  })
}

function parsePosts(
  task: DownloadTask,
  text: TextResponse
): Promise<ParsedPost[]> {
  let resolveUrls = createUrlsResolver(task)
  let lang = toLang(
    findOwnChild(findOwnChild(findRoot(text), 'channel', RSS), 'language', DC)
      ?.textContent
  )
  return Promise.all(
    parsePostSources(text).map(async item => {
      let content =
        findOwnChild(
          item,
          'encoded',
          'http://purl.org/rss/1.0/modules/content/'
        ) ?? findOwnChild(item, 'description')
      let url = findOwnChild(item, 'link')?.textContent.trim() || undefined
      let full = await resolveUrls(
        content?.textContent ?? undefined,
        findXmlBase(content ?? null, text.url),
        url ?? text.url
      )
      let date = findOwnChild(item, 'date', DC)
      return {
        full,
        ...(lang && { lang }),
        media: uniqueMedia([
          ...findMRSS(item, findXmlBase(item, text.url) ?? text.url),
          ...findMediaInText(full)
        ]),
        originId: getOriginId(item)!,
        publishedAt: toTime(date?.textContent),
        title: findOwnChild(item, 'title')?.textContent ?? undefined,
        url
      }
    })
  )
}

export const rss1: Loader = {
  getMineLinksFromText(text) {
    let type = 'application/rdf+xml'
    return [
      ...findHeaderLinks(text, type),
      ...findDocumentLinks(text, type),
      ...findAnchorHrefs(text, /\.rdf(\?|$)/i)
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
    return parsePostSources(xml).find(i => getOriginId(i) === originId)
      ?.outerHTML
  },

  getSiteUrl(text) {
    let link = findOwnChild(
      findOwnChild(findRoot(text), 'channel', RSS),
      'link'
    )
    return onlyWebLink(link?.textContent, text.url)
  },

  getSuggestedLinksFromText() {
    return []
  },

  async loadFeedData(task, url, opts = {}) {
    let text = opts.response ?? (await task.text(url))
    let root = findRoot(text)
    // RSS 1.0 keeps <image> next to <channel>, not inside
    let image = findOwnChild(findOwnChild(root, 'image', RSS), 'url')
    return {
      avatar: await findFeedIcon(
        task,
        url,
        toAbsoluteUrl(image?.textContent, text.url)
      ),
      title:
        findOwnChild(findOwnChild(root, 'channel', RSS), 'title')
          ?.textContent ?? '',
      url
    }
  },

  detectFeedInPage(task, text) {
    let channel = findOwnChild(findRoot(text), 'channel', RSS)
    if (channel) {
      return { title: findOwnChild(channel, 'title')?.textContent ?? '' }
    } else {
      return false
    }
  },

  isMineUrl() {
    return undefined
  }
}
