import { execFile } from 'node:child_process'
import { z } from 'zod/v4'
import { ratingSchema } from './rating-rules'
import type { AnalystSession } from './rating-analyst'

const resultEnvelope = z.object({
  is_error: z.literal(false),
  structured_output: z.unknown().optional(),
  result: z.string().optional(),
  modelUsage: z.record(z.string(), z.unknown()).optional(),
})

function runInSandbox(prompt: string, model: string): Promise<string> {
  const args = [
    'exec',
    '-i',
    'blinktwice-claude',
    'timeout',
    '-k',
    '5',
    '120',
    'claude',
    '-p',
    '--model',
    model,
    '--tools',
    '',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(z.toJSONSchema(ratingSchema, { target: 'draft-7' })),
  ]
  return new Promise((resolve, reject) => {
    const child = execFile(
      'docker',
      args,
      { timeout: 135000, maxBuffer: 1024 * 1024 },
      (error, stdout) =>
        error ? reject(Error('Claude Code sandbox unavailable')) : resolve(stdout),
    )
    child.stdin?.on('error', reject)
    child.stdin?.end(prompt)
  })
}

function parseRatingText(text?: string): unknown {
  try {
    return JSON.parse(text ?? 'null')
  } catch {
    return null
  }
}

export function claudeCodeAnalyst(rubric: string, run = runInSandbox): AnalystSession {
  const model = process.env.CLAUDE_CODE_MODEL || 'sonnet'
  const history = [rubric]
  return {
    model,
    provider: 'claude',
    preloaded: true,
    async next(feedback) {
      history.push(JSON.stringify(feedback))
      const result = resultEnvelope.parse(JSON.parse(await run(history.join('\n'), model)))
      const models = Object.keys(result.modelUsage ?? {})
      if (models.length === 1) this.model = models[0]!
      const candidate = result.structured_output ?? parseRatingText(result.result)
      history.push(JSON.stringify(candidate) ?? 'null')
      return { candidate }
    },
  }
}
