# Slow Reader

Web reader app to take back your socials from Big Tech.

- Combine all feeds (social media, RSS) in a single app.
- Track how each subscription is useful for you.
- Split subscriptions to **Useful** (slow/deep) and **Fun** (fast-food).
- Spend more time on slow content by blocking fast in the evening, etc.

See in action: [`slowreader.app`](https://slowreader.app/)

---

- [License](#license)
- [Principles](#principles)
  - [Local-First: Clients Do All the Job](#local-first-clients-do-all-the-job)
  - [Zero-Knowledge Synchronization](#zero-knowledge-synchronization)
  - [Event-Sourcing and CRDT](#event-sourcing-and-crdt)
  - [Client Core: Reusing All Logic Between Different Platforms](#client-core-reusing-all-logic-between-different-platforms)
- [Project Structure](#project-structure)
- [Tools](#tools)
- [Scripts](#scripts)
- [Synchronization Protocol](#synchronization-protocol)
- [Client Storage](#client-storage)
- [Test Strategy](#test-strategy)
- [Visual Language](#visual-language)
- [Dependencies](#dependencies)
  - [JS](#js)
  - [GitHub Actions](#github-actions)
  - [Update](#update)
- [Deploy](#deploy)
  - [Parts](#parts)
  - [Image](#image)
  - [Environment Variables](#environment-variables)
  - [Environments](#environments)
  - [Release](#release)
  - [Translations](#translations)
  - [Self-Hosted](#self-hosted)
- [Guides](#guides)

## License

Slow Reader is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License (version 3 or any later). For details, see the [`LICENSE.md`](./LICENSE.md) file in this directory.

## Principles

### Local-First: Clients Do All the Job

Local-first means the client stores all data locally and does most of the job. Even if we decide to close the cloud, you can still use the Slow Reader client.

In our case, it means that:

- Client stores all feeds and posts. You can read posts offline.
- Client checks feeds for new posts.
- You need the cloud to sync data between clients.

[Local-first manifest](https://www.inkandswitch.com/local-first/) tells more philosophy behind that idea.

### Zero-Knowledge Synchronization

Clients use end-to-end encryption during cloud sync. It means the cloud can’t know what feeds you are reading or what posts you like.

You can check [encryption source code](https://github.com/logux/client/blob/main/encrypt-actions/index.js).

We have a proxy to make HTTP requests to other servers from the website. But this proxy is only for development, bypassing government censorship, or the initial test of the app. The web client should mostly use an upcoming web extension to bypass the CORS limit. Upcoming native clients will use direct HTTP requests since they don’t have a CORS limitation.

### Event-Sourcing and CRDT

The source of truth in the client is a list of changes (action log). An action is a JSON object like:

```json
{
  "type": "feeds/changed",
  "id": "kc4VfXpvw3vZZBu_ugGlC",
  "fields": {
    "reading": "slow"
  }
}
```

To render the UI, the client reduces actions from the log into SQL tables (feeds, posts, etc.) defined in [`core/schema.ts`](./core/schema.ts). The UI subscribes to reactive SQL queries from [Nano Stores SQL](https://github.com/nanostores/sql). Web keeps the database in SQLite compiled to WebAssembly, Node.js tests use in-memory SQLite.

The log simplifies synchronization. We just need to track the last synchronized action and send all actions after that one.

We use [Logux](https://logux.org/) to work with log and synchronization.

### Client Core: Reusing All Logic Between Different Platforms

For now, we have only a web client. But we want to have native clients for different platforms.

To make client porting easier, we separate core logic and UI. Core logic is the same for every client. The client just needs to bind this logic to the UI using native components.

We write logic in TypeScript as smart stores in the [Nano Stores](https://github.com/nanostores/nanostores) state manager. The client needs to subscribe to stores and render UI according to the store.

We try to move to the store as much as possible: app routing, validations, and UI helpers. The client should be as thin as possible. The ideal client is just a UI renderer.

Core depends on the platform environment (like storage to store settings). Before using any store, the client must call [`setEnvironment()`](./core/environment.ts) to define how the core should interact with the platform.

## Project Structure

Slow Reader is a local-first app. Clients do most of the work, and the server just syncs data between users’ devices (with end-to-end encryption).

- **Clients:**
  - [`core/`](./core/): client’s logic and i18n translations. Clients for specific platforms is just a UI around this core to simplify porting
  - [`web/`](./web/): the client to be run in the browser. Both for desktop and mobile.
  - [`android/`](./android/): Android TWA app around the web client.
  - [`ios/`](./ios/): iOS app around the web client.
- [`landings/`](./landings/): promotion materials.
- [`server/`](./server/): a small server that syncs data between users’ devices.
- [`proxy/`](./proxy/): HTTP proxy server to bypass censorship or to try web clients before they install the upcoming extensions (to bypass the CORS limit of the web apps).
- [`extension/`](./extension/): browser’s extension to avoid CORS limits in web client.
- [`api/`](./api/): types and constants shared between clients and server.
- [`docs/`](./docs/): public pages like Privacy Policy, which [landings](./landings/) render to `/docs/<name>`.
  - [`docs/development/`](./docs/development/): guides for developers.
- [`Dockerfile`](./Dockerfile): single production image for the app and proxy, where `ROLE` environment variable chooses what to run.
- [`infra/`](./infra/): production servers config.
- [`unreleased-changes/`](./unreleased-changes/): changes for the next release, which `pnpm prepare-release` moves to [`CHANGELOG.md`](./CHANGELOG.md).
- [`verifier/`](./verifier/): scripts to check that releases are reproducible and `slowreader.app` runs a verified release.
- [`lint/`](./lint/): oxlint plugins with project rules.
- [`scripts/`](./scripts/): scripts to test project and configure Google Cloud. Check the script’s descriptions for further details.
- [`test/`](./test/): end-to-end tests of the deployed app.
- [`loader-tests/`](./loader-tests/): integration tests for each social network or news format.
- [`.claude/`](./.claude/): hooks to avoid rules in `AGENTS.md`.
- [`.devcontainer/`](./.devcontainer/): `Dockerfile` and configs to run project in Docker/Podman image on developer’s machine. It increases security (malicious dependency will not have access to the whole machine) and simplify onboarding. We have configs for Docker and [Podman](https://podman.io) (more secure version of Docker). It also contyains recommended plugins for VS Code and Zed.
- [`.github/`](./.github/): scripts to test projects on CI, security policy, code of conduct, and pull request template.
- [`.githooks/`](./.githooks/): git `pre-commit` hook to run formatter and linters and to delete `.mex/` code review notes when work is finished. We change default git folder to this folder in `pnpm:devPreinstall` script.
- [`.vscode/`](./.vscode/): VS Code settings to reduce code format errors for new contributors.

We are using [pnpm monorepo](https://pnpm.io/workspaces). Each project has its dependencies, tools, and configs. Read `README.md` in each project for project’s files and architecture.

## Tools

Global development tools:

- [Dev Container](https://containers.dev) to use the same environment for all developers and isolate project from developer’s machine.
- [oxfmt](./oxfmt.config.ts) to use the same code style formatting.
- [oxlint](./oxlint.config.ts) to check for popular mistakes in JavaScript, with [project rules](./lint/).
- [Stylelint](./.stylelintrc.json) to check CSS of [web client](./web/) and [landings](./landings/).
- [TypeScript](./tsconfig.json) for strict type checking.
- [remark](./.remarkrc) to find mistakes in `.md` files.
- [Multiocular](https://github.com/ai/multiocular) to review dependencies updates.

Each project has its own tools, too.

## Scripts

- `pnpm test`: run all tests.
- `pnpm quick`: run quick checks for changed files.
- `pnpm offline`: run only tests which do not need Internet. It is useful for developing in airplane/train.
- `pnpm start`: run server and web client development server.
- `pnpm format`: fix code style in all files.
- `pnpm clean`: remove all temporary files.
- `pnpm build`: build all projects for production.
- `pnpm size`: build web client with landings and check its [size budget](./web/.size-limit.jsonc).
- `pnpm -F loader-tests check-opml`: test loaders with user’s OPML RSS export.
- `pnpm -F loader-tests test`: test loaders with different blogging platforms.
- `pnpm changelog`: print changelog of the next release with CVEs fixed by dependencies’ updates.
- `pnpm prepare-release`: update the version, write the changelog of the next [release](#release), and translate it with other new texts.
- `pnpm translate`: run agent to [translate](#translations) new and changed texts.
- `pnpm translate check LANG`: run agent to review all texts of the language on screenshots and fix mistakes, without translating new texts.
- `pnpm message-stories`: find messages, which are not used or not shown in any story.
- `pnpm update-tools`: check for Node.js, pnpm, Gradle, and Android SDK updates.
- `pnpm update-review`: run Multiocular to review updates.
- `pnpm update-browsers`: update target browsers of web client.
- `pnpm update-aaguids`: update passkey providers names and print the changes.

We use pnpm feature to run scripts in parallel, naming every test as `<workflow>:<network>:<name>`. First marker is `test:` for tests which `main.yml` runs, or `own:` for tests with own workflow, like `own:online:markdown` in `docs.yml`. Second marker is `online:` for tests which need Internet, or `offline:`. Then every command selects tests by marker: `main.yml` runs `/^test:/`, `pnpm offline` runs `/:offline:/`, `pnpm test` runs `/^(test|own):/`.

## Synchronization Protocol

We use [Logux WebSocket protocol](https://logux.org/protocols/ws/spec/) to synchronize actions between clients and server.

Clients keep a list of changes (action log) as the source of truth and then send new actions to the server. The server then sends all new actions to other clients.

The server doesn’t see those actions because clients encrypt them before sending and decrypt them upon receiving. The server sees only actions like:

```js
// Add encrypted action to the server log
{
  "type": "0",
  "d": "encrypted data",
  "iv": "random vector used together with password in encryption"
}
```

```js
// Remove action from the server log
{
  "type": "0/clean",
  "id": "action ID"
}
```

## Client Storage

The clients store a list of changes (action log). During the start, the client reduces all necessary actions from the log to the SQLite table on OPFS.

Offline media lives in Cache Storage.

For simple things like client local settings, we use [Nano Store Persistent](https://github.com/nanostores/persistent).

## Test Strategy

If any mistake happens a few times, we should add an automatic tool to **prevent mistakes** in the future. Possible strategies:

1. Types.
2. [Scripts](./scripts/), custom oxlint or Stylelint plugins.
3. Tests.
4. [Pull request checklist](./.github/pull_request_template.md).

Any **code-style** rule should be implemented as a `pre-commit` hook or linter’s rule.

Types should try to use precise **types** and explain data relations with them:

```diff
- { type: string, error?: Error }
+ { type: 'ok' } | { type: 'error', error: Error }
```

We are using [integration tests for **client core**](./core/README.md#test-strategy). We mock network requests and the platform environment, but emulate user interaction and test the composition of all stores. As the result it is a little closer to integration tests rather than unit tests (by using high level APIs of pages/popups instead of simple functions).

For the platform’s clients, we mostly use **visual tests**. But they could be complex and test the whole pages with mocking core’s stores.

## Visual Language

We prefer the platform native look and feel where possible.

Where not possible, we use old-style 3D with rich visual feedback and a z-axis.

The slow mode should always use a yellow newspaper-like background (on color screens).

We are using [Material Design Icons](https://pictogrammers.com/library/mdi/) icons.

We prefer [natural non-linear shadows](https://www.joshwcomeau.com/css/designing-shadows/) for shadows more than 3 pixels.

On desktops, we care not only about mouse UX but also about keyboard UX. Our keyboard UX rules:

- Create a path: what keys can the user press to do some action? Try to make the path shorter.
- Make hotkeys and non-standard keys visible to the user.
- A hotkey of a single key works only on the item in focus. Hotkeys for the whole app need <kbd>Alt</kbd> or <kbd>Ctrl</kbd>, so typing outside of a field will not run them by accident. Only <kbd>?</kbd> is an exception.
- Think about focus. If the user starts to interact with the keyboard, move the focus to the next control.
- <kbd>Esc</kbd> should work in as many cases as possible.
- Don’t use only <kbd>Tab</kbd> to navigate. Mix it with arrows and hotkeys for list items.

## Dependencies

### JS

How we choose dependencies:

1. Always checking alternatives from npm search, not just take the most popular one.
2. By project activity looking at their repository/issues/PR.
3. By JS bundle size for web client dependency.
4. By `node_modules` size and number of sub-dependencies.

You can use [bundlejs.com](https://bundlejs.com/) and [npmgraph.js.org](https://npmgraph.js.org) to get the size in bundle, `node_modules`, and number of sub-dependencies.

After adding a web client dependency, do not forget to call `pnpm size` to check the real size of dependency in our JS bundle.

We put to `dependencies` only dependencies we need for production deploy. During production deploy we will use `pnpm install --prod` to reduce security risks of having malicious code in some dependency. For `server/` it means the runtime dependencies. We deploy clients as built files, so for `web/` and `extension/` it means everything, which the build needs, like Vite or Sharp. Linters, tests, and type checkers always go to `devDependencies`.

We are using in `package.json` `1.0.0` version requirement and not `^1.0.0` to not get unexpected dependencies updates (at least, direct dependencies) if we will break the pnpm lock file. The `./scripts/check-versions.ts` in `pre-commit` hook will check that you do not forget this rule.

We wait a day since the dependency’s release before updating it using pnpm’s `minimumReleaseAge` option.

### GitHub Actions

For security reasons we are pinning actions in [GitHub workflows](./.github/workflows/) by hash, rather than by version.

We are using [Harden Runner](https://docs.stepsecurity.io/harden-runner) to enforce network host allow-list for security reasons. If you need new domain, add it to the list in first `Harden the runner` step of your workflow.

### Update

We try to use progressive approach and update dependencies often (every month).

To update all dependencies:

```sh
# Update Docker base images, their system packages, and images in CI workflows
pnpm update-docker

# Update Node.js dependencies and CI actions
pnpm update --interactive --latest -r --include-github-actions
pnpm update -r

# Update data lock in web/.browserslistrc
pnpm update-browsers

# Update passkey providers in server/aaguids/commit.lock
pnpm update-aaguids

# Update Node.js, pnpm, Gradle, and Android SDK
pnpm update-tools

# Review updates by Multiocular
pnpm update-review
```

If you see GitHub limit error in terminal, create `.env` with `GITHUB_TOKEN` with [personal token](https://github.com/settings/personal-access-tokens/new) with access to public repositories

By default `update-tools` will keep major versions, but it can update to next major by `--major-*` arguments.

If you need just to update specific Node.js dependency:

```sh
pnpm update DEPENDENCY
```

## Deploy

Slow Reader has a single Docker image, which runs everywhere: production, staging, pull request previews, and self-hosted servers. The same image in all places means that we test exactly what users will run.

Staging and previews use `staging` target, which only adds Storybook on `/ui/` on top of the production image.

We use Docker instead of lambda functions or other cloud vendor lock-ins to be able to change the cloud at any moment. We prefer Podman to Docker for security reasons.

### Parts

On our servers we run the app (web client with server) and CORS proxy as separated instances of the same image on different domains. Proxied content from any website can’t access the app’s storage, and the server can’t link loaded feed URLs to the user’s account. `ROLE` environment variable chooses the part: `app` or `proxy`.

The image without `ROLE` runs everything together with the app on `/` instead of the landing.

### Image

The image has the `/health` endpoint for the container health check.

We keep the image small and build every part in its own stage with only its own dependencies, so a malicious web client dependency can’t change the server code.

The build is reproducible: anyone can build the same image from the same commit and check that we run the published source code. Time-sensitive files (demo database and landing screenshots) come from a separated image, which [Demo Database workflow](./.github/workflows/demo-db.yml) builds before every weekly release.

### Environment Variables

- `ROLE`: chooses the [part](#parts): `app` or `proxy`.
- `STAGING`: hides the web client from search engines.
- `BEHIND_BALANCER`: takes the client’s IP from the last public address in `X-Forwarded-For`, so the balancer must be in a private network.
- `DATABASE_URL`: PostgreSQL credentials with support of pglite’s `file://` and `memory://` schemas. Use `?host=/run/postgresql` to connect by Unix socket.
- `DATABASE_CA`: PEM certificate of the PostgreSQL server to verify its TLS certificate. Without it, `sslmode=require` encrypts the connection but trusts any certificate.
- `WEB_ORIGIN`: exact origin of the web client like `https://slowreader.app` for CORS and passkeys. Passkeys work only on this domain. You must set it when `NODE_ENV=production`.
- `PROXY_ORIGIN`: RegExp to check `Origin` header in CORS proxy. Without `ROLE` it enables built-in proxy. You must set it with `ROLE=proxy`.
- `PROXY_MAX_MEDIA_SIZE`: max size in MB of images and videos, which the proxy loads for offline reading. 100 by default.
- `PORT`: HTTP port to listen.
- `DISABLE_SIGN_UP`: closes [sign-up](#self-hosted) for new users.
- `ANALYTICS_TOKEN`: at least 32 symbols to enable [usage metrics](./server/README.md#metrics).
- `TELEGRAM_API_ID` and `TELEGRAM_API_HASH`: your own app ID from [my.telegram.org](https://my.telegram.org) to enable Telegram accounts. Without them the web client hides Telegram.

### Environments

- **Production:** `slowreader.app` and `proxy.slowreader.app` on our [Hetzner server](./infra/).
- **Staging:** `main` branch is on `dev.slowreader.app` and `proxy.dev.slowreader.app` on our [cloud](https://github.com/hplush/cloud).
- **Pull request preview:** CI publishes a `View deployment` link to the pull request in 2 minutes. Preview runs everything in one instance on our [cloud](https://github.com/hplush/cloud).

Run `./scripts/run-image.sh ROLE` to build and run the image locally.

### Release

We release every week. Version is `MAJOR.DATE.PATCH` like `0.20261012.1`: `DATE` is the day of the weekly release and `PATCH` counts quick fixes after it.

`release` branch always has the latest release.

1. Switch to the branch:
   - Weekly release: `git switch main && git pull`.
   - Quick fix with all changes from `main`: `git switch release && git pull && git merge --ff-only origin/main`.
   - Quick fix without unreleased features from `main`: `git switch release && git pull` and `git cherry-pick COMMIT` for every fix from `main`.
2. Run `pnpm prepare-release` in Dev Container, or `pnpm prepare-release fix` for a quick fix:
   - It stops if Node.js has a newer security release in the same major version. Update it by `pnpm update-tools`.
   - On weekly release it waits for staging to deploy `main`, and stops if `main` is not pushed or its CI failed.
   - It moves [`unreleased-changes/`](./unreleased-changes/) to [`CHANGELOG.md`](./CHANGELOG.md), updates the version, and [translates](#translations) new texts.
   - On weekly release it compares SBOM of the previous release and staging, finds CVEs fixed by dependencies’ updates in [OSV](https://osv.dev/), Node.js and nginx changelogs, and adds them to the changelog.
   - It asks you to check changes in the editor and pictures in `.translations/`, and commits them.
   - If something failed in the middle, run it again.
3. Run `./scripts/release.sh` outside Dev Container, or `./scripts/release.sh fix` for a quick fix. Weekly release moves `release` branch to `main`. Quick fix merges `release` back to `main`. If merge has conflicts, resolve them and push `main`.
4. On weekly release it asks you to click `Run workflow` in [Demo Database workflow](./.github/workflows/demo-db.yml) and pins the new demo image in the release commit. Quick fixes keep the pinned demo.
5. It tags the release and waits for the image from [release workflow](./.github/workflows/release.yml).
6. It asks to touch the hardware key from [`verifier/allowed_signers`](./verifier/allowed_signers) to sign the image.
7. It asks to paste the signature as a comment to `release` environment approval.
8. It waits for [verifier](./verifier/) to check the image.
9. It asks to open SSH in Hetzner Cloud Firewall and asks the server to deploy the version. The server checks the verifier’s signature by itself.

### Translations

Change only English texts. The agent translates them by `pnpm translate` before the release. It is Claude Code by default, use `AGENT=codex pnpm translate` for Codex.

Problems, which the agent can’t fix by translation, like a layout too small for long words, are saved to `FIX_FOR_TRANSLATE.md`. Fix them in the code and delete the file, git ignores it.

To fix a translation:

1. Add the right word or style to `docs/development/translations.LANG.md`, so the agent will not repeat the mistake. Skip it if the mistake is only in one place.
2. Fix current translations in files like `core/messages/BLOCK/LANG.jsonc` or `docs/NAME.LANG.md` ([all files](./docs/development/translations.md)), because the agent translates only new and changed texts. Keep the English text or hash in comments: we find outdated translations by them.

To add a language:

1. If the language is not in Latin or Cyrillic, add a font with its alphabet to [`landings/layout/layout.css`](./landings/layout/layout.css): Catamaran has only Latin. Use the same `font-family` and `unicode-range`, so other pages will not download it.
2. Add it to `LOCALES` in [`api/index.ts`](./api/index.ts) and run `pnpm translate` in Dev Container. The agent asks about the style and words, and writes the draft to `docs/development/translations.LANG.md`.
3. Edit the draft and commit it.
4. Run `pnpm translate` again. Check `git diff` and pictures in `.translations/`, and commit.
5. Optionally, add feeds in this language for the demo to `web/demo/demo-feeds.LANG.opml` and `web/demo/demo-sources.LANG.json`, and put their categories for Fun to `FAST` in [`build-demo-db.ts`](./web/demo/build-demo-db.ts). In [`screenshots.ts`](./landings/scripts/screenshots.ts), set a feed for the phone screenshot in `SWIPED_FEEDS` and translate posts of the filter screenshot in `FAKE_REPOSTS`. Without them, the demo has a translated interface and English posts.

### Self-Hosted

1. Run the image without `ROLE`. It keeps the database in the `slowreader` volume:

   ```sh
   docker run --name slowreader -p 2553:2553 -v slowreader:/data -e DATABASE_URL=file:///data -e WEB_ORIGIN=http://127.0.0.1:2553 -e 'PROXY_ORIGIN=^http://127\.0\.0\.1:2553$' ghcr.io/hplush/slowreader:dev
   ```

   Replace `127.0.0.1:2553` in `WEB_ORIGIN` and `PROXY_ORIGIN` if you use your own domain.

2. Open the app and create cloud accounts for yourself and everyone who will use your server.

3. Close sign-up. Until this step, anyone who can open your server can create an account there. Restart the server with `DISABLE_SIGN_UP`. Accounts stay in the volume:

   ```sh
   docker stop slowreader && docker rm slowreader
   ```

   ```sh
   docker run --name slowreader -p 2553:2553 -v slowreader:/data -e DATABASE_URL=file:///data -e WEB_ORIGIN=http://127.0.0.1:2553 -e 'PROXY_ORIGIN=^http://127\.0\.0\.1:2553$' -e DISABLE_SIGN_UP=1 ghcr.io/hplush/slowreader:dev
   ```

To add another user later, restart the server without `DISABLE_SIGN_UP` until they create an account.

The browser extension works only on `slowreader.app` domains, so the server downloads feeds by own CORS proxy.

See [environment variables](#environment-variables) for other options.

Releases have `amd64` and `arm64` images.

Every release has `sbom.cdx.json` CycloneDX SBOM with system packages, health check tool, Node.js, server’s production npm packages, and npm packages inside web client and landing assets (not build tools like Vite). Servers also give it on `/.well-known/sbom`. The image also has SPDX SBOM attestation with system packages.

## Guides

- [How to Add New Page to Web Client?](./docs/development/new-page.md)
- [How to Change the Action & Data Format?](./docs/development/migrations.md)
- [How We Keep Slow Reader Secure?](./docs/development/security.md)
