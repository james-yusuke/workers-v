export function events(run, http) {
  function upgrade(url, env, headers) {
    const [client, socket] = Object.values(new WebSocketPair())
    socket.binaryType = 'arraybuffer'
    socket.accept()
    // Preserve frame order even when a message handler waits on a binding.
    let tail = Promise.resolve()
    socket.addEventListener('message', ({ data }) => {
      tail = tail.then(async () => {
        const binary = typeof data !== 'string'
        const body = binary ? new Uint8Array(data) : data
        const reply = await run({ event: 'message', url, body, binary: binary ? '1' : '0' }, env)
        if (reply.close) socket.close(reply.close, reply.data)
        else socket.send(reply.data)
      }).catch(() => socket.close(4000, 'Handler failed'))
    })
    return new Response(null, { status: 101, webSocket: client, headers })
  }

  const worker = {
    async fetch(req, env) {
      const res = await http(req, env)
      if (!(res instanceof Headers)) return res
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('WebSocket upgrade required', { status: 426 })
      }
      return upgrade(req.url, env, res)
    },
    async queue(batch, env) {
      for (const msg of batch.messages) {
        const body = typeof msg.body === 'string' ? msg.body : JSON.stringify(msg.body)
        await run({ event: 'queue', id: msg.id, queue: batch.queue, attempts: String(msg.attempts), body }, env)
        msg.ack()
      }
    },
    scheduled(event, env) {
      return run({ event: 'scheduled', cron: event.cron, time: String(event.scheduledTime) }, env)
    }
  }

  class VObject {
    constructor(state, env) {
      this.storage = state.storage
      this.env = env
    }
    fetch(req) { return http(req, this.env, this.storage) }
  }
  return { worker, VObject }
}
