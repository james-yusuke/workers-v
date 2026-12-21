# workers-v

Write Cloudflare Workers in V. The build produces a standalone Wasm module and a small Workers entry point.

```v
import workers

fn handler(_ workers.Request) workers.Response {
	return workers.text('Hello from V!')
}

fn main() {
	workers.serve(handler)
}
```

Use V 0.5.3 (tested with commit `28583df`), Emscripten 7.0.5 and Node.js 24.
With `v` and `emcc` on PATH, run `npm ci`, then `npm run dev`.
Open http://localhost:8787 to try the hello example. Run `npm test` for local Wrangler integration tests.
