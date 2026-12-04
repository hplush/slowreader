// Vite rewrites URL of the database’s Web Worker, so it can’t be wrapped
// into own Trusted Types policy. Default policy allows scripts only from
// the app’s origin.
if (window.trustedTypes && !window.trustedTypes.defaultPolicy) {
  window.trustedTypes.createPolicy('default', {
    createScriptURL(url) {
      if (new URL(url, location.href).origin !== location.origin) {
        throw new Error(`Blocked script from ${url}`)
      }
      return url
    }
  })
}
