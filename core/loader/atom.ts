import {
  downloadText,
  type DownloadTask,
  type TextResponse
} from '../lib/download.ts'
import { onlyWebLink } from '../lib/html.ts'
import { type ParsedPost, type PostMedia, uniqueMedia } from '../post.ts'
import { createPostsList, type PostsListResult } from '../posts-list.ts'
import {
  buildFullURL,
  createUrlsResolver,
  fetchIfModified,
  findAnchorHrefs,
  findDocumentLinks,
  findFeedIcon,
  findHeaderLinks,
  findMediaInText,
  findOwnChild,
  findXmlBase,
  findXmlLang,
  getUpdatedAt,
  type Loader,
  toAbsoluteUrl,
  toTime
} from './common.ts'

const MRSS = 'http://search.yahoo.com/mrss/'

export function findMRSS(element: Element, base: string): PostMedia[] {
  let result: PostMedia[] = []
  let mrss = element.getElementsByTagNameNS(MRSS, 'content')
  for (let content of mrss) {
    let type = content.getAttribute('type') ?? content.getAttribute('medium')
    let group =
      content.parentElement?.localName === 'group'
        ? [...content.parentElement.children]
        : []
    let poster = toAbsoluteUrl(
      (
        content.querySelector('thumbnail') ??
        group.find(i => i.localName === 'thumbnail')
      )?.getAttribute('url'),
      base
    )
    let url = toAbsoluteUrl(content.getAttribute('url'), base) ?? poster
    if (url && type) {
      let media: PostMedia = { type, url }
      let alt = content.querySelector('description')?.textContent.trim()
      let name = content.querySelector('title')?.textContent.trim()
      if (alt) media.alt = alt
      if (name) media.name = name
      if (poster && poster !== url) media.poster = poster
      result.push(media)
    }
  }
  if (result.length === 0) {
    let thumbnails = element.getElementsByTagNameNS(MRSS, 'thumbnail')
    for (let thumbnail of thumbnails) {
      let url = toAbsoluteUrl(thumbnail.getAttribute('url'), base)
      if (url) result.push({ type: 'image', url })
    }
  }
  return result
}

function removeNS(node: Element | undefined): string {
  let html = ''
  if (!node) return html

  node.childNodes.forEach(i => {
    let child = i as Element
    if (child.nodeType === 3 /* Node.TEXT_NODE */) {
      html += child.textContent
    } else if (child.nodeType === 1 /* Node.ELEMENT_NODE */) {
      let tagName = child.localName
      let attributes = Array.from(child.attributes)
        .map(attr => ` ${attr.localName}="${attr.value}"`)
        .join('')

      html += `<${tagName}${attributes}>${removeNS(child)}</${tagName}>`
    }
  })
  return html
}

function extractHtml(node: Element | null): string | undefined {
  if (!node) return undefined
  if (node.getAttribute('type') === 'xhtml') {
    return removeNS(node.children[0])
  } else {
    return node.textContent
  }
}

function parsePostSources(text: TextResponse): Element[] {
  let document = text.parseXml()
  return [...document.querySelectorAll('entry')].filter(
    entry => entry.querySelector('id')?.textContent
  )
}

