// Top line meets browser bars and iOS strip above the viewport, and fills
// the hero until the photo loads

import { dirname, join } from 'node:path'
import type { Plugin } from 'postcss'
import sharp from 'sharp'

const CALL = /--top-color\(\s*['"]?([^'")]+)['"]?\s*\)/g

async function topLine(file: string): Promise<string> {
  let { width } = await sharp(file).metadata()
  // `stats()` reads the file, not the pipeline, so average by resizing to 1px
  let [red, green, blue] = await sharp(file)
    .extract({ height: 1, left: 0, top: 0, width })
    .resize(1, 1)
    .raw()
    .toBuffer()
  return `rgb(${red} ${green} ${blue})`
}

export async function replaceTopColor(
  text: string,
  dir: string
): Promise<string> {
  for (let [call, path] of text.matchAll(CALL)) {
    text = text.replace(call, await topLine(join(dir, path!)))
  }
  return text
}

export const topColor = {
  async Declaration(decl) {
    if (!decl.value.includes('--top-color(')) return
    decl.value = await replaceTopColor(
      decl.value,
      dirname(decl.source!.input.file!)
    )
  },
  postcssPlugin: 'top-color'
} satisfies Plugin
