# Design and backend comparison

## Reference implementation

The design review used [workers-go at e63084a](https://github.com/syumai/workers-go/tree/e63084a9f753e49b59621a8ff193c1976723abbd).

- [handler_js.go](https://github.com/syumai/workers-go/blob/e63084a9f753e49b59621a8ff193c1976723abbd/handler_js.go) registers a Go HTTP handler, signals readiness and keeps the Go runtime alive while the response and background work finish. [internal/jshttp](https://github.com/syumai/workers-go/tree/e63084a9f753e49b59621a8ff193c1976723abbd/internal/jshttp) translates HTTP values.
- [The Go template](https://github.com/syumai/workers-go/tree/e63084a9f753e49b59621a8ff193c1976723abbd/_templates/cloudflare/worker-go) invokes an asset generator and the Go Wasm compiler through Wrangler's build hook. The generator supplies the runtime and platform entry point.
- [The core loader](https://github.com/syumai/workers-go/blob/e63084a9f753e49b59621a8ff193c1976723abbd/cmd/workers-assets-gen/assets/core/core.mjs) caches the compiled module. [The Cloudflare adapter](https://github.com/syumai/workers-go/blob/e63084a9f753e49b59621a8ff193c1976723abbd/cmd/workers-assets-gen/assets/runtimes/cloudflare/worker.mjs) creates a context for each trigger and retains a Go instance for a Durable Object.

workers-v keeps the single handler entry point, generated assets and event-local context. A V handler returns a response value. V's options represent absent variables and V results propagate I/O errors. Durable Object state belongs in object storage, so even object requests can release their Wasm memory as soon as they finish.

## Backend decision

Run `npm run compare` to reproduce the probes under [bench/](../bench/). Each probe uses the same V source for both backends. The script runs the successful binaries under Node's WASI host and asserts their output. The Worker tests run separately under Wrangler. Expected failures of experimental direct compilation are reported so a future compiler can be reassessed.

Measurements below used V 0.5.3 [28583df](https://github.com/vlang/v/tree/28583df58613b7de7a5f7c0b46eea0259d504478) from 2026-12-21, Emscripten 7.0.5, Node 24.22.0 and macOS on arm64. Values in this table are uncompressed Wasm bytes.

| Probe | V `-prod -b wasm` | V via C and Emscripten |
| --- | ---: | ---: |
| Print a constant | 1,310 | 2,077 |
| Read a string map in a request struct | 4,462 | 18,308 |
| Pass a request handler to `serve` | Compiler panic in SSA, unknown function `serve` | 18,308 |
| Decode a typed value using `json2` | Compilation failed, including unknown `vmemcmp` | 62,461 |

The [direct backend](https://github.com/vlang/v/blob/28583df58613b7de7a5f7c0b46eea0259d504478/doc/wasm.md) produced the smallest successful probes. Its initial linear memory was 1,179,648 bytes in both. The C probes started at 262,144 bytes. The earlier V revision `e8909ac` rejected the handler's request type. Compiler behavior depends on the exact revision.

The C path supports the handler signature, typed JSON and the complete local test suite. V rejected `-os wasm32-wasi` on the initial toolchain. Compiling generic cross-platform C with WASI SDK 35 also encountered unsupported system headers. The selected path uses V's `wasm32_emscripten` target and emits a standalone Wasm reactor.

On macOS, building the pinned V revision from its matching vc snapshot required `make CPPFLAGS=-Dfsys_darwin_path_max=1024` because the bootstrap C file referenced an undeclared Darwin constant. This only affects building that compiler from source. The SDK uses an existing `v` executable.

## Build and runtime

1. [scripts/build.mjs](../scripts/build.mjs) invokes V with `-prod -gc none` and disables native signal handling and backtraces. Intermediate C stays in a temporary directory.
2. Emscripten uses size optimization, link-time optimization, emmalloc, no filesystem and a 128 KiB stack. The stack precedes static data. This avoids a bug in `e8909ac` where memory helpers treated addresses below 65,536 as invalid and considered different equal-length string literals equal.
3. [runtime/abi.h](../runtime/abi.h) declares narrow Wasm imports. The host exchanges bytes using pointer/length pairs. V queries the size, allocates the destination once and requests the copy. Missing values and empty values have distinct lengths. Each memory view uses the current buffer so memory growth cannot leave stale views.
4. The build inspects actual Wasm imports. Only apps using asynchronous I/O receive Binaryen's Asyncify transform, a 64 KiB rewind buffer and [bindings.mjs](../runtime/bindings.mjs). The transform targets `workers.call`. It suspends the V stack, awaits one Workers promise and resumes at the import with the result. Side effects occur once. Calls within a handler are sequential.
5. [core.mjs](../runtime/core.mjs) imports the [precompiled Wasm module](https://developers.cloudflare.com/workers/runtime-apis/webassembly/) and creates an instance per event. The host supplies limited WASI support for standard output, time, exit and an empty environment. Bindings come from the event's environment. [events.mjs](../runtime/events.mjs) is included only when the app registers additional event handlers.

## Footprint

| Example | Wasm bytes | Wasm gzip bytes | Initial linear memory | Median construction |
| --- | ---: | ---: | ---: | ---: |
| Hello | 39,257 | 21,749 | 256 KiB | 110.4 µs |
| HTTP and JSON | 82,380 | 39,246 | 256 KiB | 113.5 µs |
| Fetch, KV, D1 and R2 | 185,418 | 78,442 | 320 KiB | 113.8 µs |
| Events | 82,508 | 34,967 | 320 KiB | 113.9 µs |

The timing measures 101 calls to `new WebAssembly.Instance` per precompiled module in Node. It excludes module compilation, application initialization, request handling and network latency. It does not measure a Cloudflare production cold start. Initial linear memory excludes host allocations, later growth and the JavaScript heap. Wrangler 4.176.0 reported 23.60 KiB gzipped for the complete Hello dry-run bundle.

Each event can grow to 32 MiB of Wasm memory. With GC disabled, repeated allocation within one event can reach that cap. Fresh instances isolate concurrent requests, release event allocations together and avoid retaining secrets across invocations. Buffering trades streaming support for a simple V API. See [execution limits](api.md#execution-limits).

## Speed mode

`--speed` selects `-O3` for both Emscripten and Binaryen. The runtime imports a 512 KiB memory into a fresh Wasm instance for each event. That size must accommodate the stack, static data and initial heap. A module with larger static data can use the default build.

Overlapping events have independent instances, memories, tables, globals and Asyncify stacks. Only successful events whose linear memory did not grow can return memory to the pool. The runtime owns the response bytes before returning the memory, clears every byte, and keeps at most four idle memories per worker (2 MiB). It discards memory after traps, and also discards grown memories. The usual 32 MiB per-event ceiling applies. This mode trades build time, bundle size and idle memory for fewer memory allocations and more compiler optimizations.
