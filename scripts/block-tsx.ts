#!/usr/bin/env node
// Claude Code PreToolUse hook to stop an agent from running TypeScript
// by tsx or ts-node, since Node.js runs .ts files by itself.

import { readFileSync } from 'node:fs'

let input = JSON.parse(readFileSync(0, 'utf8')) as {
  tool_input: { command: string }
}

const RUNNER =
  /(?:^\s*|[;&|(]\s*|\s(?:npx|pnpm|yarn|exec|dlx|--import|--loader|--require|-r)\s+)(?:tsx|ts-node)(?:[\s/]|$)/m

if (RUNNER.test(` ${input.tool_input.command}`)) {
  let output = JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason:
        'Run .ts files by `node file.ts` without tsx or ts-node'
    }
  })
  process.stdout.write(output)
}
