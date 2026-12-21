import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'

const root = fileURLToPath(new URL('../', import.meta.url))

export async function worker(t, app, config = {}, secrets = '') {
  const dir = mkdtempSync(join(tmpdir(), 'workers-v-'))
  execFileSync(process.execPath, [resolve(root, 'scripts/build.mjs'), resolve(root, app)],
    { cwd: dir, stdio: 'inherit' })
  writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({
    name: 'workers-v-test', main: 'dist/worker.mjs', compatibility_date: '2026-12-01', ...config
  }))
  if (secrets) writeFileSync(join(dir, '.dev.vars'), secrets)
  return start(t, dir)
}

export async function start(t, dir, cleanup = dir) {
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const { port } = socket.address()
  socket.close()
  await once(socket, 'close')
  const child = spawn(process.execPath, [
    resolve(root, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--local',
    '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--test-scheduled'
  ], {
    cwd: dir, detached: true,
    env: { ...process.env, PATH: resolve(root, '.tools/emsdk/upstream/emscripten') + ':' + process.env.PATH,
      WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: dir, NO_COLOR: '1' }
  })
  let logs = ''
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) {
      process.kill(-child.pid, 'SIGTERM')
      await once(child, 'exit')
    }
    if (!t.passed) console.error(logs)
    rmSync(cleanup, { recursive: true, force: true })
  })
  await new Promise((ready, reject) => {
    const timer = setTimeout(() => reject(new Error('Wrangler timed out')), 60000)
    child.once('exit', () => {
      clearTimeout(timer)
      reject(new Error('Wrangler stopped'))
    })
    for (const stream of [child.stdout, child.stderr]) stream.on('data', data => {
      logs += data
      if (logs.includes('Ready on')) {
        clearTimeout(timer)
        ready()
      }
    })
  })
  return 'http://127.0.0.1:' + port
}
