declare module '*.jsonc' {
  import type { TranslationsJSON } from '@nanostores/i18n'
  let messages: TranslationsJSON
  export default messages
}
