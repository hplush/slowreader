# Slow Reader Landings

Promotion materials.

_See the [full architecture guide](../README.md) first._

## Project Structure

- [`root/`](./root/): page on `/` with its own CSS and JS. The build renames `root.html` to `index.html`. Open it with `?guest` to see it as a new user and `?dev` to see the development preview note.
- [`rss/`](./rss/): page on `/rss` for RSS users. It is a copy of `root/` with its own texts and sections, so a design change in one page needs the same change in the other.
- [`og/`](./og/): page on `/og`, which the build renders to `og.jpg` for social networks.
- [`layout/`](./layout/): header, footer, styles, and script shared by all pages, and the template for [`docs/`](../docs/) pages. The build renders each `docs/*.md` and [`CHANGELOG.md`](../CHANGELOG.md).
- [`generated-images/`](./generated-images/): AVIF sources for pages and prompts to generate them.
- [`images/`](./images/): SVG logos of the project authors for the footer.
- [`vite/`](./vite/): Vite plugins of the build.
- [`postcss/`](./postcss/): custom PostCSS plugins.
- [`scripts/`](./scripts/): tools to prepare the sources.
- [`chromium.ts`](./chromium.ts): launches Chromium for the build and scripts, downloading it on first run.
- [`postcss.config.ts`](./postcss.config.ts): PostCSS plugins for pages CSS, some of them are taken from [web client](../web/postcss/).
- `generated/`: resized images for `srcset`, made by the build.
- `screenshots/`: web client screenshots for pages, made by `pnpm -F landings screenshots`.
- `dist/`: `pnpm build` will build the result here. Assets go to `landing/`, and smaller `srcset` images to `landing/small/`, which [web client](../web/.size-limit.jsonc) keeps out of the page budget.

## Scripts

- `pnpm -F landings start`: watch and rebuild `dist/` on every change.
- `pnpm -F landings build`: build production files in `landings/dist/`.
- `pnpm -F landings save-images`: convert new PNG from generator in `generated-images/*/` to AVIF source to store.
- `pnpm -F landings screenshots`: open the web client with the demo database and save screenshots from the list in [`scripts/screenshots.ts`](./scripts/screenshots.ts) to `screenshots/`.

## Deploy

[Web client](../web/) build includes the landing, so its nginx serves the landing on `/`. [Self-hosted](../README.md#self-hosted) image opens the app on `/`, because users already chose the app.
