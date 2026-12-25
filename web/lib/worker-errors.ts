export interface UncaughtMessage {
  error: Error | string
  type: 'uncaught'
}

function send(error: unknown): void {
  postMessage({
    error: error instanceof Error ? error : String(error),
    type: 'uncaught'
  } satisfies UncaughtMessage)
}

/**
 * The page sees only the message of an uncaught worker error
 * and nothing of an unhandled rejection.
 */
export function sendUncaughtErrors(): void {
  addEventListener('error', event => {
    send(event.error ?? event.message)
  })
  addEventListener('unhandledrejection', event => {
    send(event.reason)
  })
}
