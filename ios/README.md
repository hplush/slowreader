# Slow Reader iOS App

_See the [full architecture guide](../README.md) first._

Small Swift app, which opens the web client from `slowreader.app` and gives it a native menu, native popup buttons, haptics, network requests without the CORS limit, locking Fun by iOS Focus, and adding links to Read later from the share dialog of other apps.

iOS 26 and later, only iPhone.

- [Project Structure](#project-structure)
- [Development](#development)
- [Test Build](#test-build)
- [After Obtaining Team ID](#after-obtaining-team-id)

## Project Structure

- [`App/`](./App/): the app.
  - [`MainController.swift`](./App/MainController.swift): native menu.
  - [`PopupButtons.swift`](./App/PopupButtons.swift): native popup buttons.
  - [`Page.swift`](./App/Page.swift): web view and messages between the app and the web client.
  - [`Downloads.swift`](./App/Downloads.swift): network requests.
  - [`FocusFilter.swift`](./App/FocusFilter.swift): Fun lock in user’s Work or Sleep Focus.
- [`Share/`](./Share/): share extension. iOS does not allow it to open the app, so it only saves the link.
- [`Shared/`](./Shared/): code for both of them.
- [`SlowReader.xcodeproj/`](./SlowReader.xcodeproj/): build config. New files in the folders above are added to the build automatically.
- [`api.ts`](./api.ts): message types between the app and the web client. [`Messages.swift`](./App/Messages.swift) has a copy of them.

The web part is in [`web/wrapper/ios.ts`](../web/wrapper/ios.ts), [`web/ui/navbar/ios.svelte`](../web/ui/navbar/ios.svelte), and [`web/ui/popup-ios.svelte`](../web/ui/popup-ios.svelte).

## Development

It works only on macOS with Xcode 27.1 or later.

Run `pnpm start` in the project root, open `ios/SlowReader.xcodeproj` in Xcode, select a simulator, and press **Run**. Debug build opens the web client from `localhost:2553`.

To run the app on a real iPhone, select your team in **Signing & Capabilities** and change the build configuration to Release in **Product → Scheme → Edit Scheme**. It opens the web client from `slowreader.app`.

Free Apple account is enough. Apple gives every app ID only to one account. If `app.slowreader.beta` is already taken, replace it with your own and do not commit it.

Without a Mac, open a pull request: CI will check that the app builds.

## Test Build

CI builds the app for the simulator after every change in `ios/`. This app opens the web client from `dev.slowreader.app`, so to see changes of the web client just restart the app.

To run it on a Mac with Xcode 27.1 or later:

1. In Xcode open **Xcode → Open Developer Tool → Device Hub** and start a simulated iPhone.
2. Sign in to GitHub, open the last **iOS App** run in [Actions](https://github.com/hplush/slowreader/actions), and download `SlowReader.zip` from its artifacts.
3. Unzip it, then install and open the app:

   ```sh
   xcrun simctl install booted ~/Downloads/SlowReader.app
   xcrun simctl launch booted app.slowreader.beta
   ```

4. Press **See demo**.

## After Obtaining Team ID

1. Replace the temporary app ID `app.slowreader.beta` with the final one in all files of `ios/`. App Store does not allow to change it after the first TestFlight build.
2. Allow the app to use passkeys and sign in to Mastodon and Bluesky. Create `web/public/.well-known/apple-app-site-association` with Team ID and the final app ID:

   ```json
   {
     "webcredentials": {
       "apps": ["TEAMID.APPID"]
     }
   }
   ```

3. Uncomment `apple-app-site-association` in [`web/nginx.conf`](../web/nginx.conf).
4. In **Signing & Capabilities** of the `SlowReader` target in Xcode add **Associated Domains** with `webcredentials:slowreader.app`.
5. Release the app.
