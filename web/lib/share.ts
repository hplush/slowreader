import { ignoreAbortError } from '@slowreader/core'
import { atom } from 'nanostores'

export const canShare = atom('share' in navigator)

export const canShareFiles = atom(
  'canShare' in navigator &&
    navigator.canShare({
      files: [new File([''], 'test.jpg', { type: 'image/jpeg' })]
    })
)

// Browser throws AbortError when user closes the dialog
export async function shareUrl(url: string): Promise<void> {
  await navigator.share({ url }).catch(ignoreAbortError)
}

export async function shareFile(file: File): Promise<void> {
  await navigator.share({ files: [file] }).catch(ignoreAbortError)
}
