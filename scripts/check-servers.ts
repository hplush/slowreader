#!/usr/bin/env node
// Claude Code Stop hook to not let an agent finish the work while a server,
// which this agent started, is still listening.

import { readdirSync, readFileSync, readlinkSync } from 'node:fs'

let input = JSON.parse(readFileSync(0, 'utf8')) as {
  session_id: string
  stop_hook_active: boolean
}
// Agent can leave the server after the first warning,
// if the developer asked to keep it
if (input.stop_hook_active) process.exit(0)

let ports = new Map<string, number>()
for (let file of ['/proc/net/tcp', '/proc/net/tcp6']) {
  for (let line of readFileSync(file, 'utf8').split('\n')) {
    let columns = line.trim().split(/\s+/)
    if (columns[3] === '0A') {
      ports.set(
        `socket:[${columns[9]}]`,
        parseInt(columns[1]!.split(':').pop()!, 16)
      )
    }
  }
}

let servers = new Set<string>()
for (let pid of readdirSync('/proc')) {
  try {
    let variables = readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0')
    if (variables.includes(`CLAUDE_CODE_SESSION_ID=${input.session_id}`)) {
      for (let fd of readdirSync(`/proc/${pid}/fd`)) {
        let port = ports.get(readlinkSync(`/proc/${pid}/fd/${fd}`))
        if (port) {
          let command = readFileSync(`/proc/${pid}/cmdline`, 'utf8')
          servers.add(
            `PID ${pid}, port ${port}: ${command.replaceAll('\0', ' ')}`
          )
        }
      }
    }
  } catch {
    // Not a process, process of another user, or it exited during the check
  }
}

if (servers.size > 0) {
  process.stderr.write(
    'Kill servers you started before finishing the work. Kill by PID: ' +
      '`pkill -f` matches your own shell too and kills it instead.\n' +
      [...servers].join('\n') +
      '\n'
  )
  process.exit(2)
}
