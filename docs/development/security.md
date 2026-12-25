# How We Keep Slow Reader Secure?

This guide lists our security measures and the attacks they stop. To report a vulnerability, see [Security Policy](../../.github/SECURITY.md).

## Encryption

The server syncs the user’s feeds, posts, and settings, but can’t read them. Attackers who steal our database get only encrypted data and [the metadata](../privacy.md#cloud) we need for sync. The app doesn’t encrypt the local database on the user’s device.

1. **End-to-end encryption.** The app encrypts every change of the user’s data on the device before sending it to the server. Attackers on the server can’t read the change or replace its content, because AES-GCM detects it. The server can read only service actions, like removing a passkey (`SERVER_ACTIONS` in [`core/client.ts`](../../core/client.ts)).
2. **Random size.** Encryption hides the content, but not its size. Attackers could compare the size of an encrypted change with public posts to guess what the user reads. So the app [adds a random number of spaces](https://github.com/logux/client/blob/main/encrypt-actions/index.js) to every change before encryption.
3. **Random data key.** The app encrypts data with a random 256-bit key, which it generates on the device. The server has only copies of this key, encrypted by the user’s password or passkey ([`core/lib/keys.ts`](../../core/lib/keys.ts)).
4. **Generated password.** The app generates a random password instead of asking the user for one. Attackers can’t guess it or find it in a leak from another website.
5. **Passkey secret.** A passkey decrypts the data key by its own secret (WebAuthn PRF). The app removes this secret from the passkey’s answer before sending it to the server ([`core/lib/webauthn.ts`](../../core/lib/webauthn.ts)).
6. **Non-extractable `CryptoKey`.** The encryption key of the user’s data is non-extractable `CryptoKey`. Scripts can use it to encrypt and decrypt while the page is open, but can’t read the key’s bytes. A malicious script can’t steal the key to decrypt the user’s data later on its own server.

## Authentication

1. **Passkeys.** A passkey works only on our domain, so a fake login page can’t use it. It asks for a fingerprint, face, or PIN, so a stolen hardware key is not enough to sign in. Each sign-in signs a new one-time challenge from the server, so attackers can’t repeat an intercepted answer. A password has no such protection, so the app suggests a passkey first.
2. **Hashed secrets.** The database has only hashes of the password’s sign-in part (Argon2id) and session tokens (SHA-256). Attackers with a stolen database can’t use them to sign in.
3. **`HttpOnly` cookie.** The web client keeps the session in a cookie, which scripts can’t read. Even a hacked dependency on our page can’t send the session to attackers to sign in from their own machine.
4. **WebSocket origin check.** CORS doesn’t limit WebSocket, so the server checks the `Origin` header by itself. Another website can’t open a sync connection with the user’s cookie.
5. **Second check for sign-in methods.** Session is not enough to add or remove a passkey or to change the password: the server asks for the password or a passkey again. Attackers with a stolen session can’t replace sign-in methods to take the account.
6. **Limit of attempts.** The server blocks sign-in for up to 15 minutes after 10 failed attempts for the same user or from the same IP address ([`server/lib/limits.ts`](../../server/lib/limits.ts)).

## Server Data

1. **No names and emails.** The app gives a random ID to the user instead of asking for an email. A stolen database doesn’t tell who our users are.
2. **No secrets in logs.** The server removes passwords, session tokens, encrypted keys, and IP addresses from logs. Attackers with access to logs can’t use them to sign in ([`server/lib/redact.ts`](../../server/lib/redact.ts)).
3. **No database port.** The app connects to PostgreSQL by Unix socket, not by network. Attackers who get into the server’s internal network can’t connect to the database ([`infra/tasks/postgresql.yml`](../../infra/tasks/postgresql.yml)).
4. **Encrypted backups.** Our server encrypts backups before uploading them. The storage provider or attackers with access to the storage can’t read them.
5. **Locked backups.** Nobody can delete a backup file during 14 days, even with our storage keys. Attackers on our server can’t destroy the data together with its backups (see [`infra/`](../../infra/README.md#backups)).

## Supply Chain Attacks

A supply chain attack is malicious code, which comes to the project not from our developers, but from a dependency, a build tool, a CI action, or a base image.

### Choosing Dependencies

1. **Few dependencies.** We avoid adding dependencies. Every dependency is one more team, which can be hacked. Before adding one, we compare alternatives by project activity, size, and number of sub-dependencies (see [README](../../README.md#dependencies)).

### Installing Dependencies

1. **Release cooldown.** We do not install a new version during the first day after its release. Malicious versions are usually found and removed by npm in a few hours, so a day of waiting protects us from most of the attacks on popular packages. Only our own and a few well-known packages skip the waiting (`minimumReleaseAge` in [`pnpm-workspace.yaml`](../../pnpm-workspace.yaml)).
2. **npm provenance.** We do not install a version, which was published in a less secure way than the previous ones. Many packages are published from CI, and npm shows a proof that this version was built from a specific commit of the package’s repository. If attackers steal the maintainer’s npm token, they can publish a version only from their own machine without such proof. So when a package, which always had the proof, suddenly releases a version without it, it is a sign of attack and pnpm refuses to install it (`trustPolicy: no-downgrade`).
3. **No install scripts.** We do not run `postinstall` and other scripts of dependencies during the install. These scripts run on developer machines and CI right during `pnpm install` even before anyone uses the package, so they are the favorite place for malicious code. Only `esbuild` can run a script to download its binary (`allowBuilds`).
4. **`--prod` install.** We do not install development tools during the deploy. Linters, tests, and type checkers can be hacked too, but they never get to our servers, because we keep them in `devDependencies` and install only production ones (`--prod`).

### Updating Dependencies

1. **Dependency diff review.** We review the real code changes of updated dependencies, not only the changelog, because malicious code is never mentioned in the changelog (`pnpm update-review` with [Multiocular](https://github.com/ai/multiocular)).
2. **`pnpm audit`.** Every day CI checks our production dependencies, Node.js, nginx, and system libraries of the image for known vulnerabilities (the [Vulnerability Audit](../../.github/workflows/audit.yml) workflow).
3. **[Socket](https://github.com/SocketDev/socket-python-cli)** checks every dependency change for suspicious packages: new install scripts, network access, or obfuscated code.

### Development Environment

1. **Dev Container.** Developers work inside [Dev Container](../../.devcontainer/). If some dependency is malicious, it gets access only to the container, but not to the developer’s SSH keys, browser, and other projects.
2. **Checksums.** Dev Container’s base image, Node.js, and pnpm are checked by hash, so attackers can’t replace them on the download server.

### GitHub Actions

1. **Actions pinned by hash.** We use actions by commit hash, not by version tag. The action’s author or attacker with the author’s account can move a tag to malicious code, but can’t change the code of a commit (`scripts/check-versions.ts` checks it).
2. **Egress allow-list.** CI can connect only to the hosts from the workflow’s allow-list. Even if malicious code runs in CI, it can’t send our secrets away or download the rest of the attack ([Harden Runner](https://docs.stepsecurity.io/harden-runner)).
3. **Minimal job permissions.** Every job gets only the permissions it needs. Tests run a lot of tools, so they can only read the repository. Only the image build and tag jobs can publish images, and only the deploy job can deploy.
4. **`persist-credentials: false`.** Later steps of the job can’t take GitHub token from the repository checkout (`persist-credentials: false`).
5. **Isolated build job.** Image build runs on a separated machine from tests. Nothing from the test machine, where many development tools run, gets into the image.
6. **OIDC deploy.** Staging deploy has no long-living secret, which can be stolen. GitHub gives the deploy job a token, which works a few minutes, and our cloud accepts it only from our deploy workflow.
7. **`workflow_run` previews.** Pull requests from anyone can’t get our secrets. [The first workflow](../../.github/workflows/preview-prepare.yml) builds the preview from the pull request’s code without secrets. [The second one](../../.github/workflows/preview-deploy.yml) has secrets, but is always taken from `main` and never runs the pull request’s code: it only pushes the built image and deploys it, if a maintainer added the `deploy-preview` label.
8. **[zizmor](https://github.com/zizmorcore/zizmor)** checks workflows for known mistakes, which allow attackers to run their code in our CI.

### Docker Image

1. **Pinned images and packages.** Base images, system packages, Node.js, and pnpm are fixed by hash or exact version. A new version can’t get into the image without our review (`pnpm update-docker` updates hashes and versions of system packages).
2. **`.dockerignore` allow-list.** The image gets only the files from the allow-list, so secrets like `.env` from developer’s machine can’t get into the image by mistake ([`.dockerignore`](../../.dockerignore)).
3. **Multi-stage build.** Web client and server are built separately with only their own dependencies. A malicious web client dependency can’t change the server code, which has access to the database.
4. **No network in build.** Dependencies’ code never runs with internet access during the image build. Server has no build step, and web client is built without network. A malicious build tool can’t download the rest of the attack or send anything away.

## Release and Deploy

1. **Hardware keys.** Maintainers use hardware keys as the second factor for their accounts and to access critical parts like our cloud servers. Attackers can steal a password or a one-time code by a fake login page, but a hardware key checks the real domain and never gives its secret away. Malware on the maintainer’s computer can’t copy the key to use it later from its own machine.
2. **Reproducible build.** Anyone can check that we run the published source code. The build is reproducible: building the image from the same commit gives the same files as in our published image. We use the same image for production and self-hosted servers, so there is only one image to check.
3. **Separated time-sensitive image.** Demo database and landing screenshots change on every build, so they come from a separated image, built before every weekly release by [Demo Database workflow](../../.github/workflows/demo-db.yml) and fixed by hash.
4. **Independent verifier.** [Scripts](../../verifier/) on GitLab CI, outside of our GitHub, rebuild every release, check its signatures, and every hour compare `slowreader.app` files with it. Results are on the [status page](https://hplush.gitlab.io/slowreader-verifier/), which also checks `slowreader.app` from your browser, and in the append-only [Rekor](https://docs.sigstore.dev/logging/overview/) log, so nobody can hide a failed check.
5. **Verified deploy.** The server deploys only images that our verifier checked. It downloads the verifier’s result and checks the signature. Attackers with a stolen deploy key or GitHub account can’t deploy their own image (pinned [`cosign.pub`](../../verifier/cosign.pub) in [`infra/`](../../infra/)).

## Runtime

1. **Separated proxy domain.** App and CORS proxy run in separated containers on different domains. Content from any website, which proxy loads, can’t access the app’s storage.
2. **Distroless image.** The final image is distroless: only nginx, Node.js, our code, and their libraries from [Chainguard](https://www.chainguard.dev/) without Linux distribution around them. There is no shell, package manager, or `curl`, so attackers who run code in our server can’t run commands or download their tools.
3. **Non-root read-only container.** The server runs without root rights in a read-only container, so attackers who get into it can’t change our code or leave their files for later.
4. **Node.js permissions.** Server and proxy run with Node.js `--permission`. A malicious server dependency can read only server code, can’t write files, start other processes, or load native code.
5. **gVisor sandbox.** Pull request previews run unreviewed code, so they get even less: read-only file system, no Linux capabilities, and a gVisor sandbox between them and the server’s kernel on our [cloud](https://github.com/hplush/cloud).
6. **Proxy egress firewall.** Proxy loads any URL from users, so the server’s firewall blocks it from loopback, private networks, and Hetzner metadata. Attackers can’t use the proxy to reach our database or internal services (nftables rule for `proxy` user in [`infra/`](../../infra/)).

## Web Client

A malicious dependency in the web client runs in the user’s browser with access to their data, so the browser limits what it can do:

1. **Public manifest.** Every build has `manifest.json` with the commit and hashes of all JS files and main HTML pages. The server returns it on `/manifest.json`, and the image prints it with the `manifest` argument (`docker run --rm ghcr.io/hplush/slowreader manifest`). Our build is [reproducible](../../test/reproducible-docker.sh), so anyone can rebuild the commit and compare manifests to find a server or deploy, which sends users different code.
2. **Content Security Policy.** The page runs only JS from the public manifest and inline scripts from our build. Even a file on our own domain must be listed there, and the browser checks its hash (`script-src` with exact URLs and `integrity`).
3. **Worker policy.** Browsers can’t check worker’s hashes, so workers can load scripts only from the exact URLs in the public manifest and connect only to our domain (Content Security Policy of JS files). Workers can compile any WebAssembly, because SQLite needs it (`'wasm-unsafe-eval'`).
4. **Trusted Types.** Only a few known libraries can insert HTML into the page, and each of them must sanitize it first. A new dependency can’t create its own way to insert HTML or scripts, because the browser accepts only the names from our list (Trusted Types with `trusted-types` list in Content Security Policy).
5. **Default Trusted Types policy.** Web Worker and other script URLs must be from our domain (default Trusted Types policy in [`web/main/trusted-types.ts`](../../web/main/trusted-types.ts)).
6. **Frame and window isolation.** The page can’t be shown inside another website’s frame, can’t send forms to other domains, and other windows can’t get access to it. Attackers can’t trick the user into clicking on our page or read it from their own tab (`frame-ancestors`, `form-action`, and `Cross-Origin-Opener-Policy`).
7. **CORS.** The server answers only to our web client’s domain, and the CORS proxy works only for our domain. Another website can’t use the user’s session or our proxy (CORS with `WEB_ORIGIN` and `PROXY_ORIGIN`).
8. **Own build of Telegram library.** [TDLib](https://github.com/tdlib/td), Telegram’s own library, gets the whole Telegram account of the user, so we do not take somebody’s build of it from npm, where the publisher’s account can be stolen to publish a changed build. We build it in [our own repository](https://github.com/hplush/tdlib) from the sources of an exact commit. Sources, compiler, and other libraries for the build are locked by hash. The build runs only in CI with npm provenance, and a maintainer approves every version with 2FA, so a hacked CI alone can’t release a changed build.
9. **Telegram worker policy.** TDLib runs in its own worker, which can only download our files and connect to Telegram’s servers. A changed library can’t send the session key or private chats to attackers’ server (own Content Security Policy for the worker in [`web/nginx.conf`](../../web/nginx.conf)).
