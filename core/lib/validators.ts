import { IS_PASSWORD, IS_USER_ID } from '@slowreader/api'

export type ValidationError =
  | 'empty'
  | 'invalidPassword'
  | 'invalidUrl'
  | 'invalidUserId'

export interface Validator {
  (value: string): undefined | ValidationError
}

export function notEmpty(value: string): undefined | ValidationError {
  if (value.trim() === '') return 'empty'
}

export function validUrl(value: string): undefined | ValidationError {
  if (!URL.canParse(value)) return 'invalidUrl'
}

export function validUserId(value: string): undefined | ValidationError {
  if (!IS_USER_ID.test(value)) return 'invalidUserId'
}

export function validPassword(value: string): undefined | ValidationError {
  if (!IS_PASSWORD.test(value)) return 'invalidPassword'
}
