import type { Plugin } from 'vite'

const LANDINGS = ['root/root.html', 'rss/rss.html']

export function inlineCss(): Plugin {
  return {
    enforce: 'post',

    generateBundle(options, bundle) {
      for (let name of LANDINGS) {
        let landing = bundle[name]
        if (!landing || landing.type !== 'asset') continue
        landing.source = landing.source
          .toString()
          .replace(
            /<link rel="stylesheet"[^>]*href="\/([^"]+\.css)"[^>]*>/g,
            (link, file: string) => {
              let css = bundle[file]
              if (!css || css.type !== 'asset') return link
              delete bundle[file]
              return `<style>${css.source.toString()}</style>`
            }
          )
      }
    },
    name: 'inline-css'
  }
}
