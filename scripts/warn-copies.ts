#!/usr/bin/env node
// Claude Code PostToolUse hook to remind an agent, which changed the app’s
// error page or its static copy, about the other copies.

import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

let input = JSON.parse(readFileSync(0, 'utf8')) as {
  tool_input: { file_path: string }
}
let changed = relative(
  join(import.meta.dirname, '..'),
  input.tool_input.file_path
)

if (
  [
    'web/pages/fatal.svelte',
    'web/public/404.html',
    'web/public/500.html'
  ].includes(changed)
) {
  let output = JSON.stringify({
    hookSpecificOutput: {
      additionalContext:
        'App’s error page (`web/pages/fatal.svelte`, error mode styles ' +
        'and icons) is duplicated in static `web/public/404.html` ' +
        'and `web/public/500.html`. Change all of them together.',
      hookEventName: 'PostToolUse'
    }
  })
  process.stdout.write(output)
}
