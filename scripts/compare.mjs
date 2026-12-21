import { execFileSync, spawnSync } from 'node:child_process'
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { WASI } from 'node:wasi'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'workers-v-compare-'))
const results = []

function build(app) {
  execFileSync(process.execPath, [resolve('scripts/build.mjs'), resolve(app)], { cwd: dir })
  return readFileSync(join(dir, 'dist/app.wasm'))
}

function inspect(test, backend, bytes, run) {
  const mod = new WebAssembly.Module(bytes)
  const stdout = join(dir, 'output.txt')
  const fd = openSync(stdout, 'w')
  try {
    const wasi = new WASI({version: 'preview1', stdout: fd})
    const imports = {
      ...wasi.getImportObject(),
      env: { emscripten_notify_memory_growth() {}, __syscall_getcwd: () => -52 },
      workers: {}
    }
    // HTTP examples measure construction only. Integration tests execute them in workerd.
    for (const i of WebAssembly.Module.imports(mod)) {
      if (i.module === 'workers') imports.workers[i.name] = () => { throw new Error(i.name) }
    }
    const instance = new WebAssembly.Instance(mod, imports)
    const initial = instance.exports.memory.buffer.byteLength
    if (run) {
      if (backend === 'direct') wasi.start(instance)
      else {
        wasi.initialize(instance)
        instance.exports.wv_main(0, 0)
      }
      assert.equal(readFileSync(stdout, 'utf8').trim(), 'Hello from V!')
    }
    const samples = []
    for (let i = 0; i < 101; i++) {
      const start = performance.now()
      new WebAssembly.Instance(mod, imports)
      samples.push((performance.now() - start) * 1000)
    }
    results.push({test, backend, bytes: bytes.length, gzip: gzipSync(bytes).length,
      initial, median_us: Number(samples.sort((a, b) => a - b)[50].toFixed(1))})
  } finally {
    closeSync(fd)
  }
}

try {
  console.log(execFileSync('v', ['version'], {encoding: 'utf8'}).trim())
  for (const test of ['print', 'headers', 'handler', 'json']) {
    const src = 'bench/' + test + '.v'
    const dest = join(dir, test + '.wasm')
    const direct = spawnSync('v', ['-prod', '-b', 'wasm', '-o', dest, src], {encoding: 'utf8'})
    if (direct.status === 0) inspect(test, 'direct', readFileSync(dest), true)
    else {
      if (test === 'print') throw new Error(direct.stderr || direct.stdout)
      console.log(test, 'direct compilation failed:', (direct.stderr || direct.stdout).trim().split('\n')[0])
    }
    inspect(test, 'C', build(src), true)
  }
  for (const test of ['hello', 'http', 'bindings', 'events']) {
    inspect(test, 'C', build('examples/' + test), false)
  }
  console.table(results)
} finally {
  rmSync(dir, {recursive: true, force: true})
}
