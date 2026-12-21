import devStyles from './dev.css?url'

import { isDev } from '../layout/layout.js'

if (isDev) {
  let styles = document.createElement('link')
  styles.rel = 'stylesheet'
  styles.href = devStyles
  styles.addEventListener('load', () => {
    let note = document.createElement('p')
    note.className = 'dev'
    let link = document.createElement('a')
    link.className = 'dev_link'
    link.href = 'https://slowreader.app/rss'
    link.textContent = 'Go to stable →'
    note.append('Dev preview', link)
    let actions = document.querySelector('.section_actions')
    actions.classList.add('is-dev')
    actions.append(note)
  })
  document.head.append(styles)
}

let header = document.querySelector('.header')
let hero = document.querySelector('.section.is-hero')

function observeByHeaderSide(observe) {
  let bottom
  let observer
  function update() {
    let next = header.getBoundingClientRect().top > 0
    if (next === bottom) return
    bottom = next
    observer?.disconnect()
    observer = observe(bottom)
  }
  update()
  addEventListener('resize', update)
}

observeByHeaderSide(bottom => {
  let observer = new IntersectionObserver(
    ([entry]) => {
      document.documentElement.classList.toggle(
        'is-scrolled',
        !entry.isIntersecting
      )
    },
    // The hero buttons hide behind the top header, but leave the screen
    // above the bottom one
    { rootMargin: bottom ? '0px' : `-${header.offsetHeight}px 0px 0px 0px` }
  )
  observer.observe(hero.querySelector('.section_actions'))
  return observer
})

observeByHeaderSide(bottom => {
  let observer = new IntersectionObserver(
    entries => {
      for (let entry of entries) {
        // Image can't be paused, but <source> has its first frame
        entry.target.previousElementSibling.media =
          entry.intersectionRatio < 0.99
            ? ''
            : '(prefers-reduced-motion: reduce)'
      }
    },
    {
      rootMargin: bottom
        ? `0px 0px -${header.offsetHeight}px 0px`
        : `-${header.offsetHeight}px 0px 0px 0px`,
      // Image with fractional size never reaches 1
      threshold: 0.99
    }
  )
  for (let animation of document.querySelectorAll('.features_picture img')) {
    observer.observe(animation)
  }
  return observer
})

let metas = document.querySelectorAll('meta[name="theme-color"]')
let footer = document.querySelector('.footer')

function followSection(rootMargin, paint) {
  let visible = new Set()
  let observer = new IntersectionObserver(
    entries => {
      for (let entry of entries) {
        if (entry.isIntersecting) {
          visible.add(entry.target)
        } else {
          visible.delete(entry.target)
        }
      }
      // Sticky footer is always on the screen, but visible only below main
      let section = [...visible].at(-1) ?? footer
      paint(getComputedStyle(section).backgroundColor)
    },
    { rootMargin }
  )
  for (let section of document.querySelectorAll('main > .section')) {
    observer.observe(section)
  }
  return observer
}

// No section is half visible when the footer is revealed
const TOP = '-1% 0px -98% 0px'
const BOTTOM = '-98% 0px -1% 0px'

// Android Chrome tints its top bar by theme-color, iOS 26 Safari by body
followSection(TOP, color => {
  for (let meta of metas) meta.content = color
  document.body.style.backgroundColor = color
})

observeByHeaderSide(bottom => {
  return followSection(bottom ? BOTTOM : TOP, color => {
    document.documentElement.style.setProperty('--section-color', color)
  })
})
