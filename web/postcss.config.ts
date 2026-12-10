import autoprefixer from 'autoprefixer'
import { join } from 'node:path'
import type { Config } from 'postcss-load-config'
import mixins from 'postcss-mixins'
import corners from 'postcss-smooth-corners'
import shadows from 'postcss-smooth-shadow'

import { alphaFunction } from './postcss/alpha-function.ts'
import { customMedia } from './postcss/custom-media.ts'
import { htmlKeeper } from './postcss/html-keeper.ts'
import { notoWorld } from './postcss/noto-world.ts'
import { pseudoClasses } from './postcss/pseudo-classes.ts'
import { quietCursor } from './postcss/quiet-cursor.ts'
import { reducedMotion } from './postcss/reduced-motion.ts'
import { themeClasses } from './postcss/theme-classes.ts'
import { tuneColor } from './postcss/tune-color.ts'

export default {
  plugins: [
    htmlKeeper,
    notoWorld,
    customMedia({
      file: join(import.meta.dirname, 'main', 'sizes.css')
    }),
    themeClasses,
    pseudoClasses,
    tuneColor,
    alphaFunction,
    quietCursor,
    reducedMotion,
    corners({
      auto: true,
      autoMinSize: 8,
      props: /-radius$/,
      vars: {
        '--base-radius': '0.375rem',
        '--slider-line': '0.25rem'
      }
    }),
    shadows(),
    autoprefixer(),
    mixins({
      mixinsDir: join(import.meta.dirname, 'postcss', 'mixins')
    })
  ]
} satisfies Config
