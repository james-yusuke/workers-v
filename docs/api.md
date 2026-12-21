# workers-v API

Import `workers` from V. A Worker calls the program's `main()` once per event. Register handlers there. Each registration dispatches immediately if it matches the current event. Use one handler per event type. Keep persistent data in a binding.

## HTTP

```v
import workers

fn handler(req workers.Request) workers.Response {
	name := req.param('name')
	if name == '' {
		return workers.status(400, 'Missing name')
	}
	mut res := workers.text('Hello, ' + name)
	res.headers['x-worker'] = 'V'
	return res
}

fn main() {
	workers.serve(handler)
}
```

| Member | Type | Meaning |
| --- | --- | --- |
| `req.method` | `string` | HTTP method |
| `req.url` | `string` | Absolute request URL |
| `req.path` | `string` | Encoded URL pathname |
| `req.query` | `map[string][]string` | Decoded query values in order, including duplicates |
| `req.param(name)` | `string` | First value or an empty string |
| `req.headers` | `map[string]string` | Lowercase names and values from Workers Headers |
| `req.header(name)` | `string` | Case-insensitive lookup, empty when absent |
| `req.body` | `string` | Buffered bytes, including embedded NULs |

`workers.Response` has mutable `status int` (default 200), `headers map[string]string` and `body string`. Use lowercase keys. The map holds one value per name. Separate Set-Cookie lines are unsupported. HEAD and statuses 204, 205 and 304 produce a null body.

- `workers.text(body)` returns UTF-8 plain text.
- `workers.status(code, body)` returns plain text with the given status.
- `workers.Response{body: data.bytestr()}` returns bytes. Use `req.body.bytes()` to obtain a byte array.
- `req.json[T]() !T` decodes the body with V's standard `json2`. Handle malformed input with `or`.
- `workers.json(value)` encodes a typed value and sets the JSON content type.

```v
struct Greeting {
	name string
}

fn greet(req workers.Request) workers.Response {
	input := req.json[Greeting]() or { return workers.status(400, 'Invalid JSON') }
	return workers.json(Greeting{ name: 'Hello, ${input.name}!' })
}
```

## Variables and secrets

`workers.env(name) ?string` looks up a string binding by name, preserving empty strings. Missing names and service bindings return `none`. Use Wrangler `vars` for public configuration and an ignored `.dev.vars` file for local secrets. Configure deployed secrets through Cloudflare's secret management. Never include them in source, responses or logs.

```v
stage := workers.env('STAGE') or { 'development' }
```

## Fetch

`workers.fetch(url, options) !workers.Response` performs a Workers subrequest. The optional `workers.FetchOptions` accepts `method` (default GET), `headers` and `body`. An empty body is omitted. HTTP errors remain responses. Network and binding failures return a V error. Choose trusted destinations and explicitly forward only the required headers.

```v
res := workers.fetch('https://example.com/items',
	method: 'POST'
	headers: {'content-type': 'application/json'}
	body: '{"name":"V"}'
) or { return workers.status(502, 'Upstream unavailable') }
return res
```

## KV, R2 and Durable Object storage

`workers.kv('CACHE')`, `workers.r2('BUCKET')` and `workers.storage()` return a `workers.Store`. The last one only works during a Durable Object request. Values are byte-preserving V strings. Use `.bytestr()` for a byte array.

| Method | Result |
| --- | --- |
| `put(key, value)` | `!` |
| `get(key)` | `!string`, missing keys give `err.code() == 404` |
| `delete(key)` | `!` |

```v
cache := workers.kv('CACHE')
cache.put('key', 'value')!
value := cache.get('key')!
cache.delete('key')!
```

Use `!` inside a fallible helper, or handle failures with `or` in a request handler. Empty values are distinct from missing keys. These methods cover single keys. They omit listing, expiration, metadata and multipart uploads.

## D1

`workers.d1('DB')` returns a `workers.Database`. Pass a single prepared statement and a positional array of `json2.Any`. Use strings, finite numbers within JavaScript precision, or `json2.null`. Use an empty array for statements without parameters. Bind user input via placeholders.

