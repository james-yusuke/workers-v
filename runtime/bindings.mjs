const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

// Each event has its own stack, outstanding operation and result.
export function bindings({ fields, env, bytes, text, bodyBytes }) {
  let headers, task, stack, code
  async function perform(op, name, key, data, meta) {
    const binding = env[name]
    fields.result = undefined
    switch (op) {
      case 'invoke': {
        if (!Object.hasOwn(env, name) || typeof binding !== 'function') throw new Error('Missing host function')
        const value = await binding(key, decoder.decode(data), meta)
        if (typeof value !== 'string') throw new Error('Expected a string from host function')
        fields.result = value
        return 0
      }
      case 'object':
      case 'fetch': {
        const [method, object] = op === 'object' ? JSON.parse(meta) : [meta]
        const init = { method, headers, body: data.length ? data : undefined }
        headers = undefined
        const res = op === 'object'
          ? await binding.get(binding.idFromName(object)).fetch(key, init)
          : await fetch(key, init)
        fields.result_headers = [...res.headers].flat()
        fields.result = await bodyBytes(res)
        return res.status
      }
      case 'queue.send':
        await binding.send(decoder.decode(data), { contentType: 'text' })
        return 0
      case 'storage.put':
        await fields.storage.put(key, data.slice().buffer)
        return 0
      case 'storage.delete':
        await fields.storage.delete(key)
        return 0
      case 'storage.get': {
        const value = await fields.storage.get(key)
        if (value === undefined) {
          fields.result = 'Key not found'
          return -404
        }
        fields.result = new Uint8Array(value)
        return 0
      }
      case 'kv.put':
      case 'r2.put':
        await binding.put(key, data)
        return 0
      case 'kv.delete':
      case 'r2.delete':
        await binding.delete(key)
        return 0
      case 'kv.get':
      case 'r2.get': {
        const item = op === 'kv.get' ? await binding.get(key, 'stream') : await binding.get(key)
        if (!item) {
          fields.result = 'Key not found'
          return -404
        }
        fields.result = await bodyBytes(op === 'kv.get' ? { body: item } : item)
        return 0
      }
      case 'd1.first_text':
      case 'd1.run':
      case 'd1.all': {
        const params = JSON.parse(decoder.decode(data))
        let stmt = binding.prepare(key)
        if (params.length) stmt = stmt.bind(...params)
        if (op === 'd1.first_text') {
          const value = await stmt.first(meta)
          if (value === null) {
            fields.result = 'No text value'
            return -404
          }
          if (typeof value !== 'string') throw new Error('Expected a D1 text column')
          fields.result = value
          return 0
        }
        if (op === 'd1.run') return (await stmt.run()).meta.changes
        fields.result = JSON.stringify((await stmt.all()).results)
        return 0
      }
      default: throw new Error('Unknown operation ' + op)
    }
  }

  return {
    header(name, value) {
      headers ??= new Headers()
      headers.set(name, value)
    },
    call(wasm, ptr, op, ol, name, nl, key, kl, data, dl, meta, ml) {
      // On rewind, finish the original import without repeating its side effects.
      if (wasm.asyncify_get_state() === 2) {
        wasm.asyncify_stop_rewind()
        return code
      }
      stack = ptr
      task = perform(text(op, ol), text(name, nl), text(key, kl), bytes(data, dl), text(meta, ml))
      wasm.asyncify_start_unwind(stack)
      return 0
    },
    async execute(wasm) {
      for (;;) {
        wasm.wv_main(0, 0)
        if (wasm.asyncify_get_state() === 0) return
        wasm.asyncify_stop_unwind()
        try {
          code = await task
        } catch (e) {
          fields.result = e.message ?? String(e)
          code = -1
        }
        wasm.asyncify_start_rewind(stack)
      }
    }
  }
}
