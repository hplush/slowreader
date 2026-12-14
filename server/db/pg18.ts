import { PGlite } from '@electric-sql/pglite'
import { existsSync } from 'node:fs'
import { mkdir, readdir, rename, rm, rmdir } from 'node:fs/promises'
import { join } from 'node:path'

const TMP = 'upgrade.tmp'
const READY = 'upgrade.ready'
const MOVE = 'upgrade.move'
const BACKUP = 'pg18-backup'

async function moveEntries(
  from: string,
  to: string,
  skip: string[] = []
): Promise<void> {
  for (let name of await readdir(from)) {
    if (!skip.includes(name)) await rename(join(from, name), join(to, name))
  }
}

async function buildPg19(path: string): Promise<void> {
  process.stdout.write(
    'Converting database from PostgreSQL 18 to 19. ' +
      'It can need 1 GB of memory or more\n'
  )
  await rm(join(path, TMP), { force: true, recursive: true })
  let { PGlite: PGlite18 } = await import('pglite-pg18')
  let { pgDump } = await import('@electric-sql/pglite-tools/pg_dump')
  let old = new PGlite18(path)
  let file = await pgDump({ pg: old as unknown as PGlite })
  let dump = await file.text()
  await old.close()
  let next = new PGlite(join(path, TMP))
  await next.exec(dump)
  await next.close()
  await rename(join(path, TMP), join(path, READY))
}

export function inPgMigration(path: string): boolean {
  return existsSync(join(path, READY)) || existsSync(join(path, MOVE))
}

export async function convertPg18(path: string): Promise<void> {
  if (!existsSync(join(path, MOVE))) {
    if (!existsSync(join(path, READY))) await buildPg19(path)
    let backup = join(path, BACKUP)
    await mkdir(backup, { recursive: true })
    await moveEntries(path, backup, [BACKUP, READY])
    await rename(join(path, READY), join(path, MOVE))
  }
  await moveEntries(join(path, MOVE), path)
  await rmdir(join(path, MOVE))
  process.stdout.write(
    `Database is converted. Old files are in ${join(path, BACKUP)}\n`
  )
}
