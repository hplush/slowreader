// Android browser sends the port once, right after `load` event, which does not
// wait for top-level `await`. So this file must be loaded before any of them.

let received: MessagePort | undefined
let onPort: ((port: MessagePort) => void) | undefined

window.addEventListener('message', event => {
  let site = `android-app://${location.hostname}`
  if (event.origin !== site && !event.origin.startsWith(`${site}/`)) return
  received = event.ports[0]!
  onPort?.(received)
})

export function listenPort(listener: (port: MessagePort) => void): void {
  onPort = listener
  if (received) listener(received)
}
