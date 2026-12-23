#!/usr/bin/env node
// Script to check that .gitignore is only in the root or in the project’s root.

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { styleText } from 'node:util'

const ROOT = join(import.meta.dirname, '..')

let nested = execFileSync(
  'git',
  [
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    ':(glob)*/*/**/.gitignore'
  ],
  { cwd: ROOT }
)
  .toString()
  .split('\n')
  // File deleted without git add is still in git ls-files
  .filter(file => file !== '' && existsSync(join(ROOT, file)))

for (let file of nested) {
  let project = file.split('/')[0]!
  process.stderr.write(
    styleText('red', `Move ${file} rules to ${project}/.gitignore\n`)
  )
}
if (nested.length > 0) process.exit(1)
