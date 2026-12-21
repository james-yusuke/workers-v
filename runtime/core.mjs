import module from './app.wasm'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const limit = 4 * 1024 * 1024

// Enforce the limit even when Content-Length is absent or incorrect.
async function bodyBytes(message) {
  if (!message.body) return new Uint8Array()
  const chunks = []
  let size = 0
  for await (const chunk of message.body) {
    size += chunk.length
    if (size > limit) throw new RangeError('Body exceeds 4 MiB')
    chunks.push(chunk)
  }
  if (chunks.length === 1) return chunks[0]
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

// An instance is always event-local, including the table, globals and Asyncify state.
// Retain up to four cleared initial memories. Never reuse a grown or failed one.
function memoryPool(pages) {
  const idle = []
  return {
    acquire: () => idle.pop() ?? new WebAssembly.Memory({ initial: pages, maximum: 512 }),
    release(memory) {
      if (memory.buffer.byteLength !== pages * 65536 || idle.length >= 4) return
      new Uint8Array(memory.buffer).fill(0)
      idle.push(memory)
    }
  }
}

async function run(fields, env, bindings, pool) {
  const memory = pool?.acquire()
  const headers = new Headers()
  const bytes = (ptr, len) => new Uint8Array(wasm.memory.buffer, ptr, len)
  const text = (ptr, len) => decoder.decode(bytes(ptr, len))
  const io = bindings?.({ fields, env, bytes, text, bodyBytes })
  let result, pending, handled
  const wasm = new WebAssembly.Instance(module, {
    workers: {
      // Size query, followed immediately by a copy into V-owned memory.
      read(ptr, len, index, dest) {
        if (dest) {
          bytes(dest, pending.length).set(pending)
          pending = null
          return 0
        }
        const key = text(ptr, len)
        const variable = key.startsWith('env.')
        const value = variable ? env[key.slice(4)] : fields[key]
        if (variable && typeof value !== 'string') return -1
        const item = Array.isArray(value) ? value[index] : value
        pending = typeof item === 'string' ? encoder.encode(item) : item
        return pending instanceof Uint8Array ? pending.length : -1
      },
      header(target, k, kl, v, vl) {
        if (target) io.header(text(k, kl), text(v, vl))
        else headers.set(text(k, kl), text(v, vl))
      },
      call(...args) {
        return io.call(wasm, ...args)
      },
      event(ptr, len) {
        if (fields.event !== text(ptr, len)) return 0
        handled = true
        return 1
      },
      fail(ptr, len) { throw new Error(text(ptr, len)) },
      reply(binary, close, ptr, len) {
        result = { close, data: binary && !close ? bytes(ptr, len).slice() : text(ptr, len) }
      },
      respond(status, ptr, len) {
        if (status === 101) {
          result = headers
          return
        }
        const empty = fields.method === 'HEAD' || [204, 205, 304].includes(status)
        // Do not expose a pooled buffer to a response that can outlive the event.
        const body = empty ? null : bytes(ptr, len)
        result = new Response(memory && body ? body.slice() : body, { status, headers })
      }
    },
    env: {
      memory,
      emscripten_notify_memory_growth() {},
      __syscall_getcwd: () => -52 // ENOSYS
    },
    wasi_snapshot_preview1: {
      proc_exit(code) { throw new Error('V exited with code ' + code) },
      environ_sizes_get(count, size) {
        const words = new Uint32Array(wasm.memory.buffer)
        words[count / 4] = words[size / 4] = 0
        return 0
      },
      environ_get: () => 0,
      clock_time_get(id, precision, ptr) {
        new DataView(wasm.memory.buffer).setBigUint64(ptr, BigInt(Date.now()) * 1000000n, true)
        return 0
      },
      fd_seek: () => 8,
      fd_close: () => 8,
      fd_write(fd, ptr, count, written) {
        const words = new Uint32Array(wasm.memory.buffer)
        let n = 0
        let line = ''
        for (let i = ptr / 4; i < ptr / 4 + count * 2; i += 2) {
          line += text(words[i], words[i + 1])
          n += words[i + 1]
        }
        words[written / 4] = n
        console.log(line)
        return 0
      }
    }
  }).exports
  wasm._initialize()
  if (io) await io.execute(wasm)
  else wasm.wv_main(0, 0)
  if (!handled && !result) throw new Error('No V handler for ' + fields.event)
  pool?.release(memory)
  return result
}

function pairs(entries) {
  const flat = []
  for (const [key, value] of entries) flat.push(key, value)
  return flat
}

async function http(request, env, bindings, pool, storage) {
  const url = new URL(request.url)
  let body
  try {
    body = await bodyBytes(request)
  } catch (error) {
    if (error instanceof RangeError) return new Response(error.message, { status: 413 })
    throw error
  }
  return run({
    event: storage ? 'object' : 'fetch', storage,
    method: request.method, url: request.url, path: url.pathname, body,
    headers: pairs(request.headers), query: url.search ? pairs(url.searchParams) : []
  }, env, bindings, pool)
}

export function createWorker(bindings, events, pages = 0) {
  const pool = pages ? memoryPool(pages) : null
  const fetch = (req, env) => http(req, env, bindings, pool)
  if (!events) return { worker: { fetch } }
  return events((fields, env) => run(fields, env, bindings, pool),
    (req, env, storage) => http(req, env, bindings, pool, storage))
}
