import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { worker } from './wrangler.mjs'
import config from '../examples/bindings/wrangler.json' with { type: 'json' }

test('asynchronous bindings in workerd', async t => {
  const origin = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    if (Buffer.concat(chunks).toString() === 'oversized') {
      res.end(Buffer.alloc(4194305))
      return
    }
    res.writeHead(202, { 'x-origin': req.headers['x-client'] })
    res.end(req.method + ' ' + req.url + ':' + Buffer.concat(chunks).toString())
  }).listen(0, '127.0.0.1')
  await once(origin, 'listening')
  t.after(() => origin.close())
  const { build, ...options } = config
  const base = await worker(t, 'examples/bindings', {
    ...options, vars: { ORIGIN: 'http://127.0.0.1:' + origin.address().port }
  })
  for (const store of ['kv', 'r2']) await t.test(store, async () => {
    const url = base + '/' + store + '?key=item'
    const body = Buffer.from([0, 255, 9, 0, 6])
    assert.equal((await fetch(url)).status, 404)
    assert.equal((await fetch(url, {method: 'PUT', body})).status, 204)
    assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), body)
    const empty = url + '-empty'
    assert.equal((await fetch(empty, {method: 'PUT', body: ''})).status, 204)
    const stored = await fetch(empty)
    assert.equal(stored.status, 200)
    assert.equal(await stored.text(), '')
    assert.equal((await fetch(url, {method: 'DELETE'})).status, 204)
    assert.equal((await fetch(url)).status, 404)
  })
  await t.test('D1 parameter binding, writes and typed rows', async () => {
    const name = "V's 文庫"
    const write = await fetch(base + '/items', {method: 'POST', body: name})
    assert.equal(await write.text(), '1')
    assert.deepEqual(await (await fetch(base + '/items')).json(), [{id: 1, name}])
  })
  await t.test('oversized upstream body returns a V error', async () => {
    const res = await fetch(base + '/fetch', {method: 'POST', body: 'oversized'})
    assert.equal(res.status, 502)
    assert.equal(await res.text(), 'Binding failed')
  })
  await t.test('concurrent outbound fetches to a real local origin', async () => {
    await Promise.all(['first', 'second', '🌏'].map(async body => {
      const res = await fetch(base + '/fetch', {method: 'POST', body})
      assert.equal(res.status, 202)
      assert.equal(res.headers.get('x-origin'), 'workers-v')
      assert.equal(await res.text(), 'POST /v:' + body)
    }))
  })
})
