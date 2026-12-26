import { usedRequestMethod, wrapperState } from '@slowreader/core'
import { fromStore } from 'svelte/store'

import { wrapperVersion } from '../wrapper/index.ts'

let method = fromStore(usedRequestMethod)
let wrapper = fromStore(wrapperState)
let android = fromStore(wrapperVersion)

function getBrowserName(): string {
  let data = navigator.userAgentData
  if (!data) return navigator.userAgent
  let brands = data.brands
    .filter(i => !/not.a.brand/i.test(i.brand))
    .map(i => `${i.brand} ${i.version}`)
  return [...brands, data.platform].join(', ')
}

export function addDebugInfo(
  error: string | undefined,
  version: string
): string {
  let info = [
    getBrowserName(),
    `Version: ${version}`,
    ...(wrapper.current
      ? [`Android app: ${android.current ?? 'unknown'}`]
      : []),
    `Request method: ${method.current}`
  ].join('\n')
  return error ? `${error}\n\n${info}` : info
}
