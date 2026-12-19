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
    link.href = 'https://slowreader.app/'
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

// The header buttons start at the hero placeholders and follow the scroll
function fly() {
  for (let name of ['is-app', 'is-demo']) {
    let big = hero.querySelector(`.section_actions .${name}`)
    let small = header.querySelector(`.${name}`)
    let from = big.getBoundingClientRect()
    if (!from.height || !small.offsetHeight) continue
    // The button is mid-flight, so only the dock tells where it will land
    let dock = small.offsetParent.getBoundingClientRect()
    small.style.setProperty(
      '--from-x',
      `${from.right - dock.left - small.offsetLeft - small.offsetWidth}px`
    )
    small.style.setProperty(
      '--from-y',
      `${from.top + scrollY - dock.top - small.offsetTop}px`
    )
    // Shrunk mobile label changes width, but not height or right edge
    small.style.setProperty(
      '--from-scale',
      `${from.height / small.offsetHeight}`
    )
  }
  document.documentElement.classList.add('is-flying')
}

// Title reflow on font load moves the placeholders without resizing them
let resizes = new ResizeObserver(fly)
resizes.observe(hero.querySelector('.section_content'))
// Browser bars move the bottom header, but the svh hero keeps its size
addEventListener('resize', fly)
void document.fonts.ready.then(fly)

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

function setScrolled(scrolled) {
  document.documentElement.classList.toggle('is-scrolled', scrolled)
}

if (
  CSS.supports('animation-timeline: view()') &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches
) {
  // Keep in sync with `animation-range: exit 0% exit 25%` in root.css
  new IntersectionObserver(
    ([entry]) => {
      setScrolled(entry.intersectionRatio < 0.75)
    },
    { threshold: 0.75 }
  ).observe(hero)
} else {
  // Browsers without scroll-driven animations show header buttons after hero
  observeByHeaderSide(bottom => {
    let observer = new IntersectionObserver(
      ([entry]) => {
        setScrolled(!entry.isIntersecting)
      },
      // The hero buttons hide behind the top header, but leave the screen
      // above the bottom one
      { rootMargin: bottom ? '0px' : `-${header.offsetHeight}px 0px 0px 0px` }
    )
    observer.observe(hero.querySelector('.section_actions'))
    return observer
  })
}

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
