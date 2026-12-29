# Slow Reader Web Client

_See the [full architecture guide](../README.md) first._

- [Project Structure](#project-structure)
- [Tools](#tools)
- [Scripts](#scripts)
- [Client Storage](#client-storage)
- [Telegram Library](#telegram-library)
- [Demo Mode](#demo-mode)
- [DevTools Helpers](#devtools-helpers)
- [Design System](#design-system)
- [DOM Anchors](#dom-anchors)
- [Test Strategy](#test-strategy)
- [Deploy](#deploy)

## Project Structure

We use **Svelte** as the UI framework and **Vite** as the builder.

- [`main/`](./main): app entry point and global things like design tokens.
  - [`colors.css`](./main/colors.css): color tokens.
  - [`fonts.css`](./main/fonts.css): used fonts.
  - [`reset.css`](./main/reset.css): CSS reset to minimize the difference between browsers.
  - [`index.css`](./main/index.css): global styles.
  - [`index.ts`](./main/index.ts): JS entry point.
  - [`environment.ts`](./main/environment.ts): how client core should work with browser environment.
  - [`check-storage.ts`](./main/check-storage.ts): check on the start that the browser gives the storage.
  - [`database.ts`](./main/database.ts): page side of the database: starts the worker and connects core to it.
  - [`browser.ts`](./main/browser.ts): connect core stores to global browser settings like `document.title`.
  - [`extension.ts`](./main/extension.ts): make network request through the browser extension.
  - [`telegram.ts`](./main/telegram.ts): start and stop Telegram’s library in its worker and pass requests to it.
- [`wrapper/`](./wrapper/): connection with the apps around the web client like [Android](../android/).
- [`workers/`](./workers/): code which runs in workers outside of the page: SQLite, Telegram’s library, and the service worker.
- [`benchmark/`](./benchmark/): UI performance benchmark, which is loaded only by `?benchmark` in URL on local server, `dev.slowreader.app`, and PR previews. See [benchmark guide](../docs/development/benchmark.md).
- [`demo/`](./demo/): the page which copies the files of the [demo](#demo-mode) database and the script to build it.
- [`pages/`](./pages/): Svelte components for pages.
- [`popups/`](./popups/): Svelte components for side popups.
- [`ui/`](./ui/): shared components between different pages. Some people call it “UI kit”.
  - [`icons/`](./ui/icons/): own SVG icons, when `@mdi/js` has no or outdated one.
- [`public/`](./public/): static files like favicon and manifests.
- [`stores/`](./stores/): web client’s own smart stores. For instance, router on top of URL using [Nano Stores Router](https://github.com/nanostores/router).
- [`lib/`](./lib/): browser helpers without stores or components.
- [`postcss/`](./postcss/): [PostCSS](https://postcss.org/) plugins to check CSS and optimize it. Check the plugin’s descriptions for more information.
- [`vite/`](./vite/): build helpers, which [landings](../landings/) use too.
- [`stories/`](./stories/): visual tests for pages and UI components by [Storybook](https://storybook.js.org/). The main way to test web client.
- [`scripts/`](./scripts/): scripts to check for popular errors, optimize files after Vite build, and deploy. Check the script’s descriptions for further details.
- `dist/`: `pnpm build` will build the result here for deployment.
- [`.storybook/`](./.storybook/): visual tests tool config.
- [`app.html`](./app.html): builder entry point of the app.
- [`nginx.conf`](./nginx.conf): web server config for [Docker image](../Dockerfile). Server’s [`entrypoint.ts`](../server/entrypoint.ts) apply changes to it.
- [`.browserslistrc`](./.browserslistrc): browsers, which we support. See [actual browsers list](https://browsersl.ist/#q=baseline+widely+available+on+2026-12-26+with+downstream%2C+not+chrome+%3C+127%2C+not+edge+%3C+127%2C+not+opera+%3C+113%2C+not+samsung+%3C+28%2C+not+firefox+%3C+138%2C+not+safari+%3C+18%2C+not+ios_saf+%3C+18).
- [`.size-limit.json`](./.size-limit.jsonc): budget for JS bundles, whole app page, and [landing](../landings/) size. Don’t be afraid to tune the limit. We put it so tight that it makes you feel a small pain every time you add a significant amount of code.
- [`global.d.ts`](./global.d.ts): missed web platform types and fixes for Vite imports.

## Tools

- [Storybook](https://storybook.js.org/) to check styles for popular mistakes and keep CSS code style formatting.
- [Size Limit](https://github.com/ai/size-limit/) to prevent accidental bloat of JS bundle size, for instance, by adding a big dependency.
- [Browserslist](https://github.com/browserslist/browserslist) is the single config with target browsers for team and all tools.
- [KeyUX](https://github.com/ai/keyux) implements keyboard hotkeys and focus management around `aria-` attributes.

## Scripts

- `pnpm -F web start`: run development server.
- `pnpm -F web test`: run all web client tests.
- `pnpm -F web visual`: run visual test server.
- `pnpm -F web build-storybook`: build visual tests to `storybook-static/` for `uiverify`.
- `pnpm -F web uiverify`: publish visual tests and generate diffs for changed stories.
- `pnpm -F web build`: build production files in `web/dist/`.
- `pnpm -F web size`: check [size budget](./.size-limit.jsonc) of the build.
- `pnpm -F web check-dist`: check size budget and that the build uses all design tokens.
- `pnpm -F web benchmark`: run [UI performance benchmark](../docs/development/benchmark.md).
- `pnpm -F web build-demo`: load the feeds from [`web/demo/demo-feeds.opml`](./demo/demo-feeds.opml) & [`web/demo/demo-sources.json`](./demo/demo-sources.json) and write demo DB dump for every language. Language can have own feeds in `demo-feeds.LANG.opml` and `demo-sources.LANG.json`.

## Client Storage

Data is in SQLite, which runs in [`workers/db-worker.ts`](./workers/db-worker.ts) by the [SQLite WASM driver](https://github.com/nanostores/sql#sqlite-wasm) of Nano Stores SQL.

SQLite keeps files in [OPFS](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system), the browser’s private file system of the site.

SQLite needs its file calls to finish at once, but OPFS opens files asynchronously. So the [`opfs-sahpool` VFS](https://sqlite.org/wasm/doc/trunk/persistence.md) opens 6 files in the `.opfs-sahpool` folder on the start and keeps them open. SQLite’s database and journal get two of them, the file names are random, and the real name is in the file’s header.

We use `opfs-sahpool` over `opfs` VFS because it writes many times faster in Firefox and works without cross-origin isolation, which Safari doesn’t have.

Open files are locked, so only the worker of one tab opens the database, and workers of other tabs send their queries to it.

## Telegram Library

Telegram channels are loaded by [TDLib](https://github.com/tdlib/td), Telegram’s own library. It has no fresh npm package, so we build it to WebAssembly in [its own repository](https://github.com/hplush/tdlib) and take the result as `@hplush/tdlib` npm package.

Telegram is disabled locally until you set `TELEGRAM_API_ID` & `TELEGRAM_API_HASH` in `.env`.

## Demo Mode

I mode to quickly see the app with some example content. We pre-generate database to start it quickly.

`/copy-demo-db` copies the demo database to OPFS and the demo settings to `localStorage`, then opens the app.

The page writes a plain file from a worker, since Safari has no `createWritable()` on pages, and sets `slowreader:importDemo`. On the next start the app moves the file into the pool and removes the mark.

[Demo Database workflow](../.github/workflows/demo-db.yml) rebuilds the files and pushes them with landing screenshots and OG image by [`demo/Dockerfile`](./demo/Dockerfile) as `slowreader-demo` image. It has no schedule: weekly release asks to run it and pins the new image.

To update the demo between releases, click `Run workflow` on the [workflow page](https://github.com/hplush/slowreader/actions/workflows/demo-db.yml), then run `./scripts/update-demo-digest.ts`. It waits for the new image and pins it in the [main `Dockerfile`](../Dockerfile).

## DevTools Helpers

Debug helpers from [`core/devtools.ts`](../core/devtools.ts) are exported in `window.slowreader` and can be called from the browser console:

- `slowreader.moveLastSyncedToPast(days)`: move refresh markers of all feeds `days` back, so the next refresh will load old posts. Use it to test refresh right after OPML import:

  ```js
  await slowreader.moveLastSyncedToPast(30)
  await slowreader.refreshPosts()
  ```

- `slowreader.enablePostDebug()`: print post data and its source on opening post popup.
- `slowreader.changeOpenedPost(changes)`: override post from the opened post popup, like `{ title: 'Test' }`.
- `slowreader.changeOpenedFeed(changes)`: override feed. Before the call open the feed popup, any post of the feed, or the feed from the Useful menu.
- `slowreader.devtoolDisabledLoaderMethods.set(paths)`: remove optional loader methods to test how the app works without them. It is saved for all your devices until you set `[]`.
- `slowreader.enableProxyDebug()`: print proxy request and response headers.
- `slowreader.askTelegram(request)`: send a raw request to [TDLib](https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1_function.html).
- `slowreader.removeTombstones()`: remove deleted rows’ actions from the log without waiting for expiration.
- `slowreader.printActionCounts()`: print a table with the number of log actions by type and the total.

## Design System

All **colors** must be declared in [`main/colors.css`](./main/colors.css).

**Fonts** are declared in [`main/fonts.css`](./main/fonts.css).

For **icons**, we use [Material Design Icons](https://pictogrammers.com/library/mdi/) and [`<Icon>`](./ui/icon.svelte) component.

```svelte
<script lang="ts">
  import { mdiAccount } from '@mdi/js'
</script>

<Icon path={mdiAccount} />
```

When MDI has no icon, put SVG with single `<path>` to [`ui/icons/`](./ui/icons/) and import it with `?path` to get path string.

```svelte
<script lang="ts">
  import brandMastodon from '../ui/icons/mastodon.svg?path'
</script>

<Icon path={brandMastodon} />
```

## DOM Anchors

`data-anchor` marks elements for external code: [benchmark](../docs/development/benchmark.md) scenarios, e2e tests, and user plugins (scripts and user styles).

```svelte
<Button anchor="read-page">{$t.readPage}</Button>
<div data-anchor="popup"></div>
```

```js
document.querySelectorAll('[data-anchor="post"]')
```

## Test Strategy

Since clients don’t have much logic (we moved logic to the client core), we don’t need to use unit tests.

We can use only visual tests to test web clients UI. We are using **[Storybook](https://storybook.js.org/)** and **[UI Verify](https://uiverify.ai)** snapshots on every push.

We deploy the latest Storybook of `main` branch to staging: [dev.slowreader.app/ui/](https://dev.slowreader.app/ui/)

You can check Storybook of pull request by adding `/ui/` to the preview deploy URL: like <code>https://preview-100.slowreader.hplush.dev<b>/ui/</b></code>

But those visuals can be very complex. We do not just test buttons in different states. We test whole pages by mocking network requests and stores states. We use small JS in stories to test animations or some JS code.

You can use [`<Scene>`](./stories/scene.svelte) to change core stores and mock HTTP.

We should cover with stories every page and every UI component which can be used by other developers. Storybook could be used to find UI component and by i18n team to check the context of the message. But you can avoid stories for low-level components used only by single page.

## Deploy

Web client runs in the [single image](../README.md#deploy) as nginx with static files. nginx passes other requests to the [server](../server/).

Both preview and staging have Storybook at `/ui/` route.

To return app HTML on app’s routes, we [export](./scripts/export-routes.ts) RegExp of all routes to `routes.regexp` and use it in [`nginx.conf`](./nginx.conf) and in Vite.

After the build, we [save](./scripts/generate-manifest.ts) hashes of all JS files and main HTML pages to `dist/manifest.json`, add import map with JS hashes to HTML, and put hashes of app files to the [service worker](./workers/sw.ts). Server’s [`entrypoint.ts`](../server/entrypoint.ts) puts JS hashes to Content Security Policy, so browsers run only JS from our build.

[`vite/sbom.ts`](./vite/sbom.ts) writes packages from the bundle to [SBOM](../README.md#self-hosted), since the image scanner can’t see them inside JS, and [`Dockerfile`](../Dockerfile) runs [`merge-sbom.ts`](./scripts/merge-sbom.ts) to add server’s packages, Node.js, and system packages to `dist/.well-known/sbom`.

The service worker downloads app files by `integrity` and serves them from the cache until the next app start or Update button in About.
