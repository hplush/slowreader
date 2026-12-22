# Slow Reader Android App

_See the [full architecture guide](../README.md) first._

Small wrapper, which opens the web client in user’s browser without browser UI and gives it haptics and network requests without the CORS limit.

## Project Structure

- [`src/main/`](./src/main/): the app: code, permissions, texts, and colors.
- [`src/debug/`](./src/debug/): changes for debug APK: different name and URL of the local web client.
- [`api.ts`](./api.ts): message types between the app and the web client.
- [`build.gradle.kts`](./build.gradle.kts): main build config: supported Android versions, app version, and dependencies.
- [`settings.gradle.kts`](./settings.gradle.kts): project name for APK file and where Gradle downloads plugins and dependencies.
- [`gradle.properties`](./gradle.properties): forbids Gradle to download Android SDK, because Dev Container has it with checked checksum.
- `build/`: Gradle will build APK here.

## Development

It works only in Dev Container on x64. Google has no Android build tools for Linux on ARM.

Build APK:

```sh
cd android
gradle assembleDebug
```

Enable **Wireless debugging** in phone’s developer options, choose **Pair device with pairing code** there, and use IP, ports, and code from the phone:

```sh
adb pair 192.168.1.2:37000 123456
adb connect 192.168.1.2:41000
```

Give the phone access to the local web client and server, install APK, and run them on `localhost`, because passkeys do not work on `127.0.0.1`:

```sh
adb reverse tcp:2553 tcp:2553
adb reverse tcp:2554 tcp:2554
adb install build/outputs/apk/debug/slowreader-debug.apk
WEB_ORIGIN=http://localhost:2553 pnpm start
```

Gradle generates a new debug key in each Dev Container, and Android refuses an update with another key. After container rebuild remove the old APK from the phone first:

```sh
adb uninstall app.slowreader.debug
```
