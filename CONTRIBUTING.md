# Contributing

We are very welcome for new developers.

We will try to give you **good feedback** in pull requests with explanations and guidance to learn something new.

- [Language](#language)
- [Where to Ask Questions](#where-to-ask-questions)
- [How to Start](#how-to-start)
  - [Install Environment](#install-environment)
  - [Run Web Client](#run-web-client)
- [Learn the Project](#learn-the-project)
  - [Text Editor Settings](#text-editor-settings)
  - [Learn App Architecture](#learn-app-architecture)
- [Guidelines](#guidelines)
  - [Commits](#commits)
  - [Branches](#branches)

## Where to Ask Questions

- Don’t know anything and need assistance?
- Have some unknown issue running the project server for development?
- Don’t know how to contribute?

You can ask any question to the maintainer in Telegram: **[`@sitnik`](https://t.me/sitnik)**. You can ask in _English_, _Russian_, or _Spanish_.

## How to Start

### Install Environment

1. Install environment:
   - For long-term contribution, we recommend installing Docker and [Dev Container](https://containers.dev) plugin to your text editor. All developers will have the same environment and the development tool will be isolated from the system in the container.
     - [VS Code guide](https://code.visualstudio.com/docs/devcontainers/tutorial)
     - [Jet Brains IDEs](https://www.jetbrains.com/help/idea/start-dev-container-inside-ide.html)
     - [Zed](https://zed.dev/docs/dev-containers)
     - [CLI tool](https://github.com/devcontainers/cli)

     Then run the project inside that Dev Container. VS Code asks your in popup. But you can manually do it by pressing <kbd>⇧</kbd><kbd>⌘</kbd><kbd>P</kbd> (Mac) / <kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>P</kbd> (Windows/Linux), selecting `Dev Containers: Open Folder in Container…` and then opening `slowreader/` folder.

   - You can also manually install [Node.js](https://nodejs.org/en/download/package-manager) and [pnpm](https://pnpm.io/installation) versions according to `.node-version` file and `packageManager` key in `package.json`.

2. Then install all npm dependencies by `pnpm`:

   ```sh
   pnpm install
   ```

3. Run tests to be sure that everything is OK (open issue if tests don’t work in your environment):

   ```sh
   pnpm test
   ```

### Run Web Client

To run web clients, just call in the root of the project:

```sh
pnpm start
```

It will run a web server and proxy (the website, by default, can make HTTP requests only to its own servers; we need a proxy to send requests to RSS feeds on other servers).

To run the visual testing tool (Storybook):

```sh
pnpm -F web visual
```

It will show all UI components and all possible states of pages. It is the best tool to test browser compatibility or change CSS.

## Learn the Project

### Learn App Architecture

Before any significant changes, read all **[`README.md`](README.md)** to understand app architecture.

## Guidelines

Check also [`AGENTS.md`](./AGENTS.md) since many requirements for LLM can be applied to humans too.

### Commits

We care about good commit messages. Try to think about them and describe more:

```diff
- git commit -m 'Fix issue'
+ git commit -m 'Fix <Loader> style in Safari'
```

In commit’s messages example **why** you did changes, **not what** you changed:

```diff
- git commit -m 'Add .editorconfig'
+ git commit -m 'Add .editorconfig to sync text editor settings'
```

We recommend signing [your commits](./docs/development/onboarding.md#enable-signing-git-commits).

### Branches

There is no any specific rules about git branch names.
