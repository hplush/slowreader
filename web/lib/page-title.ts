import type { Attachment } from 'svelte/attachments'

export function pageTitle(title: string | string[]): Attachment {
  return () => {
    let base = document.title
    let current = Array.isArray(title) ? title.join(' › ') : title
    document.title = `${current} › ${base}`
    return () => {
      document.title = base
    }
  }
}
