let queue: (() => void)[] = []
let waiting = false

function runNext(): void {
  waiting = false
  queue.shift()?.()
  if (queue.length > 0) schedule()
}

function schedule(): void {
  if (waiting) return
  waiting = true
  // Safari has no `requestIdleCallback`
  /* node:coverage ignore next 3 */
  if ('requestIdleCallback' in globalThis) {
    requestIdleCallback(runNext)
  } else {
    setTimeout(runNext)
  }
}

/**
 * Runs jobs one by one when the browser is idle. Returns a function
 * to remove the job from the queue.
 */
export function runWhenIdle(job: () => void): () => void {
  queue.push(job)
  schedule()
  return () => {
    queue = queue.filter(i => i !== job)
  }
}
