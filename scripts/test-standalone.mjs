import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { demoEnvironment, runNpm, withDemoServer } from './standalone-process.mjs'

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)))

async function stage(name, action) {
  console.info(name)
  try {
    return await action()
  } catch (error) {
    throw Error(name + ' failed', { cause: error })
  }
}

async function get(origin, path) {
  const response = await fetch(new URL(path, origin), {
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  assert.equal(response.status, 200, path)
  return response
}

async function downloadOrchid(origin, filename) {
  const html = await (await get(origin, '/')).text()
  const asset = html.match(/<script\b[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["']/i)?.[1]
  assert.ok(asset, 'Dashboard must reference a JavaScript asset')
  assert.equal(new URL(asset, origin).origin, origin)
  const script = await get(origin, asset)
  assert.match(script.headers.get('content-type') ?? '', /javascript/i)
  assert.ok((await script.text()).trim().length)
  assert.equal((await (await get(origin, '/api/mode')).json()).mode, 'demo')
  const { entries } = await (await get(origin, '/api/ledger')).json()
  const orchid = entries.find((entry) => entry.name === 'Orchid / SOL')
  assert.ok(orchid, 'Orchid receipt missing from demo ledger')
  const body = await (await get(origin, '/api/receipts/' + encodeURIComponent(orchid.id))).text()
  assert.equal(JSON.parse(body).id, orchid.id)
  await writeFile(filename, body)
}

async function verifyReceipt(agent, env, filename) {
  const { stdout } = await runNpm(agent, ['run', 'verify', '--', filename], {
    env,
    timeout: 30_000,
  })
  assert.match(stdout, /^6h survived\b/m)
  assert.match(stdout, /^24h collapse\b/m)
  assert.match(stdout, /Synthetic receipt and supplied outcomes verified\./)

  const modified = JSON.parse(await readFile(join(agent, filename), 'utf8'))
  const probability = modified.receipt.estimates[24]
  assert.ok(Number.isFinite(probability))
  modified.receipt.estimates[24] = probability === 0 ? 1 : 0
  const tampered = 'Modified Orchid receipt.json'
  await writeFile(join(agent, tampered), JSON.stringify(modified))
  const { stderr } = await runNpm(agent, ['run', 'verify', '--', tampered], {
    env,
    timeout: 30_000,
    expectedCode: 1,
  })
  assert.match(stderr, /Receipt ID mismatch/)
}

async function verifyFixtures(agent, env) {
  const options = { env, timeout: 30_000 }
  const rating = JSON.parse((await runNpm(agent, ['run', 'replay:rating'], options)).stdout)
  assert.equal(rating.source, 'Synthetic fixture')
  assert.equal(rating.path, 'fallback')
  assert.equal(rating.rating.grade, 'CCC')
  const tracking = JSON.parse((await runNpm(agent, ['run', 'replay:tracking'], options)).stdout)
  assert.equal(tracking.source, 'Synthetic fixture')
  assert.deepEqual(
    tracking.results.map(({ horizon, outcome }) => [horizon, outcome]),
    [
      [6, 'survived'],
      [24, 'collapse'],
    ],
  )
}

async function verifyDistribution() {
  const tempParent = await realpath(tmpdir())
  const fromRepo = relative(root, tempParent)
  assert.ok(
    isAbsolute(fromRepo) || fromRepo === '..' || fromRepo.startsWith('..' + sep),
    'Configure the temporary directory outside the repository',
  )
  await stage('Build web', () => runNpm(root, ['run', 'build']))
  await stage('Package agent', () => runNpm(root, ['run', 'package:agent']))

  const directory = await mkdtemp(join(tempParent, 'receipts-standalone-'))
  const web = join(directory, 'web')
  const agent = join(directory, 'agent')
  const filename = 'Orchid receipt.json'
  const env = demoEnvironment()
  try {
    await stage('Copy release artifacts', async () => {
      await cp(join(root, 'apps/web/.output'), web, { recursive: true, dereference: true })
      await cp(join(root, 'dist/agent'), agent, { recursive: true, dereference: true })
    })
    await stage('Install agent production dependencies', () =>
      runNpm(agent, ['ci', '--omit=dev', '--no-audit', '--no-fund']),
    )
    await stage('Load dashboard and download Orchid', () =>
      withDemoServer(web, env, (origin) => downloadOrchid(origin, join(agent, filename))),
    )
    await stage('Verify original and modified receipts', () => verifyReceipt(agent, env, filename))
    await stage('Replay packaged v2 fixtures', () => verifyFixtures(agent, env))
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
  }
}

await verifyDistribution()
console.info('Standalone verification passed.')
