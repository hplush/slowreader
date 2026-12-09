#!/usr/bin/env node
// Script to check that README.md of every project mentions:
// - Every folder of the project as `folder/` or a link to ./folder/.
// - Every script from package.json as `pnpm -F project script`. Scripts
//   with a colon are skipped, since other scripts run them by pattern.

import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { styleText } from 'node:util'

const ROOT = join(import.meta.dirname, '..')

let files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard'],
  { cwd: ROOT }
)
  .toString()
  .split('\n')

let failed = false

function error(message: string): void {
  process.stderr.write(styleText('red', `${message}\n`))
  failed = true
}

for (let readme of globSync(['README.md', '*/README.md'], { cwd: ROOT })) {
  let project = dirname(readme)
  let prefix = project === '.' ? '' : `${project}/`
  let text = readFileSync(join(ROOT, readme)).toString()

  let dirs = new Set(
    files
      .filter(file => file.startsWith(prefix))
      .map(file => file.slice(prefix.length).split('/'))
      .filter(parts => parts.length > 1)
      .map(parts => parts[0]!)
  )
  for (let dir of dirs) {
    if (
      // Folder deleted without git add is still in git ls-files
      existsSync(join(ROOT, project, dir)) &&
      !text.includes(`\`${dir}/`) &&
      !text.includes(`(./${dir}/`)
    ) {
      error(`${readme} does not mention ${dir}/ folder`)
    }
  }

  let pkg = join(ROOT, project, 'package.json')
  if (existsSync(pkg)) {
    let { scripts } = JSON.parse(readFileSync(pkg).toString()) as {
      scripts?: Record<string, string>
    }
    for (let name in scripts) {
      let command =
        project === '.' ? `pnpm ${name}` : `pnpm -F ${project} ${name}`
      if (
        !name.includes(':') &&
        !new RegExp(`${command}(?![\\w:-])`).test(text)
      ) {
        error(`${readme} does not mention ${command} script`)
      }
    }
  }
}

if (failed) process.exit(1)
