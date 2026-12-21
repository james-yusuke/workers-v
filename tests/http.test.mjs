import test from 'node:test'
import assert from 'node:assert/strict'
import { worker } from './wrangler.mjs'

test('hello from the V handler', async t => {
  const base = await worker(t, 'examples/hello')
  const res = await fetch(base)
  assert.equal(res.status, 200)
  assert.equal(await res.text(), 'Hello from V!')
  assert.match(res.headers.get('content-type'), /^text\/plain/)
})

test('HTTP, URL, headers, JSON and bindings', async t => {
  const base = await worker(t, 'examples/http', { vars: { STAGE: 'local' } }, 'TOKEN=dev-only')
  const url = base + '/info?tag=a+b&tag=%E6%97%A5&tag='
  const res = await fetch(url, { method: 'POST', headers: { 'x-request-id': 'abc', 'X-Token': 'dev-only' } })
  assert.equal(res.status, 201)
  assert.equal(res.headers.get('x-worker'), 'V')
  assert.match(res.headers.get('content-type'), /^application\/json/)
  assert.deepEqual(await res.json(), {
    method: 'POST', url, first: 'a b', tags: 'a b,日,', header: 'abc', stage: 'local', secret: 'true'
  })
  const wrong = await fetch(base + '/info', { headers: { 'X-Token': 'wrong' } })
  assert.equal((await wrong.json()).secret, 'false')
  // /echo and /info have equal length. V must compare the actual bytes.
  assert.equal((await fetch(base + '/none')).status, 404)
  const post = (path, body) => fetch(base + path, { method: 'POST', body })
  const greeting = await post('/json', JSON.stringify({name: 'V "世界" 🌍'}))
  assert.deepEqual(await greeting.json(), {name: 'Hello, V "世界" 🌍!'})
  assert.equal((await post('/json', '{')).status, 400)
  const data = Buffer.alloc(300000, Buffer.from([0, 255, 254, 1]))
  assert.deepEqual(Buffer.from(await (await post('/echo', data)).arrayBuffer()), data)
  assert.equal((await post('/echo', Buffer.alloc(4194305))).status, 413)
  assert.equal((await fetch(base + '/empty')).status, 204)
  assert.equal((await fetch(base + '/unknown')).status, 404)
  assert.equal(await (await fetch(base + '/info', {method: 'HEAD'})).text(), '')
})
