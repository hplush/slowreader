# How to Translate?

Rules for the agent, which `pnpm translate` runs, and for everyone who edits translations by hand. Style and words of each language are in `translations.LANG.md` next to this file.

`LANG` below is the code of the language, like `ru`.

## Rules

- Translate the meaning, not words. Write as a native speaker would write it in an app.
- Look where the text is used before translating it: find the message in `core/` and `web/`. The same English word can be a button, a status, and a noun.
- Buttons, menu items, and tabs have little place. Take the shortest natural word.
- Keep `{params}`, `%s`, tags, links, and code as they are. You can change their order.
- Use words from the list of the language. If you translate a new term, which will be used again, add it to the list.
- Do not translate Slow Reader and names of services.
- If English was changed, but the translation is still right (for example, we fixed a typo), do not rewrite the translation. Update only the English text or hash in the comment above it, so the script will not find it as outdated.
- Delete translations of texts, which are not used anymore.

## App

`core/messages/BLOCK/LANG.jsonc` has the English text above every message. It is always a single line, new line inside the text is `\n`.

```jsonc
{
  // About the app
  "about": "О приложении",
  // {count} record | {count} records
  "experimentRecordsCount": {
    "one": "{count} запись",
    "few": "{count} записи",
    "many": "{count} записей"
  }
}
```

Plural forms are categories from `Intl.PluralRules` of the language. In English, `many` is used instead of `other`.

The script writes `core/messages/LANG.ts` by itself.

## Landings

`landings/PAGE/PAGE.LANG.json` has the English text as the key. Tags have no attributes. If the text has the same tag twice, they have numbers: `<a1>` and `<a2>`. If you change the order of links, keep the number with its link: the script finds the URL by it.

```json
{
  "See <a>how crazy we are</a> about your security.": "Посмотрите, <a>насколько мы помешаны</a> на безопасности."
}
```

Texts, which are on several pages, and labels of releases are in `landings/layout/layout.LANG.json`.

## Docs

The first line of `docs/NAME.LANG.md` has the hash of the English file. The script gives this line.

```md
<!-- en: 88cce25f -->

# Политика конфиденциальности

Это перевод. Если он расходится с <a href="/docs/privacy" hreflang="en">английской версией</a>, верна английская.
```

`docs/privacy.LANG.md` is a legal document. Always start it with the note from the example above in your language, even though English does not have it. Never delete this note. Keep the link with `hreflang="en"`, so it opens the English page.

If only a part of the English file was changed, the script shows the diff. Change only the same paragraphs.

## Releases

`CHANGELOG.LANG.md` has the same format as `CHANGELOG.md`, starts with a `# ` title, and new releases go first. Copy the version and the line with the date. The end of every release has the hash of the English one.

```md
## 0.20261224.0

_2026-12-24 · +3483 −757_

### Название

Текст.

<!-- en: 3f9c2b7a -->
```

## Style and Words

`docs/development/translations.LANG.md` has two sections:

```md
# Russian

## Style

- How the app speaks to the user, with an example.
- Form of buttons, statuses, and errors, with an example of each.
- Quotes, dashes, and other typography.

## Words

- feed (source): …
- Useful / Fun: …
```

## Android, iOS, and Extension

A few texts are outside of the web client: in the share dialog, iOS Settings, extension stores, or on the screen before the web client is opened. You will not find them in `core/` and `web/`, so every text is described below.

User sees them next to texts of the system. Take names of buttons and settings, like Focus on iOS, from Android, iOS, and browsers in this language. Names of our sections and features must be the same as in `core/messages/`.

### Android

Small app, which opens the web client in user’s browser.

- `read_later`: name of our action in the share dialog of other apps. It has place for 2–3 words.
- `change_server`, `server_domain`, `open`, `checking`, `not_slow_reader`, `use_server`: screen where people with own server put its domain. `%s` is a domain.
- `outdated_*`: the same screen, when the server is too old for the app.
- `no_browser_*`, `install_chrome`: screen on a phone without a suitable browser.

`android/src/main/res/values-LANG/strings.xml`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
  <!-- Use %s -->
  <string name="use_server">Использовать %s</string>
</resources>
```

### iOS

App with the web client inside and native menu.

- “Will be in Read later”, “No link to save”: shown for a second after sharing a link from another app.
- “Lock Fun” and other texts about Fun: iOS Settings → Focus. `coach` messages tell user to find “Lock Fun” there, so it must be the same text.
- “No internet” and texts near it: full screen on the first start.
- “OK”, “Cancel”: buttons of a system dialog with a question from the web client.
- `NSPhotoLibraryAddUsageDescription`: iOS shows it, when it asks for access to photos.
- `CFBundleDisplayName`: name of our action in the share dialog.

`ios/Shared/LANG.lproj/Localizable.strings` has the English text as the key:

```txt
"Try again" = "Повторить";
```

`InfoPlist.strings` in `ios/App/LANG.lproj/` and `ios/Share/LANG.lproj/` have it in a comment:

```txt
/* Read later in Slow Reader */
"CFBundleDisplayName" = "Прочитать позже в Slow Reader";
```

### Extension

Downloads feeds for the web client.

- `name`, `description`: list of extensions in the browser and extension stores. Up to 75 and 132 characters.
- `why`, `allow`: page which asks for access to all sites, and its button.
- `lang`: code of the language.

`extension/_locales/LANG/messages.json`:

```json
{
  "allow": {
    "description": "Allow the sites",
    "message": "Разрешить доступ к сайтам"
  }
}
```
