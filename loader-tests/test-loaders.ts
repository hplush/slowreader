import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import yaml from 'yaml'

import {
  error,
  finish,
  printAboveProgress,
  startProgress,
  warning
} from '../scripts/progress.ts'
import {
  completeTasks,
  createCLI,
  enableTestClient,
  fetchAndParsePosts,
  findRSSFromHome,
  type LoaderTestFeed,
  readText,
  type Report,
  useProxy
} from './utils.ts'

const FEEDS = join(import.meta.dirname, 'feeds.yml')

interface YamlFeed extends LoaderTestFeed {
  checkFeedData?: boolean
  couldFailOnCi?: boolean
  findFromHome?: boolean
}

async function parseFeedsFromFile(path: string): Promise<YamlFeed[]> {
  let data = yaml.parse(await readText(path)) as { feeds: YamlFeed[] }
  return data.feeds
}

function getMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

// Websites and network are flaky, so on CI a feed fails only on second try
function postpone(
  feed: YamlFeed,
  enabled: boolean,
  failed: YamlFeed[]
): Report {
  if (feed.couldFailOnCi && process.env.CI) {
    return err => {
      warning(`${feed.title} failed on CI: ${getMessage(err)}`)
    }
  }
  if (!enabled) return error
  return err => {
    warning(`Retrying in a minute: ${getMessage(err)}`)
    failed.push(feed)
  }
}

let cli = createCLI(
  'Run all tests on feeds.yml',
  '$ pnpm -F loader-tests test:online:loaders [--no-proxy] [--retry]'
)

await cli.run(async args => {
  let proxy = true
  let retry = false
  for (let arg of args) {
    if (arg === '--no-proxy') {
      proxy = false
    } else if (arg === '--retry') {
      retry = true
    } else {
      cli.wrongArg('Unknown argument: ' + arg)
      return
    }
  }

  await enableTestClient()
  let server = proxy ? useProxy() : undefined

  let feeds = await parseFeedsFromFile(FEEDS)
  startProgress(
    feeds.length + feeds.filter(feed => feed.findFromHome !== false).length
  )

  let failedPosts: YamlFeed[] = []
  let failedHomes: YamlFeed[] = []
  await completeTasks(
    feeds.map(feed => () => {
      return fetchAndParsePosts(
        feed.url,
        false,
        postpone(feed, retry, failedPosts),
        feed.checkFeedData
      )
    })
  )
  for (let feed of feeds) {
    if (feed.findFromHome !== false) {
      await findRSSFromHome(feed, 3, postpone(feed, retry, failedHomes))
    }
  }
  if (failedPosts.length + failedHomes.length > 0) {
    printAboveProgress(
      'Waiting a minute before retrying failed feeds',
      'status'
    )
    await setTimeout(60_000)
    await completeTasks(
      failedPosts.map(
        feed => () =>
          fetchAndParsePosts(feed.url, false, error, feed.checkFeedData)
      )
    )
    for (let feed of failedHomes) {
      await findRSSFromHome(feed, 3)
    }
  }
  server?.close()
  finish(`${feeds.length} ${feeds.length === 1 ? 'feed' : 'feeds'} checked`)
})
