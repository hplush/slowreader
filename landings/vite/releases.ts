import { marked } from 'marked'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { Plugin } from 'vite'

import { escapeXml, replaceTemplate, typograf } from './docs.ts'

const CHANGELOG = join(import.meta.dirname, '..', '..', 'CHANGELOG.md')
// Vite names the result file by the page path inside `landings/`
const PAGES = join(import.meta.dirname, '..', 'releases')
const ORIGIN = 'https://slowreader.app'

interface Release {
  changes: string
  date: string
  lines?: { added: number; removed: number }
  version: string
}

function parseChangelog(markdown: string): Release[] {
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
        changes: match[5]!.trim(),
        date: match[2]!,
        lines: match[3]
          ? { added: Number(match[3]), removed: Number(match[4]) }
          : undefined,
        version: match[1]!
      }
    })
}

function toHtml(markdown: string): string {
  return typograf.execute(marked.parse(markdown, { async: false }))
}

export const releasePages = [
  join(PAGES, 'index.html'),
  ...parseChangelog(readFileSync(CHANGELOG, 'utf8')).map(i =>
    join(PAGES, `${i.version}.html`)
  )
]

function versionHtml(version: string): string {
  return version.replace(
    /^(\d+\.)(\d{4})(\d{2})(\d{2})(.*)$/,
    '<span class="releases_major">$1</span>$2' +
      '<span class="releases_month">$3</span>$4' +
      '<span class="releases_patch">$5</span>'
  )
}

function formatDate(release: Release): string {
  return new Date(release.date).toLocaleDateString('en-US', {
    dateStyle: 'long',
    timeZone: 'UTC'
  })
}

function compareUrl(release: Release, prev: Release): string {
  return `https://github.com/hplush/slowreader/compare/${prev.version}...${release.version}`
}

