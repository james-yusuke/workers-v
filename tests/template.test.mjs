import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from './wrangler.mjs'

test('a scaffolded project builds with Wrangler and preserves existing files', async t => {
  const parent = mkdtempSync(join(tmpdir(), 'workers-v-template-'))
  const dir = join(parent, 'hello-v')
  const create = () => execFileSync(process.execPath, ['scripts/create.mjs', dir], {stdio: 'pipe'})
  create()
  assert.throws(create, /EEXIST/)
  assert.equal(JSON.parse(readFileSync(join(dir, 'wrangler.json'))).name, 'hello-v')
  const base = await start(t, dir, parent)
  assert.equal(await (await fetch(base)).text(), 'Hello from V!')
  assert.equal((await fetch(base + '/missing')).status, 404)
})
