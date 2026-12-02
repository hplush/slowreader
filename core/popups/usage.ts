import { usageCategories } from '../usage.ts'
import { type CreatedLoadedPopup, definePopup } from './common.ts'

export const usage = definePopup('usage', () => {
  return Promise.resolve({
    categories: usageCategories,
    destroy() {}
  })
})

export type UsagePopup = CreatedLoadedPopup<typeof usage>