function parsePosts(
  task: DownloadTask,
  text: TextResponse
): Promise<ParsedPost[]> {
  let resolveUrls = createUrlsResolver(task)
  return Promise.all(
    parsePostSources(text).map(async entry => {
      let content = findOwnChild(entry, 'content')
      let summary = entry.querySelector('summary')
      let url =
        entry
          .querySelector('link[rel=alternate], link:not([rel])')
          ?.getAttribute('href') ?? undefined

      let full = await resolveUrls(
        extractHtml(content),
        findXmlBase(content, text.url),
        url ?? text.url
      )

      let textMedia = findMediaInText(full)
      let postMedia: PostMedia[] = []
      let base = findXmlBase(entry, text.url) ?? text.url
      let enclosures = entry.querySelectorAll('link[rel=enclosure]')
      for (let enclosure of enclosures) {
        let enclosureUrl = toAbsoluteUrl(enclosure.getAttribute('href'), base)
        let type = enclosure.getAttribute('type')
        if (enclosureUrl && type) {
          let media: PostMedia = { type, url: enclosureUrl }
          let name = enclosure.getAttribute('title')
          if (name) media.name = name
          postMedia.push(media)
        }
      }
      postMedia = postMedia.concat(findMRSS(entry, base))

      let lang = findXmlLang(entry)
      let updatedAt = toTime(entry.querySelector('updated')?.textContent)
      let publishedAt =
        toTime(entry.querySelector('published')?.textContent) ?? updatedAt

      return {
        full,
        intro: await resolveUrls(
          extractHtml(summary),
          findXmlBase(summary, text.url),
          url ?? text.url
        ),
        ...(lang && { lang }),
        media: uniqueMedia([...postMedia, ...textMedia]),
        originId: entry.querySelector('id')!.textContent,
        publishedAt,
        title: findOwnChild(entry, 'title')?.textContent ?? undefined,
        updatedAt: getUpdatedAt(publishedAt, updatedAt),
        url
      }
    })
  )
}

async function parseFeed(
  task: DownloadTask,
  response: TextResponse
): Promise<PostsListResult> {
  let posts = await parsePosts(task, response)
  let document = response.parseXml()
  let nextPage = document.querySelector<HTMLLinkElement>('link[rel=next]')
  if (nextPage) {
    let nextUrl = buildFullURL(nextPage, response.url)
    return [posts, async () => parseFeed(task, await task.text(nextUrl))]
  } else {
    return [posts, undefined]
  }
}

export const atom: Loader = {
  getMineLinksFromText(text) {
    let type = 'application/atom+xml'
    let headerLinks = findHeaderLinks(text, type)
    let links = [
      ...headerLinks,
      ...findDocumentLinks(text, type),
      ...findAnchorHrefs(text, /feeds\.|feed\.|\.atom|\/atom/i, /feed|atom/i)
    ]
    if (links.length > 0) {
      return links
    } else {
      return [...findAnchorHrefs(text, /\.xml/i)]
    }
  },

  getPosts(task, url, text, last) {
    if (text) {
      return createPostsList(() => parseFeed(task, text))
    } else {
      return createPostsList(() =>
        fetchIfModified(task, url, last, response => parseFeed(task, response))
      )
    }
  },

  async getPostSource(feed, originId) {
    let xml = await downloadText(feed.url)
    return parsePostSources(xml).find(i => {
      return i.querySelector('id')?.textContent === originId
    })?.outerHTML
  },

  getSiteUrl(text) {
    let root = text.parseXml().documentElement
    // Atom’s link without `rel` is `alternate` too
    let link = [...root.children].find(i => {
      return (
        i.localName === 'link' &&
        i.namespaceURI === root.namespaceURI &&
        (i.getAttribute('rel') ?? 'alternate') === 'alternate'
      )
    })
    if (!link) return undefined
    return onlyWebLink(
      link.getAttribute('href'),
      findXmlBase(link, text.url) ?? text.url
    )
  },

  getSuggestedLinksFromText(text) {
    let { origin } = new URL(text.url)
    return [new URL('/feed', origin).href, new URL('/atom', origin).href]
  },

  async loadFeedData(task, url, opts = {}) {
    let text = opts.response ?? (await task.text(url))
    let document = text.parseXml()
    let icon = document.querySelector(':root > icon')
    return {
      avatar: await findFeedIcon(
        task,
        url,
        toAbsoluteUrl(
          icon?.textContent,
          findXmlBase(icon, text.url) ?? text.url
        )
      ),
      title: document.querySelector(':root > title')?.textContent ?? '',
      url
    }
  },

  detectFeedInPage(task, text) {
    let document = text.parseXml()
    if (document.firstElementChild?.nodeName === 'feed') {
      return {
        title: document.querySelector(':root > title')?.textContent ?? ''
      }
    } else {
      return false
    }
  },

  isMineUrl() {
    return undefined
  }
}
