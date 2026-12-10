import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const destination = resolve(root, 'dist/agent')
const files = new Map()

function include(source, target = source) {
  files.set(target, resolve(root, source))
}

for (const name of ['package.json', 'package-lock.json', 'README.md']) {
  include('distribution/agent/' + name, name)
}
for (const name of ['engine', 'contracts']) {
  const directory = 'packages/' + name
  include(directory + '/package.json')
  const manifest = JSON.parse(await readFile(resolve(root, directory, 'package.json'), 'utf8'))
  for (const entry of Object.values(manifest.exports)) include(directory + '/' + entry.slice(2))
}
include('apps/agent/package.json')
for (const name of ['main', 'verify', 'rating-cli', 'tracking-cli', 'audit-cli', 'preflight-cli']) {
  include('apps/agent/' + name + '.ts')
}
for (const fixture of ['v2-rating.json', 'v2-tracking-day.json']) {
  include('apps/agent/fixtures/' + fixture)
}

// Refuse to mix a release with an installed or operator-configured directory.
await mkdir(destination, { recursive: true })
for (const entry of await readdir(destination, { recursive: true, withFileTypes: true })) {
  const path = resolve(entry.parentPath, entry.name)
  if (
    entry.isDirectory() ||
    (entry.isFile() && files.has(path.slice(destination.length + 1).replaceAll('\\', '/')))
  )
    continue
  throw Error('Package into a clean dist/agent directory')
}
for (const [target, source] of files) {
  const output = resolve(destination, target)
  await mkdir(dirname(output), { recursive: true })
  await copyFile(source, output)
}
console.info('Standalone agent packaged in dist/agent')
