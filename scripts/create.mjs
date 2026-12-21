import { appendFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const target = process.argv[2]
if (!target) throw new Error('Usage: npm run create -- ../my-worker')
const dest = resolve(target)
const name = basename(dest)
if (!/^[a-z][a-z0-9-]{0,62}$/.test(name)) {
  throw new Error('Use a lowercase project name starting with a letter, up to 63 letters, digits or hyphens.')
}

const read = file => JSON.parse(readFileSync(join(root, file), 'utf8'))
const write = (file, data) => writeFileSync(join(dest, file), JSON.stringify(data, null, 2) + '\n')
const pkg = read('package.json')
const lock = read('package-lock.json')
const config = read('template/wrangler.json')
config.name = pkg.name = lock.name = lock.packages[''].name = name
const { dev, deploy, check } = pkg.scripts
pkg.scripts = {
  setup: 'v install --local && sh workers/scripts/setup.sh',
  build: 'node workers/scripts/build.mjs src',
  dev, check, deploy
}

// Refuse existing directories, including an existing Worker project.
mkdirSync(dest)
cpSync(join(root, 'template'), dest, { recursive: true })
cpSync(join(root, '.gitignore'), join(dest, '.gitignore'))
appendFileSync(join(dest, '.gitignore'), '/workers/\n')
const manifest = readFileSync(join(root, 'template/v.mod'), 'utf8')
writeFileSync(join(dest, 'v.mod'), manifest.replace("'my_worker'", "'" + name.replaceAll('-', '_') + "'"))
write('wrangler.json', config)
write('package.json', pkg)
write('package-lock.json', lock)
console.log('Created', dest)
