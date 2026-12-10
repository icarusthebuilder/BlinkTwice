import { z } from 'zod'
import type { Receipt } from './domain'
import { citeFactors, defaultSelection, type ForecastTrace } from './forecast'

export async function explain(
  receipt: Receipt & { forecastTrace: ForecastTrace },
  apiKey = process.env.OPENAI_API_KEY,
  request: typeof fetch = fetch,
): Promise<ReturnType<typeof citeFactors>> {
  const trace = receipt.forecastTrace
  const fallback = citeFactors(trace, defaultSelection(trace))
  if (!apiKey) return fallback
  try {
    const response = await request('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Select observed factor IDs in order of strongest risk evidence followed by counterevidence. Return only a JSON object with an ids array.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              estimates: receipt.estimates,
              factors: trace.factors.filter((f) => f.value !== null),
            }),
          },
        ],
      }),
    })
    if (!response.ok) return fallback
    const answer = await response.json()
    const selection = z
      .object({ ids: z.array(z.string()).min(1).max(trace.observedCount) })
      .strict()
      .parse(JSON.parse(answer.choices[0].message.content))
    return citeFactors(trace, selection.ids)
  } catch {
    return fallback
  }
}
