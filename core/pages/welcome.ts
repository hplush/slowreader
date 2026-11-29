import { getServicesWithoutAccount } from '../account.ts'
import { loadTelegramApp } from '../loader/telegram.ts'
import { createPage } from './common.ts'

export const welcomePage = createPage('welcome', () => {
  void loadTelegramApp()
  return {
    exit() {},
    params: {},
    services: getServicesWithoutAccount()
  }
})

export type WelcomePage = ReturnType<typeof welcomePage>
