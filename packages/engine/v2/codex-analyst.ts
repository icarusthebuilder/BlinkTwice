import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod/v4'
import { ratingSchema } from './rating-rules'
import type { AnalystSession } from './rating-analyst'

const instructions = [
  'All frozen evidence is supplied in this message. No tools are needed.',
  'Do not run commands, read files or browse. Reply with the final JSON object only.',
].join('\n')

/**
 * Splits CODEX_COMMAND on whitespace and replaces `{work}` with the per-call
 * working directory. Examples:
 *   codex
 *   docker run --rm -i -v {work}:/work -w /work blinktwice-codex
 */
export function codexCommand(work: string, template = process.env.CODEX_COMMAND || 'codex'): string[] {
  const parts = (template.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []).map((part) =>
    part.replaceAll('"', '').replaceAll('{work}', work),
  )
  if (!parts[0]) throw Error('Empty CODEX_COMMAND')
  return parts
}

function run(command: string[], args: string[], cwd: string, input: string, timeout: number) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command[0]!, [...command.slice(1), ...args], {
      cwd,
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
    })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(Error('codex_timeout'))
    }, timeout)
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(Error('codex_exit_' + code))
    })
    child.stdin.on('error', () => undefined)
    child.stdin.end(input)
  })
}

export function codexAnalyst(rubric: string): AnalystSession {
  const model = process.env.CODEX_MODEL || ''
  const timeout = Number(process.env.CODEX_TIMEOUT_MS) || 120000
  const history: string[] = []
  return {
    provider: 'codex',
    preloaded: true,
    model: model || 'codex-default',
    async next(feedback) {
      history.push(JSON.stringify(feedback))
      const work = await mkdtemp(join(tmpdir(), 'blinktwice-codex-'))
      try {
        await writeFile(join(work, 'schema.json'), JSON.stringify(z.toJSONSchema(ratingSchema)))
        const args = [
          'exec',
          '-',
          '--sandbox',
          'read-only',
          '--skip-git-repo-check',
          '--ephemeral',
          '--ignore-user-config',
          '--ignore-rules',
          '--color',
          'never',
          '--output-schema',
          'schema.json',
          '--output-last-message',
          'out.json',
          ...(model ? ['--model', model] : []),
        ]
        const prompt = [rubric, instructions, ...history].join('\n\n')
        await run(codexCommand(work), args, work, prompt, timeout)
        const text = await readFile(join(work, 'out.json'), 'utf8')
        history.push(text)
        try {
          return { candidate: JSON.parse(text) }
        } catch {
          return { candidate: null }
        }
      } finally {
        await rm(work, { recursive: true, force: true })
      }
    },
  }
}
