import { LOCALES } from '@slowreader/api'

import { RELEASES_FEED } from '../feed.ts'
import { locale, getLocalePath } from '../i18n.ts'
import { addMessages } from '../messages/index.ts'
import { atom } from './atom.ts'
import type { Loader } from './common.ts'

function getReleasesUrl(code: string): string {
  return new URL(getLocalePath(code, '/releases.atom'), RELEASES_FEED).href
}

/**
 * Changelog of the app. Database always has the URL of the English feed,
 * since user can change the language at any time.
 */
export const releases: Loader = {
  ...atom,
  detectFeedInPage() {
    return false
  },
  getMineLinksFromText() {
    return []
  },
  getPosts(task, url, text, last) {
    return atom.getPosts(task, getReleasesUrl(locale.get()), text, last)
  },
  getPostSource(feed, originId) {
    let url = getReleasesUrl(locale.get())
    return atom.getPostSource({ ...feed, url }, originId)
  },
  getOpmlUrl() {
    return getReleasesUrl(locale.get())
  },
  getSuggestedLinksFromText() {
    return []
  },
  isMineUrl(task, url) {
    if (!LOCALES.some(code => getReleasesUrl(code) === url.href)) {
      return false
    }
    let title = addMessages.get().releasesTitle
    return Promise.resolve({ title, url: RELEASES_FEED })
  },
  async loadFeedData(task) {
    let data = await atom.loadFeedData(task, getReleasesUrl(locale.get()))
    let title = addMessages.get().releasesTitle
    return data && { ...data, title, url: RELEASES_FEED }
  }
}
