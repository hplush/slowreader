import { COMMON_ERRORS } from '@slowreader/api'
import type { ReadableAtom, WritableAtom } from 'nanostores'

import { NetworkError, UserFacingError, warn } from '../../errors.ts'
import { commonMessages as t } from '../../messages/index.ts'

export function createFormSubmit<Errors extends string>(
  submit: () => Promise<void>,
  $submitting: WritableAtom<boolean>,
  $error: WritableAtom<unknown>,
  errors: Record<Errors, string>,
  messages: ReadableAtom<Record<NoInfer<Errors>, string>>
): () => Promise<boolean> {
  return async () => {
    $error.set(undefined)
    $submitting.set(true)
    let done = false
    try {
      await submit()
      done = true
    } catch (e) {
      if (NetworkError.is(e)) {
        $error.set(e)
      } else if (UserFacingError.is(e)) {
        let error = e
        if (e.code === COMMON_ERRORS.TOO_MANY_REQUESTS) {
          error = new UserFacingError(t, 'tooManyRequests')
        }
        for (let code in errors) {
          if (errors[code] === e.code) {
            error = new UserFacingError(messages, code)
          }
        }
        $error.set(error)
        /* node:coverage ignore next 4 */
      } else {
        warn(e)
        $error.set(new UserFacingError(t, 'internalError'))
      }
    } finally {
      $submitting.set(false)
    }
    return done
  }
}
