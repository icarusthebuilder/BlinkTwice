import Big from 'big.js'
import type { DatabaseSync } from 'node:sqlite'
import type { Horizon } from '../domain'
import { methodology } from './methodology'
import type { WindowResult } from './resolution'

type Grade = (typeof methodology.grades)[number]
interface ForecastRow {
  id: string
  day: string
  grade: Grade
  probability: number
  outcome: WindowResult['outcome'] | null
  agent: number | null
  benchmark: number | null
  paidMicros: number
}

function cohort(db: DatabaseSync, horizon: Horizon): ForecastRow[] {
  return db
    .prepare(
      `
    WITH paid AS (
      SELECT id, SUM(amount) AS micros FROM rating_payments
      WHERE horizon = ? AND signature IS NOT NULL GROUP BY id
    )
    SELECT i.id, date(i.start, 'unixepoch') AS day,
      json_extract(a.body, '$.rating.grade') AS grade,
      json_extract(a.body, ?) AS probability,
      json_extract(h.result, '$.result.outcome') AS outcome,
      json_extract(h.result, '$.score.agentBrier') AS agent,
      json_extract(h.result, '$.score.benchmarkBrier') AS benchmark,
      coalesce(paid.micros, 0) AS paidMicros
    FROM issued_ratings i JOIN analyst_ratings a ON a.id = i.rating
    LEFT JOIN rating_horizons h ON h.id = i.id AND h.horizon = ?
    LEFT JOIN paid ON paid.id = i.id
    WHERE i.start IS NOT NULL AND i.signature IS NOT NULL
    ORDER BY day, i.id`,
    )
    .all(horizon, '$.rating.p' + horizon + 'h', horizon) as unknown as ForecastRow[]
}

const mean = (sum: Big, count: number): number | null => (count ? sum.div(count).toNumber() : null)

export function readTrackRecord(db: DatabaseSync, horizon: Horizon) {
  const rows = cohort(db, horizon)
  const counts = { rated: rows.length, pending: 0, unresolved: 0, scored: 0 }
  const comparison = { wins: 0, ties: 0, losses: 0 }
  const bins = Array.from({ length: 10 }, (_, index) => ({
    min: index / 10,
    max: (index + 1) / 10,
    n: 0,
    sum: Big(0),
    collapsed: 0,
  }))
  const grades = methodology.grades.map((grade) => ({ grade, n: 0, collapsed: 0 }))
  const days = new Map<string, { n: number; agent: Big; benchmark: Big }>()
  const misses: { id: string; agent: number; benchmark: number; excess: number }[] = []
  let agentSum = Big(0)
  let benchmarkSum = Big(0)
  let paidMicros = 0
  for (const row of rows) {
    paidMicros += row.paidMicros
    if (row.outcome === null || row.outcome === 'unresolved') {
      counts[row.outcome === null ? 'pending' : 'unresolved']++
      continue
    }
    if (row.agent === null || row.benchmark === null) throw Error('Missing settled Brier loss')
    counts.scored++
    agentSum = agentSum.plus(row.agent)
    benchmarkSum = benchmarkSum.plus(row.benchmark)
    const excess = Big(row.agent).minus(row.benchmark).toNumber()
    if (excess > 0) {
      comparison.losses++
      misses.push({ id: row.id, agent: row.agent, benchmark: row.benchmark, excess })
    } else if (excess < 0) comparison.wins++
    else comparison.ties++

    const collapsed = Number(row.outcome === 'collapse')
    const bin = bins[Math.min(9, Math.floor(row.probability * 10))]
    bin.n++
    bin.sum = bin.sum.plus(row.probability)
    bin.collapsed += collapsed
    const grade = grades[methodology.grades.indexOf(row.grade)]
    grade.n++
    grade.collapsed += collapsed
    const day = days.get(row.day) ?? { n: 0, agent: Big(0), benchmark: Big(0) }
    days.set(row.day, {
      n: day.n + 1,
      agent: day.agent.plus(row.agent),
      benchmark: day.benchmark.plus(row.benchmark),
    })
  }
  return {
    horizon,
    counts,
    comparison,
    paidMicros,
    agent: mean(agentSum, counts.scored),
    benchmark: mean(benchmarkSum, counts.scored),
    skill: benchmarkSum.eq(0) ? null : Big(1).minus(agentSum.div(benchmarkSum)).toNumber(),
    daily: Array.from(days, ([day, totals]) => ({
      day,
      n: totals.n,
      agent: mean(totals.agent, totals.n),
      benchmark: mean(totals.benchmark, totals.n),
    })),
    calibration: bins.map(({ min, max, n, sum, collapsed }) => ({
      min,
      max,
      n,
      meanProbability: mean(sum, n),
      observed: n ? collapsed / n : null,
    })),
    grades: grades.map((group) => ({
      ...group,
      observed: group.n ? group.collapsed / group.n : null,
    })),
    misses: misses.sort((a, b) => b.excess - a.excess || (a.id < b.id ? -1 : 1)).slice(0, 10),
  }
}

export type TrackRecord = ReturnType<typeof readTrackRecord>
