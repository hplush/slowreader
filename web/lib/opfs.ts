/**
 * The browser frees OPFS files of a closed tab or worker with a delay.
 */
export function isBusyByClosingTab(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    // Safari throws InvalidStateError there
    (error.name === 'NoModificationAllowedError' ||
      error.name === 'InvalidStateError')
  )
}

export function ignoreMissing(error: unknown): undefined {
  if (error instanceof DOMException && error.name === 'NotFoundError') {
    return undefined
  }
  throw error
}

export async function deleteFiles(signal: AbortSignal): Promise<void> {
  let root = await navigator.storage.getDirectory()
  for (;;) {
    try {
      for await (let name of root.keys()) {
        await root.removeEntry(name, { recursive: true })
      }
      return
    } catch (e) {
      if (!isBusyByClosingTab(e) || signal.aborted) throw e
      await new Promise(resolve => {
        setTimeout(resolve, 20)
      })
    }
  }
}
