import type { DatabaseSync } from 'node:sqlite'

import type { FeedPayloads } from '@receipts/contracts/agent-api'

export function recordRatingEvent<Event extends Exclude<keyof FeedPayloads, 'run.finished'>>(
  db: DatabaseSync,
  event: Event,
  transition: string,
  payload: FeedPayloads[Event],
): void {
  db.prepare('INSERT INTO feed_events(event,transition,payload) VALUES(?,?,?)').run(
    event,
    transition,
    JSON.stringify(payload),
  )
}

export function readFeedBatch(db: DatabaseSync, after: number | null) {
  if (after === null)
    return db
      .prepare('SELECT * FROM (SELECT * FROM feed_events ORDER BY id DESC LIMIT 50) ORDER BY id')
      .all()
  return db.prepare('SELECT * FROM feed_events WHERE id>? ORDER BY id LIMIT 50').all(after)
}
