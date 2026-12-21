import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { worker } from './wrangler.mjs'
import config from '../examples/events/wrangler.json' with { type: 'json' }

test('event handlers in workerd', async t => {
  const { build, ...options } = config
  const base = await worker(t, 'examples/events', options)
  const get = async path => (await fetch(base + path)).text()
  await t.test('Durable Object persistence and named instance isolation', async () => {
    assert.equal(await get('/counter?id=alice'), '1')
    assert.equal(await get('/counter?id=alice'), '2')
    assert.equal(await get('/counter?id=bob'), '1')
  })
  await t.test('Queue delivery and consumer side effect', async () => {
    const res = await fetch(base + '/queue', { method: 'POST', body: 'hello 👋' })
    assert.equal(res.status, 202)
    let result
    for (let i = 0; i < 50; i++) {
      result = await get('/queue')
      if (result !== 'No events') break
      await delay(200)
    }
    assert.equal(result, 'jobs:1:hello 👋')
  })
  await t.test('Wrangler scheduled trigger', async () => {
    const cron = config.triggers.crons[0]
    const res = await fetch(base + '/__scheduled?cron=' + encodeURIComponent(cron))
    assert.equal(res.status, 200)
    const [rule, time] = (await get('/cron')).split(':')
    assert.equal(rule, cron)
    assert.ok(Math.abs(Date.now() - Number(time)) < 60000)
  })
  await t.test('WebSocket upgrade, text, binary and close', async t => {
    assert.equal((await fetch(base + '/ws')).status, 426)
    const socket = new WebSocket(base.replace('http:', 'ws:') + '/ws')
    socket.binaryType = 'arraybuffer'
    t.after(() => socket.close())
    const next = async event => (await once(socket, event, { signal: AbortSignal.timeout(5000) }))[0]
    await next('open')
    socket.send('hello')
    assert.equal((await next('message')).data, 'V: hello')
    const frame = Uint8Array.of(0, 255, 1, 2)
    socket.send(frame)
    assert.deepEqual(new Uint8Array((await next('message')).data), frame)
    socket.send('bye')
    const closed = await next('close')
    assert.equal(closed.code, 1000)
    assert.equal(closed.reason, 'bye')
  })
})
