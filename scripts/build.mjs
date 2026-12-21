import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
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
copyFileSync(root + '/runtime/worker.mjs', out + '/worker.mjs')
console.log('Worker built:', readFileSync(out + '/app.wasm').length, 'Wasm bytes')
