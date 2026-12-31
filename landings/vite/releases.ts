import { marked } from 'marked'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { Plugin } from 'vite'

import { addNonBreaking, escapeXml, replaceTemplate } from './docs.ts'
import { loadLabels } from './locales.ts'
import {
  getLocalPath,
  getMarkdownPath,
  isTranslated,
  parsePage,
  TRANSLATIONS
} from './pages.ts'

const ROOT = join(import.meta.dirname, '..', '..')
// Vite names the result file by the page path inside `landings/`
const PAGES = join(import.meta.dirname, '..', 'releases')
const ORIGIN = 'https://slowreader.app'

export const LABELS = {
  all: 'All releases',
  feed: 'Atom feed',
  feedTitle: 'Slow Reader releases',
  overview: 'Overview',
  previous: 'Previous release',
  release: 'Release {version}',
  releases: 'Releases'
}

export interface Release {
  changes: string
  date: string
  lines?: { added: number; removed: number }
  version: string
}

interface Changelog {
  all: Release[]
  t: (label: string) => string
  locale: string
  translated: Release[]
}

export function parseChangelog(markdown: string): Release[] {
  return markdown
    .split(/^## /m)
    .slice(1)
    .map(section => {
      let match = section.match(
        /^(\S+)\n\n_(\d{4}-\d{2}-\d{2})(?: · \+(\d+) −(\d+))?_\n(.*)$/s
      )
      if (!match) {
        throw new Error(`Release has no date: ${section.split('\n')[0]}`)
      }
      return {
        // Translation keeps there the hash of the English release
        changes: match[5]!.replace(/<!-- en: \w+ -->\s*$/, '').trim(),
        date: match[2]!,
        lines: match[3]
          ? { added: Number(match[3]), removed: Number(match[4]) }
          : undefined,
        version: match[1]!
      }
    })
}

function getChangelogFile(locale: string): string {
  return join(ROOT, locale === 'en' ? 'CHANGELOG.md' : `CHANGELOG.${locale}.md`)
}

function readReleases(locale: string): Release[] {
  let file = getChangelogFile(locale)
  return existsSync(file) ? parseChangelog(readFileSync(file, 'utf8')) : []
}

async function readChangelog(locale: string): Promise<Changelog> {
  return {
    all: readReleases('en'),
    locale,
    t: await loadLabels(locale),
    translated: readReleases(locale)
  }
}

function localizeChanges(
  { locale, translated }: Changelog,
  release: Release
): { changes: string; locale: string } {
  let local = translated.find(i => i.version === release.version)
  return local
    ? { changes: local.changes, locale }
    : { changes: release.changes, locale: 'en' }
}

function findPrevious(
  { all }: Changelog,
  release: Release
): Release | undefined {
  return all[all.findIndex(i => i.version === release.version) + 1]
}

function toHtml(markdown: string, locale: string): string {
  return addNonBreaking(marked.parse(markdown, { async: false }), locale)
}

let changelogs = ['en', ...TRANSLATIONS].filter(locale =>
  isTranslated({ locale, path: '/releases' })
)

export const releasePages = changelogs.flatMap(locale => {
  let suffix = locale === 'en' ? '' : `.${locale}`
  return ['index', ...readReleases(locale).map(i => i.version)].map(name =>
    join(PAGES, `${name}${suffix}.html`)
  )
})

function toIntlLocale(locale: string): string {
  return locale === 'en' ? 'en-US' : locale
}

function formatLines(count: number, locale: string): string {
  return count.toLocaleString(toIntlLocale(locale))
}

function versionHtml(version: string): string {
  return version.replace(
    /^(\d+\.)(\d{4})(\d{2})(\d{2})(.*)$/,
    '<span class="releases_major">$1</span>$2' +
      '<span class="releases_month">$3</span>$4' +
      '<span class="releases_patch">$5</span>'
  )
}

function formatDate(release: Release, locale: string): string {
  return new Date(release.date).toLocaleDateString(toIntlLocale(locale), {
    dateStyle: 'long',
    timeZone: 'UTC'
  })
}

function compareUrl(release: Release, prev: Release): string {
  return `https://github.com/hplush/slowreader/compare/${prev.version}...${release.version}`
}

function releaseMarkdown(
  changelog: Changelog,
  release: Release,
  title: string,
  level: 1 | 2
): string {
  let { locale } = changelog
  let prev = findPrevious(changelog, release)
  let lines =
    release.lines && prev
      ? ` · [+${formatLines(release.lines.added, locale)} ` +
        `−${formatLines(release.lines.removed, locale)}](${compareUrl(release, prev)})`
      : ''
  let { changes } = localizeChanges(changelog, release)
  if (level === 1) changes = changes.replace(/^### /gm, '## ')
  return (
    `${'#'.repeat(level)} ${title}\n\n` +
    `_${formatDate(release, locale)}${lines}_\n\n${changes}\n`
  )
}

function getReleasePath(locale: string, release: Release): string {
  return getLocalPath({ locale, path: `/releases/${release.version}` })
}

function listMarkdown(changelog: Changelog): string {
  let { all, t } = changelog
  return (
    `# ${t(LABELS.releases)}\n\n` +
    all
      .map(i => {
        let path = getReleasePath(localizeChanges(changelog, i).locale, i)
        return releaseMarkdown(changelog, i, `[${i.version}](${path})`, 2)
      })
      .join('\n')
  )
}

function renderRelease(
  changelog: Changelog,
  release: Release,
  title: string,
  tag: 'h1' | 'h2'
): string {
  let { locale } = changelog
  let prev = findPrevious(changelog, release)
  let side = tag === 'h1' ? 'h2' : 'h3'
  let text = localizeChanges(changelog, release)
  let lang = text.locale === locale ? '' : ` lang="${text.locale}"`
  let [intro, ...sections] = toHtml(text.changes, text.locale).split(
    /<h3>(.*?)<\/h3>/
  )
  let rows = intro!.trim()
    ? [`<div class="releases_text"${lang}>${intro}</div>`]
    : []
  for (let i = 0; i < sections.length; i += 2) {
    rows.push(
      `<${side} class="releases_side"${lang}>${sections[i]}</${side}>` +
        `<div class="releases_text"${lang}>${sections[i + 1]}</div>`
    )
  }
  let lines =
    release.lines && prev
      ? '<a class="releases_lines" ' +
        `href="${compareUrl(release, prev)}">` +
        '<span class="releases_added">' +
        `+${formatLines(release.lines.added, locale)}</span> ` +
        '<span class="releases_removed">' +
        `−${formatLines(release.lines.removed, locale)}</span></a>`
      : ''
  return (
    '<article class="releases_release">' +
    `<time class="releases_date" datetime="${release.date}">${formatDate(release, locale)}</time>` +
    `<div class="releases_head"><${tag} class="releases_version">${title}</${tag}>` +
    `${lines}</div>${rows.join('')}</article>`
  )
}

function renderList(changelog: Changelog): string {
  let { all, t } = changelog
  let feed = escapeXml(t(LABELS.feed))
  return (
    `<div class="releases"><h1>${escapeXml(t(LABELS.releases))}` +
    `<a class="releases_feed" href="/releases.atom" title="${feed}">` +
    `<svg aria-label="${feed}" role="img" viewBox="4 4 16 16">` +
    '<path d="M6.18,15.64A2.18,2.18 0 0,1 8.36,17.82C8.36,19 7.38,20 6.18,20C5,20 4,19 4,17.82A2.18,2.18 0 0,1 6.18,15.64M4,4.44A15.56,15.56 0 0,1 19.56,20H16.73A12.73,12.73 0 0,0 4,7.27V4.44M4,10.1A9.9,9.9 0 0,1 13.9,20H11.07A7.07,7.07 0 0,0 4,12.93V10.1Z" />' +
    '</svg></a></h1>' +
    all
      .map(i =>
        renderRelease(
          changelog,
          i,
          `<a href="/releases/${i.version}">${versionHtml(i.version)}</a>`,
          'h2'
        )
      )
      .join('') +
    '</div>'
  )
}

function renderPage(changelog: Changelog, release: Release): string {
  let { t, translated } = changelog
  let prev = translated[translated.indexOf(release) + 1]
  let previous = prev
    ? `<a class="releases_page is-previous" href="/releases/${prev.version}">` +
      '<span class="releases_label">' +
      `<span class="releases_arrow">←</span>${escapeXml(t(LABELS.previous))}</span>` +
      `<span>${versionHtml(prev.version)}</span></a>`
    : ''
  return (
    '<div class="releases">' +
    renderRelease(
      changelog,
      release,
      escapeXml(t(LABELS.release)).replace(
        '{version}',
        versionHtml(release.version)
      ),
      'h1'
    ) +
    `<nav class="releases_pages">${previous}` +
    '<a class="releases_page is-end" href="/releases">' +
    `<span class="releases_label">${escapeXml(t(LABELS.overview))}</span>` +
    `${escapeXml(t(LABELS.all))}</a></nav></div>`
  )
}

// CHANGELOG has only a day, readers need unique time to sort same-day releases
function releaseTime(release: Release): string {
  let patch = Number(release.version.split('.').at(-1))
  return new Date(Date.parse(release.date) + patch * 1000)
    .toISOString()
    .replace('.000', '')
}

function renderAtom(changelog: Changelog): string {
  let { all, locale, t } = changelog
  let list = ORIGIN + getLocalPath({ locale, path: '/releases' })
  let entries = all.map(i => {
    let text = localizeChanges(changelog, i)
    let url = ORIGIN + getReleasePath(text.locale, i)
    return `
  <entry${text.locale === locale ? '' : ` xml:lang="${text.locale}"`}>
    <title>${i.version}</title>
    <id>${ORIGIN}/releases/${i.version}</id>
    <link href="${url}" />
    <updated>${releaseTime(i)}</updated>
    <content type="html">${escapeXml(
      toHtml(text.changes, text.locale)
    )}</content>
  </entry>`
  })
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${locale}">
  <title>${escapeXml(t(LABELS.feedTitle))}</title>
  <id>${list}</id>
  <link href="${list}" />
  <link rel="self" href="${list}.atom" />
  <icon>${ORIGIN}/icon.svg</icon>
  <author><name>Slow Reader</name></author>
  <updated>${releaseTime(all[0]!)}</updated>${entries.join('')}
</feed>
`
}

export function releases(): Plugin {
  return {
    enforce: 'pre',

    async generateBundle() {
      for (let locale of changelogs) {
        let changelog = await readChangelog(locale)
        let list = getLocalPath({ locale, path: '/releases' }).slice(1)
        this.emitFile({
          fileName: `${list}.atom`,
          source: renderAtom(changelog),
          type: 'asset'
        })
        this.emitFile({
          fileName: `${list}.md`,
          source: listMarkdown(changelog),
          type: 'asset'
        })
        for (let release of changelog.translated) {
          this.emitFile({
            fileName: `${list}/${release.version}.md`,
            source: releaseMarkdown(
              changelog,
              release,
              changelog.t(LABELS.release).replace('{version}', release.version),
              1
            ),
            type: 'asset'
          })
        }
      }
    },

    async load(id) {
      if (!releasePages.includes(id)) return null
      let template = join(import.meta.dirname, '..', 'layout', 'layout.html')
      this.addWatchFile(template)
      let page = parsePage(id)
      this.addWatchFile(getChangelogFile('en'))
      this.addWatchFile(getChangelogFile(page.locale))
      let layout = readFileSync(template, 'utf8')
      let changelog = await readChangelog(page.locale)
      let { t, translated } = changelog
      let release = translated.find(i => i.version === basename(page.path))
      return replaceTemplate(
        layout.replace(
          '</head>',
          '  <link rel="stylesheet" href="../layout/releases.css" />\n' +
            '    <link rel="alternate" type="application/atom+xml" ' +
            `title="${escapeXml(t(LABELS.feedTitle))}" href="/releases.atom" />\n` +
            '  </head>'
        ),
        release
          ? {
              content: renderPage(changelog, release),
              markdown: getMarkdownPath(page),
              title: t(LABELS.release).replace('{version}', release.version)
            }
          : {
              content: renderList(changelog),
              markdown: getMarkdownPath(page),
              title: t(LABELS.releases)
            }
      )
    },

    name: 'releases',

    resolveId(id) {
      return releasePages.includes(id) ? id : null
    }
  }
}
