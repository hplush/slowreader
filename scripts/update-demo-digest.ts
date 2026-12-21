#!/usr/bin/env node
// Pin the new demo image in Dockerfile after running Demo Database workflow

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { styleText } from 'node:util'

const DOCKERFILE = join(import.meta.dirname, '..', 'Dockerfile')
const IMAGE = 'hplush/slowreader-demo'
const PINNED = /(?<=ghcr\.io\/hplush\/slowreader-demo@)sha256:[\da-f]{64}/

async function request(url: string, options?: RequestInit): Promise<Response> {
  let response = await fetch(url, options)
  if (!response.ok) throw new Error(`${url} returned ${response.status}`)
  return response
}

async function getLatest(): Promise<string> {
  let auth = await request(
    `https://ghcr.io/token?scope=repository:${IMAGE}:pull`
  )
  let { token } = (await auth.json()) as { token: string }
  let manifest = await request(`https://ghcr.io/v2/${IMAGE}/manifests/latest`, {
    headers: {
      accept: [
        'application/vnd.oci.image.index.v1+json',
        'application/vnd.oci.image.manifest.v1+json',
        'application/vnd.docker.distribution.manifest.v2+json'
      ].join(', '),
      authorization: `Bearer ${token}`
    },
    method: 'HEAD'
  })
  let digest = manifest.headers.get('docker-content-digest')
  if (!digest) throw new Error(`No digest for ${IMAGE}`)
  return digest
}

let pinned = readFileSync(DOCKERFILE, 'utf8').match(PINNED)?.[0]
if (!pinned) throw new Error(`No ${IMAGE} in Dockerfile`)

let latest = await getLatest()
if (latest === pinned) {
  process.stdout.write('Waiting for the new demo image\n')
  while (latest === pinned) {
    await setTimeout(15_000)
    latest = await getLatest()
  }
}

writeFileSync(
  DOCKERFILE,
  readFileSync(DOCKERFILE, 'utf8').replace(PINNED, latest)
)
process.stdout.write(
  `${styleText('red', pinned)} → ${styleText('green', latest)}\n`
)
