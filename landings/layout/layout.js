let root = document.documentElement

export const isDev =
  location.hostname === 'dev.slowreader.app' ||
  location.hostname.endsWith('.slowreader.hplush.dev') ||
  new URLSearchParams(location.search).has('dev')

if (isDev) {
  document.querySelector('link[href="/favicon.ico"]')?.remove()
  document.querySelector('link[type="image/svg+xml"]').href =
    '/icon-staging.svg'
}

function checkTop() {
  root.classList.toggle('is-top', scrollY === 0)
}
addEventListener('scroll', checkTop, { passive: true })
checkTop()

function closeLanguages() {
  for (let i of document.querySelectorAll('.languages')) i.open = false
}
document.addEventListener('click', e => {
  if (!e.target.closest('.languages_button')) closeLanguages()
})
document.addEventListener('focusout', e => {
  // Safari does not focus clicked links, so the click would be lost
  if (e.relatedTarget && !e.relatedTarget.closest('.languages')) {
    closeLanguages()
  }
})
document.addEventListener('keydown', e => {
  let opened = document.querySelector('.languages[open]')
  if (e.key === 'Escape' && opened) {
    closeLanguages()
    opened.querySelector('.languages_button').focus()
  }
})

function track(name) {
  if (location.hostname !== 'slowreader.app') return
  let url = new URL(location.href)
  url.searchParams.delete('guest')
  fetch('https://lens.hplush.dev/api/event', {
    body: JSON.stringify({
      d: 'slowreader.app',
      n: name,
      p: { user: root.classList.contains('is-user') ? 'yes' : 'no' },
      r: document.referrer || null,
      u: url.href
    }),
    // Plain text avoids CORS preflight request
    headers: { 'Content-Type': 'text/plain' },
    keepalive: true,
    method: 'POST'
  }).catch(() => {})
}

track('pageview')
document.addEventListener('click', e => {
  let button = e.target.closest('.is-app, .is-demo')
  if (button) {
    track(button.classList.contains('is-app') ? 'Open app' : 'Start demo')
  }
})
