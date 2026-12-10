import { spawn, spawnSync } from 'node:child_process'
import { delimiter } from 'node:path'
import { createInterface } from 'node:readline'

// npm prepends workspace binaries to PATH. They must not satisfy a missing release dependency.
export function demoEnvironment() {
  const env = { RECEIPTS_MODE: 'demo' }
  for (const [name, value] of Object.entries(process.env)) {
    if (/^path$/i.test(name)) {
      env[name] = value
        .split(delimiter)
        .filter((dir) => !/[/\\]node_modules[/\\]\.bin[/\\]?$/i.test(dir))
        .join(delimiter)
    } else if (
      /^(systemroot|comspec|pathext|windir|temp|tmp|tmpdir|home|userprofile|localappdata|appdata)$/i.test(
        name,
      )
    ) {
      env[name] = value
    }
  }
  return env
}

function stopCommandTree(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    })
  } else {
    process.kill(-child.pid, 'SIGKILL')
  }
}

export async function runNpm(
  cwd,
  args,
  { env = process.env, timeout = 300_000, expectedCode = 0 } = {},
) {
  const child = spawn(process.execPath, [process.env.npm_execpath, '--silent', ...args], {
    cwd,
    env,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    stdout += chunk
  })
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr += chunk
  })
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    stopCommandTree(child)
  }, timeout)
  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    if (timedOut) throw Error('Command exceeded ' + timeout / 1000 + ' seconds')
    if (code !== expectedCode) throw Error('Expected exit ' + expectedCode + ', received ' + code)
    return { stdout, stderr }
  } finally {
    clearTimeout(timer)
  }
}

export async function withDemoServer(directory, env, inspect) {
  const server = spawn(process.execPath, ['server/index.mjs'], {
    cwd: directory,
    env: { ...env, HOST: '127.0.0.1', PORT: '0' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const closed = new Promise((resolve) => server.once('close', resolve))
  const lines = createInterface({ input: server.stdout })
  const timer = setTimeout(() => server.kill('SIGKILL'), 30_000)
  try {
    const origin = await new Promise((resolve, reject) => {
      lines.on('line', (line) => {
        const match = /^Listening on (http:\/\/127\.0\.0\.1:\d+)\/?$/.exec(line)
        if (match) resolve(match[1])
      })
      server.once('error', reject)
      closed.then(() => reject(Error('Nitro exited before reporting its loopback port')))
    })
    clearTimeout(timer)
    return await inspect(origin)
  } finally {
    clearTimeout(timer)
    lines.close()
    server.kill('SIGKILL')
    await closed
  }
}
