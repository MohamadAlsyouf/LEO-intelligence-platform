import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

type Owner =
  | { state: 'absent' | 'running' | 'unverified' | 'released' }
  | { state: 'abandoned'; token: string | null }

const ownerName = /^([1-9]\d{0,9})\.[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const code = (e: unknown) => (e as NodeJS.ErrnoException).code

async function inspect(path: string): Promise<Owner> {
  let token: string | null = null
  let pid: number
  try {
    const info = await lstat(path)
    if (info.isDirectory()) {
      const entries = await readdir(path)
      // A lock is installed nonempty. Only release exposes an empty directory.
      if (!entries.length) return { state: 'released' }
      if (entries.length !== 1) return { state: 'unverified' }
      token = entries[0]
      pid = Number(ownerName.exec(token)?.[1])
      // Windows directory listings can label a synced regular file as a
      // link. Check the token itself without following a real symlink.
      if (!Number.isInteger(pid) || !(await lstat(join(path, token))).isFile())
        return { state: 'unverified' }
    } else if (info.isFile() && info.size <= 10) {
      // Earlier LEO to GEO versions wrote only a decimal PID to ingest.lock.
      const owner = await readFile(path, 'utf8')
      if (!/^[1-9]\d{0,9}$/.test(owner)) return { state: 'unverified' }
      pid = Number(owner)
    } else return { state: 'unverified' }
  } catch (error) {
    return { state: code(error) === 'ENOENT' ? 'absent' : 'unverified' }
  }
  if (!Number.isInteger(pid) || pid > 0x7fffffff) return { state: 'unverified' }
  if (pid === process.pid) return { state: 'running' }
  try {
    process.kill(pid, 0)
    return { state: 'running' }
  } catch (error) {
    return code(error) === 'ESRCH' ? { state: 'abandoned', token } : { state: 'unverified' }
  }
}

export async function lockState(dir: string) {
  const { state } = await inspect(join(dir, 'ingest.lock'))
  return state === 'released' ? 'absent' : state
}

// Multiple starters can have observed the same dead PID. Remove only the
// observed token. A later writer has a different token, so even a delayed
// reaper cannot unlink it. rmdir never removes a nonempty replacement.
async function release(path: string, token?: string) {
  if (token) await unlink(join(path, token))
  try {
    await rmdir(path)
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(code(error) ?? '')) throw error
  }
}

type Release = () => Promise<void>

export async function acquireLock(dir: string, retry = true): Promise<Release | undefined> {
  await mkdir(dir, { recursive: true })
  const path = join(dir, 'ingest.lock')
  const prior = await inspect(path)
  if (prior.state === 'running' || prior.state === 'unverified') return
  if (prior.state === 'released') await release(path)
  if (prior.state === 'abandoned') {
    try {
      // unlink on a legacy file cannot delete a new writer's directory.
      if (prior.token === null) await unlink(path)
      else await release(path, prior.token)
    } catch (error) {
      if (code(error) !== 'ENOENT') {
        const current = await inspect(path)
        if (current.state === 'abandoned' && current.token === prior.token) throw error
        return
      }
    }
  }

  // Rename installs the complete owner atomically. On local filesystems it
  // cannot replace a nonempty directory, including on concurrent startups.
  const token = `${process.pid}.${randomUUID()}`
  const candidate = join(dir, `.ingest-${token}`)
  await mkdir(candidate, { mode: 0o700 })
  try {
    await writeFile(join(candidate, token), '', { flag: 'wx', mode: 0o600 })
    await rename(candidate, path)
  } catch (error) {
    await unlink(join(candidate, token)).catch((e) => {
      if (code(e) !== 'ENOENT') throw e
    })
    await rmdir(candidate)
    // Windows can report EPERM/EACCES instead of EEXIST on contention.
    if ((await inspect(path)).state !== 'absent') return
    // A successful competitor may already have finished by now. Re-read
    // its ledger under a fresh lock, but never retry persistent I/O failures.
    if (retry && ['EPERM', 'EACCES', 'ENOTEMPTY', 'EEXIST'].includes(code(error) ?? ''))
      return acquireLock(dir, false)
    throw error
  }
  return () => release(path, token)
}
