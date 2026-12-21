# My V Worker

Install Node.js 24 and V 0.5.3. Run `npm ci` and `npm run setup` to install Wrangler and a project-local Emscripten SDK. Skip setup if Emscripten 7.0.5 is on PATH.

Edit `src/main.v` and run `npm run dev`. The local Worker responds at http://localhost:8787.
Run `npm run check` to build a dry-run bundle.

Configure bindings in `wrangler.json` and keep development secrets in `.dev.vars`.
After checking your Cloudflare account, Worker name and bindings, `npm run deploy` publishes the Worker.
The vendored SDK includes the [V API guide](vendor/workers-v/docs/api.md).
