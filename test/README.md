# Slow Reader End-to-End Tests

Tests of the deployed app instead of the source code.

## Checks

Check DNS, HTTP, and search engines settings of the deploy by [`checks/`](./checks/). CI repeats it every Wednesday:

```sh
pnpm -F test checks
```

- DNS best practices like DNSSEC and `CAA` by [nslookup.io DNS Health Report](https://www.nslookup.io/dns-health/).
- Real HTTP/3 connection with `HTTPS` DNS record by `curl`.
- HTTP security headers by [Mozilla HTTP Observatory](https://developer.mozilla.org/en-US/observatory).
- Performance, best practices, and indexing by [Lighthouse](https://developer.chrome.com/docs/lighthouse) in [PageSpeed Insights](https://pagespeed.web.dev/).
- Brotli or Zstandard compression instead of gzip.
- TLS certificate is valid for at least 7 more days.

Add new domains and paths to [`sites.json`](./sites.json).

Copy [`.env.sample`](./.env.sample) to `.env` and put keys there. CI takes them from repository secrets.

## Reproducible Builds

Users can build our release from the source code and compare it with the published one to be sure that we did not hide anything in it. A build time or a random file order inside is enough to break it, so we build each release twice and compare the results.

### Docker Image

```sh
pnpm -F test reproducible-docker
```

It builds x86 and ARM images and checks that they run Node.js for their platform. CI also repeats it every Wednesday, because changes of the web client and server do not start it.

ARM is built by emulation. Install it first, if your machine is not ARM: `docker run --privileged --rm tonistiigi/binfmt --install arm64`.

### Android APK

```sh
pnpm -F test reproducible-apk
```

It needs Java, Gradle, and Android SDK from Dev Container. CI runs it there too.
