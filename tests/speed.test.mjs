import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { start } from './wrangler.mjs'

test('speed mode isolates overlapping events and preserves data across async calls', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'workers-v-speed-'))
  execFileSync(process.execPath, [resolve('scripts/build.mjs'), resolve('tests/speed'), '--speed'],
    { cwd: dir, stdio: 'inherit' })
  writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({
    name: 'workers-v-speed', main: 'entry.mjs', compatibility_date: '2026-12-01',
    d1_databases: [{ binding: 'DB', database_name: 'local', database_id: 'local' }]
  }))
  writeFileSync(join(dir, 'entry.mjs'), `
    import worker from './dist/worker.mjs'
    export default { fetch(req, env) {
      return worker.fetch(req, { DB: env.DB, async TRANSFORM(path, data, tag) {
        if (path === '/fail') throw Error('error')
        await new Promise(resolve => setTimeout(resolve, Number(tag) % 5))
        return tag + '|' + data
      } })
    } }
  `)
  const base = await start(t, dir)
  const send = (path, body) => fetch(base + path, {method:'POST', body})
  const first = await send('/echo?tag=0','first')
  const bodies = Array.from({length:24}, (_,i) => String(i) + '🌍\\0'.repeat(i ? 60 : 130000))
  const responses = await Promise.all(bodies.map((b,i) => send('/echo?tag='+i, b)))
  for (let i=0; i<bodies.length; i++) assert.equal(await responses[i].text(), i+'|'+bodies[i])
  assert.equal(await first.text(), '0|first')
  assert.equal((await send('/fail','test')).status, 400)
  assert.equal(await (await send('/echo?tag=1','')).text(), '1|')
  assert.equal((await send('/value','')).status, 404)
  assert.equal(await (await send('/value','世界')).text(), '世界')
  assert.deepEqual(await (await send('/json','a"b')).json(), [{value:'a"b'}])
})