```v
struct Item {
	id   int
	name string
}

db := workers.d1('DB')
changed := db.run('INSERT INTO items (name) VALUES (?)', ['V'])!
rows := db.all[Item]('SELECT id, name FROM items WHERE id > ?', [0])!
```

`run` returns `!int` with the changed row count. `all[T]` returns `![]T`, decoding result columns with `json2`. This API buffers rows. It does not expose transactions, batches or binary parameter binding.

## Durable Objects

Configure the exported class `VObject` with a namespace binding and a SQLite migration. Use `workers.durable('COUNTERS', name).fetch(url, options) !workers.Response` to route a request by name. The URL must be absolute. Options match Fetch. Register the receiving function with `workers.on_object(handler)`. It has the same signature as the HTTP handler.

Each call creates a new Wasm instance. Use `workers.storage()` to persist values across calls. The adapter supports one class, HTTP dispatch and key-value storage. It does not expose alarms, RPC methods, SQL, or WebSocket hibernation.

## WebSocket

Return `workers.websocket()` from an HTTP handler and register `workers.on_message(handler)`. A request without a WebSocket upgrade receives 426. The callback receives `workers.SocketMessage{data, binary, url}` and returns a `workers.SocketReply`. Each frame has its own Wasm instance. Replies are sent in order.

```v
fn echo(msg workers.SocketMessage) workers.SocketReply {
	return workers.SocketReply{ data: msg.data, binary: msg.binary }
}
```

Set `binary: true` to send bytes, or set `close_code: 1000` and put a short UTF-8 reason in `data` to close. This is an inbound, one-reply-per-frame API. There is no client connector, broadcast API or persistent V session state.

## Queues

`workers.queue('JOBS').send(text) !` sends one text message. Register `workers.on_queue(consume)` where `consume` has type `fn (workers.Message) !`. The fields are `id string`, `queue string`, `attempts int` and `body string`. The consumer handles messages sequentially and acknowledges each successful one. A returned error rejects the batch and leaves unacknowledged messages eligible for retry. Design idempotent consumers. Use text or JSON payloads. Binary Queue messages are unsupported.

```v
fn consume(msg workers.Message) ! {
	workers.kv('LOG').put(msg.id, msg.body)!
}
```

## Cron

Add a schedule under `triggers.crons` and call `workers.on_scheduled(tick)` in `main`. The callback receives the cron string and the scheduled Unix time in milliseconds. Returning an error rejects the scheduled event.

```v
fn tick(event workers.ScheduledEvent) ! {
	workers.kv('LOG').put(event.cron, event.scheduled_time.str())!
}
```

## Text bindings and D1 projections

- `db.all_json(query, params) !string` returns the rows as a JSON array. Select an explicit list of public columns when passing this directly into an HTTP response.
- `db.first_text(query, params, column) !string` returns a string column from the first row, preserving empty strings. A missing row or null value returns an error with code 404.
- `workers.invoke(binding, operation, data, meta) !string` calls a text adapter supplied by the JavaScript entry point. The adapter receives `(operation, data, meta)` as UTF-8 strings. It may return a string or a promise for a string. A thrown exception or any other return type produces a V error. Keep binding names under application control.

An application can add its own adapter without editing generated files. For instance, put this entry point alongside the generated `dist/` folder and use `workers.invoke('TOOLS', 'upper', value, '')!` in V.

```js
import app from './dist/worker.mjs'
export default {
  fetch(request, env, ctx) {
    return app.fetch(request, {
      ...env,
      TOOLS(operation, data) {
        if (operation === 'upper') return data.toUpperCase()
        throw Error('Unknown operation')
      }
    }, ctx)
  }
}
```

## Execution limits

HTTP request bodies, subrequest responses, KV reads and R2 reads are buffered up to 4 MiB each. An oversized incoming HTTP body returns 413. Oversized reads return errors. The runtime limits each Wasm memory to 32 MiB, including a 128 KiB C stack. Event allocations live until the instance is released. Keep JSON, D1 results and loops bounded. Exhausting memory or a stack can trap. The runtime has no general filesystem, threads, sockets or process environment. Use the Workers bindings for I/O.
