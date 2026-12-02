import { atom } from 'nanostores'

export const canShare = atom('share' in navigator)

export const canShareFiles = atom(
  'canShare' in navigator &&
    navigator.canShare({
      files: [new File([''], 'test.jpg', { type: 'image/jpeg' })]
    })
)

export async function shareUrl(url: string): Promise<void> {
  try {
    await navigator.share({ url })
  } catch {}
}

export async function shareFile(file: File): Promise<void> {
  try {
    await navigator.share({ files: [file] })
  } catch {}
}
