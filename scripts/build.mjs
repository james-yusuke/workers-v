import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const speed = process.argv.includes('--speed')
const [source, dest] = process.argv.slice(2).filter(arg => arg !== '--speed')
const app = resolve(source ?? 'examples/hello')
const out = resolve(dest ?? 'dist')
const optimize = speed ? '-O3' : '-Oz'
const pages = speed ? 8 : 0
const sdk = '.tools/emsdk/upstream/emscripten'
const local = [resolve(sdk), join(root, sdk)].find(dir => existsSync(join(dir, 'emcc')))
if (local) process.env.PATH = local + delimiter + process.env.PATH

function run(cmd, args, capture = false) {
  try {
    return execFileSync(cmd, args, { stdio: capture ? 'pipe' : 'inherit', encoding: 'utf8' })
  } catch (e) {
    if (e.code === 'ENOENT') {
      throw new Error(cmd === 'v' ? 'Install V and put v on PATH.' : 'Install Emscripten with npm run setup.')
    }
    throw e
  }
}

function compile(tmp, wasm) {
  const c = join(tmp, 'app.c')
  run('v', ['-prod', '-gc', 'none', '-d', 'no_segfault_handler', '-d', 'no_backtrace',
    '-os', 'wasm32_emscripten', '-path', root + '|@vlib|@vmodules', '-o', c, app])
  // Some V runtimes treat the first 64 KiB as invalid pointers. Put literals
  // above the stack, with no extra padding, and trap on stack underflow.
  run('emcc', ['-Wl,--stack-first', optimize, '-flto', '-w', '-include', join(root, 'runtime/abi.h'),
    '-Dmain=wv_main', '--no-entry', '-sEXPORTED_FUNCTIONS=_wv_main',
    '-sFILESYSTEM=0', '-sMALLOC=emmalloc', '-sALLOW_MEMORY_GROWTH=1',
    ...(speed
      ? ['-sIMPORTED_MEMORY=1', '-Wl,--export-memory', '-sINITIAL_MEMORY=' + pages * 65536]
      : ['-sINITIAL_HEAP=65536']), '-sSTACK_SIZE=131072', '-sMAXIMUM_MEMORY=33554432',
    '-o', wasm, c])
}

function bundle(wasm) {
  const imports = WebAssembly.Module.imports(new WebAssembly.Module(readFileSync(wasm)))
  const uses = name => imports.some(i => i.module === 'workers' && i.name === name)
  const asyncIO = uses('call')
  const events = uses('event')
  const binaryen = run('em-config', ['BINARYEN_ROOT'], true).trim()
  const passes = asyncIO ? ['--asyncify', '--pass-arg=asyncify-imports@workers.call'] : []
  run(resolve(binaryen, 'bin/wasm-opt'), [wasm, '--enable-bulk-memory',
    '--enable-nontrapping-float-to-int', '--enable-sign-ext', ...passes, optimize,
    '--strip-debug', '--strip-producers', '-o', wasm])

  mkdirSync(out, { recursive: true })
  let entry = "import { createWorker } from './core.mjs'\n"
  copyFileSync(join(root, 'runtime/core.mjs'), join(out, 'core.mjs'))
  for (const [name, enabled] of [['bindings', asyncIO], ['events', events]]) {
    const file = name + '.mjs'
    if (enabled) {
      copyFileSync(join(root, 'runtime', file), join(out, file))
      entry += `import { ${name} } from './${file}'\n`
    } else {
      rmSync(join(out, file), { force: true })
    }
  }
  entry += `const app = createWorker(${asyncIO ? 'bindings' : 'null'}, ${events ? 'events' : 'null'}, ${pages})\n`
  entry += 'export default app.worker\n'
  if (events) entry += 'export const VObject = app.VObject\n'
  copyFileSync(wasm, join(out, 'app.wasm'))
  writeFileSync(join(out, 'worker.mjs'), entry)
  console.log('Worker built:', readFileSync(wasm).length, 'Wasm bytes')
}

const tmp = mkdtempSync(join(tmpdir(), 'workers-v-build-'))
try {
  const wasm = join(tmp, 'app.wasm')
  compile(tmp, wasm)
  bundle(wasm)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
