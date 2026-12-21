import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const app = resolve(process.argv[2] ?? 'examples/hello')
const out = resolve('dist')
mkdirSync(out, {recursive: true})
const run = (cmd, args) => execFileSync(cmd, args, {stdio: 'inherit'})
run('v', ['-prod', '-gc', 'none', '-d', 'no_segfault_handler', '-d', 'no_backtrace',
  '-os', 'wasm32_emscripten', '-path', root + '|@vlib|@vmodules', '-o', out + '/app.c', app])
run('emcc', ['-Oz', '-flto', '-w',
  '-include', root + '/runtime/abi.h', '-Dmain=wv_main', '--no-entry', '-sEXPORTED_FUNCTIONS=_wv_main',
  '-sFILESYSTEM=0', '-sMALLOC=emmalloc', '-sALLOW_MEMORY_GROWTH=1', '-sINITIAL_HEAP=131072',
  '-sSTACK_SIZE=131072', '-sMAXIMUM_MEMORY=33554432', '-o', out + '/app.wasm', out + '/app.c'])
const path = out + '/app.wasm'
const imports = WebAssembly.Module.imports(new WebAssembly.Module(readFileSync(path)))
const asyncIO = imports.some(i => i.module === 'workers' && i.name === 'call')
let entry = "import { createWorker } from './core.mjs'\n"
if (asyncIO) {
  const binaryen = execFileSync('em-config', ['BINARYEN_ROOT'], { encoding: 'utf8' }).trim()
  run(resolve(binaryen, 'bin/wasm-opt'), [path, '--enable-bulk-memory',
    '--enable-nontrapping-float-to-int', '--enable-sign-ext',
    '--asyncify', '--pass-arg=asyncify-imports@workers.call', '-Oz',
    '--strip-debug', '--strip-producers', '-o', path])
  copyFileSync(root + '/runtime/bindings.mjs', out + '/bindings.mjs')
  entry += "import { bindings } from './bindings.mjs'\n"
}
copyFileSync(root + '/runtime/core.mjs', out + '/core.mjs')
const events = imports.some(i => i.module === 'workers' && i.name === 'event')
if (events) {
  copyFileSync(root + '/runtime/events.mjs', out + '/events.mjs')
  entry += "import { events } from './events.mjs'\n"
}
entry += `const app = createWorker(${asyncIO ? 'bindings' : 'null'}, ${events ? 'events' : 'null'})\n`
entry += 'export default app.worker\n'
if (events) entry += 'export const VObject = app.VObject\n'
writeFileSync(out + '/worker.mjs', entry)
console.log('Worker built:', readFileSync(path).length, 'Wasm bytes')
