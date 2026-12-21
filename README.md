# workers-v

Write Cloudflare Workers in V. The build generates a standalone WebAssembly module and the JavaScript entry point that connects it to Workers. Your application code stays in V.

```v
import workers

fn handler(_ workers.Request) workers.Response {
	return workers.text('Hello from V!')
}

fn main() {
	workers.serve(handler)
}
```

**Experimental.** The examples and tests use Wrangler's local runtime. See the [API guide](docs/api.md) for supported operations and limits, and the [design notes](docs/design.md) for the compiler comparison and measurements.

## Run locally

Use macOS or Linux, Git, Node.js 24 with npm, and [V](https://github.com/vlang/v) on PATH. The tested V 0.5.3 revisions are `28583df` and `e8909ac`. CI pins the [compiler source](https://github.com/vlang/v/commit/28583df58613b7de7a5f7c0b46eea0259d504478) and its bootstrap snapshot.

From this checkout, run the following commands.

```sh
npm ci
npm run setup
npm run dev
```

Setup downloads [Emscripten](https://emscripten.org/docs/getting_started/downloads.html) 7.0.5 under `.tools/`. Skip it if `emcc` and `em-config` are already on PATH. No separate Binaryen installation is needed. The first build fills the SDK's cache.

In another terminal, run `curl http://127.0.0.1:8787/`. It should print `Hello from V!`. Edit [examples/hello/main.v](examples/hello/main.v) while Wrangler is running to trigger a rebuild.

## Create a Worker

```sh
npm run create -- ../my-worker
cd ../my-worker
npm ci
npm run setup
npm run dev
```

Use a new directory. The generator copies a versioned snapshot of the SDK into `vendor/workers-v/`. You can move the new project independently. It uses its own SDK installation unless you have Emscripten on PATH. Edit `src/main.v` and configure Cloudflare bindings in `wrangler.json`. Put development secrets in the ignored `.dev.vars` file.

## Examples

Run one example at a time from the repository root. These commands use only local resources. The sample resource names and IDs are for development.

| Example | Command | What to try |
| --- | --- | --- |
| [Hello](examples/hello/main.v) | `npm run dev` | GET `/` |
| [HTTP](examples/http/main.v) | `npm run dev -- --config examples/http/wrangler.json` | Request headers, repeated query parameters, JSON, environment and secrets |
| [Bindings](examples/bindings/main.v) | `npm run dev -- --config examples/bindings/wrangler.json` | KV, R2, D1 and outbound Fetch |
| [Events](examples/events/main.v) | `npm run dev -- --config examples/events/wrangler.json --test-scheduled` | Durable Objects, WebSocket, Queues and Cron |

With the HTTP example running, try the following requests.

```sh
curl -i -H 'X-Request-ID: 42' 'http://127.0.0.1:8787/info?tag=one&tag=two'
curl -H 'Content-Type: application/json' -d '{"name":"V"}' http://127.0.0.1:8787/json
```

With the bindings example, replace `kv` with `r2` to use the bucket. The `/fetch` route sends a POST to `ORIGIN/v`. Point `ORIGIN` at a server you control. Its default is a separate service on localhost port 9000. The integration test starts its own local origin.

```sh
curl -i -X PUT --data-binary 'hello' 'http://127.0.0.1:8787/kv?key=demo'
curl 'http://127.0.0.1:8787/kv?key=demo'
curl -d 'V' http://127.0.0.1:8787/items
curl http://127.0.0.1:8787/items
```

With the events example, open `ws://127.0.0.1:8787/ws` in a WebSocket client. Text replies start with `V: `. Send `bye` to close. The queue consumer writes to KV asynchronously, so a read immediately after sending may return 404.

```sh
curl 'http://127.0.0.1:8787/counter?id=one'
curl -d 'hello' http://127.0.0.1:8787/queue
curl http://127.0.0.1:8787/queue
curl -G --data-urlencode 'cron=*/5 * * * *' http://127.0.0.1:8787/__scheduled
curl http://127.0.0.1:8787/cron
```

## Build, test and deploy

| Command | Effect |
| --- | --- |
| `npm run build` | Compile the default app into `dist/` |
| `npm test` | Run native V tests and start isolated Wrangler servers for integration tests |
| `npm run compare` | Compile and execute the backend probes and report Wasm sizes and instance construction times |
| `npm run check` | Run `wrangler deploy --dry-run` to check the bundle locally |
| `npm run deploy` | **Publish** the configured Worker using Wrangler |

Wrangler runs the [custom build](https://developers.cloudflare.com/workers/wrangler/custom-builds/) automatically for development and deployment. Before publishing your own project, select the intended Cloudflare account, choose a unique Worker name, configure real resources and secrets, and check the dry run. [CI](.github/workflows/ci.yml) only tests and builds dry-run bundles.

## Scope

The adapter buffers bodies and uses a fresh Wasm instance per event. HTTP, outbound Fetch, KV reads and R2 reads have a 4 MiB buffer limit. Durable Objects use a single exported class with persistent key-value storage. WebSockets support inbound upgrades and ordered replies. Queues use text messages. Consult [API limits](docs/api.md#execution-limits) before using large payloads or long-running handlers.

Inspired by [syumai/workers-go](https://github.com/syumai/workers-go). Licensed under [MIT](LICENSE).
