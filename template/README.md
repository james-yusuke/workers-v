# My V Worker

Use Node.js 24, Git and V 0.5.3. Run `npm ci` to install Wrangler, then `npm run setup` to install the VPM dependency from GitHub and a project-local Emscripten SDK. If Emscripten 7.0.5 is already on PATH, run `v install --local` in place of `npm run setup`.

VPM installs the SDK into `workers/`. Commit `v.mod` and the generated `v.mod.lock`. The dependency directory is ignored. Run `v install --local --frozen` to reproduce the locked revision on another machine.

Edit `src/main.v` and run `npm run dev`. The local Worker responds at http://localhost:8787.
Run `npm run check` to build a dry-run bundle.

Configure bindings in `wrangler.json` and keep development secrets in `.dev.vars`.
After checking your Cloudflare account, Worker name and bindings, `npm run deploy` publishes the Worker.
See the [V API guide](https://github.com/james-yusuke/workers-v/blob/main/docs/api.md).
