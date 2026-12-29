import type { Plugin } from 'vite'

const LANDINGS = /^(root\/root|rss\/rss)\..*html$/

export function inlineCss(): Plugin {
  return {
    enforce: 'post',

    generateBundle(options, bundle) {
      let inlined = new Set<string>()
      for (let [name, landing] of Object.entries(bundle)) {
        if (!LANDINGS.test(name) || landing.type !== 'asset') continue
        landing.source = landing.source
          .toString()
          .replace(
            /<link rel="stylesheet"[^>]*href="\/([^"]+\.css)"[^>]*>/g,
            (link, file: string) => {
              let css = bundle[file]
              if (!css || css.type !== 'asset') return link
              inlined.add(file)
              return `<style>${css.source.toString()}</style>`
            }
          )
      }
      for (let file of inlined) delete bundle[file]
    },
    name: 'inline-css'
  }
}
