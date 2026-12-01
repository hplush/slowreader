import { getFilterList, getNewFilterParam } from '../filter.ts'
import { createPage } from './common.ts'

export const filtersPage = createPage('filters', () => {
  return {
    exit() {},
    filters: getFilterList({ global: true }),
    newFilter: getNewFilterParam({ global: true }),
    params: {}
  }
})

export type FiltersPage = ReturnType<typeof filtersPage>
