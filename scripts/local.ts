import { existsSync } from 'node:fs'
import { sentinel } from './test-marker'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

if (existsSync('.cache/browsers') && !process.env.PLAYWRIGHT_BROWSERS_PATH)
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/browsers')

export async function server(
  port: number,
  baseline = false,
  offline = false,
  dev = false,
  cwd?: string,
) {
  const url = `http://127.0.0.1:${port}`
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      resolve('server/main.ts'),
      ...(baseline ? ['--baseline'] : dev ? ['--dev'] : []),
    ],
    {
      cwd,
      env: {
        ...process.env,
        LEO_TO_GEO_CACHE_ONLY: '1',
        LEOLABS_TOKEN: sentinel,
        PORT: String(port),
        ...(offline ? { LEO_TO_GEO_OFFLINE: '1' } : {}),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  let log = ''
  const append = (data: Buffer) => {
    log = (log + String(data)).slice(-131072)
  }
  child.stderr.on('data', append)
  child.stdout.on('data', append)
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Local preview did not start')), 10000)
    child.on('exit', (code) => {
      clearTimeout(timeout)
      reject(Error(`Server exited ${code}`))
    })
    child.stdout.on('data', (b) => {
      if (String(b).includes(url)) {
        clearTimeout(timeout)
        resolve()
      }
    })
  }).catch((e) => {
    child.kill()
    throw e
  })
  return {
    url,
    close: () => {
      child.kill()
      if (log.includes(sentinel)) throw Error('Test marker in server output')
    },
  }
}
