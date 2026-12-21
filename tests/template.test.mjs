import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { start } from './wrangler.mjs'

test('VPM Git install, plain import and project-local Wrangler build', async t => {
  const parent = mkdtempSync(join(tmpdir(), 'workers-v-template-'))
  const modules = join(parent, 'vmodules')
  const dir = join(parent, 'hello-v')
  const env = { ...process.env, VMODULES: modules, VPM_LOCAL_INSTALLS: join(parent, 'records') }
  const run = (cwd, command, ...args) => execFileSync(command, args, { cwd, env, encoding: 'utf8', stdio: 'pipe' })

  // Test the checked-out commit, including on a fork or before it reaches main.
  const source = pathToFileURL(process.cwd()).href
  run(parent, 'v', 'install', '--git', source)
  const installed = join(modules, 'workers')
  assert.ok(existsSync(join(installed, 'v.mod')))
  const create = () => run(parent, process.execPath, join(installed, 'scripts/create.mjs'), dir)
  create()
  assert.throws(create, /EEXIST/)
  assert.equal(JSON.parse(readFileSync(join(dir, 'wrangler.json'))).name, 'hello-v')
  assert.ok(!existsSync(join(dir, 'workers')))
  assert.ok(!existsSync(join(dir, 'vendor')))
  // No -path flag and no local checkout. This must use the global VPM module.
  run(dir, 'v', '-check', 'src')

  const manifest = join(dir, 'v.mod')
  const git = 'https://github.com/james-yusuke/workers-v'
  const contents = readFileSync(manifest, 'utf8')
  assert.ok(contents.includes(git))
  assert.ok(contents.includes("name: 'hello_v'"))
  writeFileSync(manifest, contents.replace(git, source))
  env.VMODULES = join(parent, 'empty')
  run(dir, 'v', 'install', '--local')
  run(dir, 'v', 'install', '--local', '--frozen')
  run(dir, 'v', '-check', 'src')
  const lock = JSON.parse(readFileSync(join(dir, 'v.mod.lock')))
  assert.equal(lock.modules[source].revision, run(process.cwd(), 'git', 'rev-parse', 'HEAD').trim())

  const base = await start(t, dir, parent)
  assert.equal(await (await fetch(base)).text(), 'Hello from V!')
  assert.equal((await fetch(base + '/missing')).status, 404)
})