function releaseMarkdown(
  release: Release,
  prev: Release | undefined,
  title: string,
  level: 1 | 2
): string {
  let lines =
    release.lines && prev
      ? ` · [+${release.lines.added.toLocaleString('en-US')} ` +
        `−${release.lines.removed.toLocaleString('en-US')}](${compareUrl(release, prev)})`
      : ''
  let changes =
    level === 1 ? release.changes.replace(/^### /gm, '## ') : release.changes
  return (
    `${'#'.repeat(level)} ${title}\n\n` +
    `_${formatDate(release)}${lines}_\n\n${changes}\n`
  )
}

function listMarkdown(all: Release[]): string {
  return (
    '# Releases\n\n' +
    all
      .map((i, index) =>
        releaseMarkdown(
          i,
          all[index + 1],
          `[${i.version}](/releases/${i.version})`,
          2
        )
      )
      .join('\n')
  )
}

function renderRelease(
  release: Release,
  prev: Release | undefined,
  title: string,
  tag: 'h1' | 'h2'
): string {
  let side = tag === 'h1' ? 'h2' : 'h3'
  let [intro, ...sections] = toHtml(release.changes).split(/<h3>(.*?)<\/h3>/)
  let rows = intro!.trim() ? [`<div class="releases_text">${intro}</div>`] : []
  for (let i = 0; i < sections.length; i += 2) {
    rows.push(
      `<${side} class="releases_side">${sections[i]}</${side}>` +
        `<div class="releases_text">${sections[i + 1]}</div>`
    )
  }
  let lines =
    release.lines && prev
      ? '<a class="releases_lines" ' +
        `href="${compareUrl(release, prev)}">` +
        '<span class="releases_added">' +
        `+${release.lines.added.toLocaleString('en-US')}</span> ` +
        '<span class="releases_removed">' +
        `−${release.lines.removed.toLocaleString('en-US')}</span></a>`
      : ''
  return (
    '<article class="releases_release">' +
    `<time class="releases_date" datetime="${release.date}">${formatDate(release)}</time>` +
    `<div class="releases_head"><${tag} class="releases_version">${title}</${tag}>` +
    `${lines}</div>${rows.join('')}</article>`
  )
}

function renderList(all: Release[]): string {
  return (
    '<div class="releases"><h1>Releases' +
    '<a class="releases_feed" href="/releases.atom" title="Atom feed">' +
    '<svg aria-label="Atom feed" role="img" viewBox="4 4 16 16">' +
    '<path d="M6.18,15.64A2.18,2.18 0 0,1 8.36,17.82C8.36,19 7.38,20 6.18,20C5,20 4,19 4,17.82A2.18,2.18 0 0,1 6.18,15.64M4,4.44A15.56,15.56 0 0,1 19.56,20H16.73A12.73,12.73 0 0,0 4,7.27V4.44M4,10.1A9.9,9.9 0 0,1 13.9,20H11.07A7.07,7.07 0 0,0 4,12.93V10.1Z" />' +
    '</svg></a></h1>' +
    all
      .map((i, index) =>
        renderRelease(
          i,
          all[index + 1],
          `<a href="/releases/${i.version}">${versionHtml(i.version)}</a>`,
          'h2'
        )
      )
      .join('') +
    '</div>'
  )
}

function renderPage(release: Release, prev: Release | undefined): string {
  let previous = prev
    ? `<a class="releases_page is-previous" href="/releases/${prev.version}">` +
      '<span class="releases_label">' +
      '<span class="releases_arrow">←</span>Previous release</span>' +
      `<span>${versionHtml(prev.version)}</span></a>`
    : ''
  return (
    '<div class="releases">' +
    renderRelease(
      release,
      prev,
      `Release ${versionHtml(release.version)}`,
      'h1'
    ) +
    `<nav class="releases_pages">${previous}` +
    '<a class="releases_page is-end" href="/releases">' +
    '<span class="releases_label">Overview</span>All releases</a></nav></div>'
  )
}

// CHANGELOG has only a day, readers need unique time to sort same-day releases
function releaseTime(release: Release): string {
  let patch = Number(release.version.split('.').at(-1))
  return new Date(Date.parse(release.date) + patch * 1000)
    .toISOString()
    .replace('.000', '')
}

function renderAtom(all: Release[]): string {
  let entries = all.map(i => {
    let url = `${ORIGIN}/releases/${i.version}`
    return `
  <entry>
    <title>${i.version}</title>
    <id>${url}</id>
    <link href="${url}" />
    <updated>${releaseTime(i)}</updated>
    <content type="html">${escapeXml(toHtml(i.changes))}</content>
  </entry>`
  })
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Slow Reader releases</title>
  <id>${ORIGIN}/releases</id>
  <link href="${ORIGIN}/releases" />
  <link rel="self" href="${ORIGIN}/releases.atom" />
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
      let all = parseChangelog(await readFile(CHANGELOG, 'utf8'))
      this.emitFile({
        fileName: 'releases.atom',
        source: renderAtom(all),
        type: 'asset'
      })
      this.emitFile({
        fileName: 'releases.md',
        source: listMarkdown(all),
        type: 'asset'
      })
      for (let [index, release] of all.entries()) {
        this.emitFile({
          fileName: `releases/${release.version}.md`,
          source: releaseMarkdown(
            release,
            all[index + 1],
            `Release ${release.version}`,
            1
          ),
          type: 'asset'
        })
      }
    },

    async load(id) {
      if (!releasePages.includes(id)) return null
      let template = join(import.meta.dirname, '..', 'layout', 'layout.html')
      this.addWatchFile(template)
      this.addWatchFile(CHANGELOG)
      let [layout, changelog] = await Promise.all([
        readFile(template, 'utf8'),
        readFile(CHANGELOG, 'utf8')
      ])
      let all = parseChangelog(changelog)
      let index = all.findIndex(i => i.version === basename(id, '.html'))
      let release = all[index]
      return replaceTemplate(
        layout.replace(
          '</head>',
          '  <link rel="stylesheet" href="../layout/releases.css" />\n' +
            '    <link rel="alternate" type="application/atom+xml" ' +
            'title="Slow Reader releases" href="/releases.atom" />\n' +
            '  </head>'
        ),
        release
          ? {
              content: renderPage(release, all[index + 1]),
              markdown: `/releases/${release.version}.md`,
              title: `Release ${release.version}`
            }
          : {
              content: renderList(all),
              markdown: '/releases.md',
              title: 'Releases'
            }
      )
    },

    name: 'releases',

    resolveId(id) {
      return releasePages.includes(id) ? id : null
    }
  }
}
