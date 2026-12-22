import { i18n } from '../../i18n.ts'

export const networkMessages = i18n('network', {
  allowExtension: 'Allow the sites',
  autoRefresh: 'On start and every 15 minutes',
  cacheAlways: 'Always',
  cacheFree: 'Wi-Fi',
  cacheImages: 'Save images for offline',
  cacheNever: 'Never',
  cacheMediaReading: 'Save media of posts',
  cacheMediaReadingAll: 'All',
  cacheMediaReadingNone: 'None',
  cacheMediaReadingSlow: 'Useful',
  cacheVideos: 'Save small videos for offline',
  extension: 'Extension',
  extensionDesc:
    'The browser makes the requests itself. It is the fastest way, ' +
    'and nobody in the middle knows what you read.',
  method: 'Network requests',
  mobileProxy:
    'Mobile apps can’t use browser extensions, so the proxy is the only option.',
  offline: 'App works without network',
  offlineGroup: 'Offline',
  noExtension:
    'The extension makes the requests right from your browser: it is ' +
    'faster, and nobody in the middle knows what you read.',
  installExtension: 'Install the extension',
  pageTitle: 'Network',
  refreshGroup: 'Auto-refresh',
  requestsGroup: 'Connection',
  saveData: 'Save Data',
  saveDataAuto: 'Auto',
  saveDataLabel: 'Images by click, no auto-downloads',
  saveDataCache: 'Save Data mode is on. Media is not saved.',
  saveDataRefresh: 'Save Data mode is on. Auto-refresh is off.',
  saveDataOff: 'Off',
  saveDataOn: 'On',
  saveDataPaid: 'Paid',
  unsupportedBrowser: 'No extension for this browser',
  installedExtension: 'If you installed the extension, reload the page.',
  reloadApp: 'Reload the app',
  proxy: 'Proxy',
  proxyDesc:
    'Our server makes the requests for you. Use it if the sites ' +
    'are blocked in your country or you don’t trust your operator.',
  restrictedExtension:
    'The extension has no permission to send requests to the sites ' +
    'with your feeds.',
  wrapper: 'App',
  wrapperDesc:
    'Your phone makes the requests itself. It is the fastest way, ' +
    'and nobody in the middle knows what you read.'
})
