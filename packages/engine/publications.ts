import type { Chains } from './chain'
import { digest, rules } from './domain'
import type { Ledger } from './ledger'
import { review } from './review'

type Commit = Chains['commit']

async function anchorPublication(
  ledger: Ledger,
  id: string,
  hash: string,
  commit: Commit,
): Promise<void> {
  const { signature } = await commit(hash)
  ledger.db
    .prepare('UPDATE publications SET signature=? WHERE id=? AND signature IS NULL')
    .run(signature, id)
}

export async function publishMethod(ledger: Ledger, commit: Commit): Promise<void> {
  const id = 'method/' + rules.version
  ledger.db
    .prepare('INSERT OR IGNORE INTO publications(id,body) VALUES(?,?)')
    .run(id, JSON.stringify(rules))
  const row = ledger.db.prepare('SELECT body,signature FROM publications WHERE id=?').get(id)!
  const hash = digest(JSON.parse(String(row.body)))
  if (hash !== digest(rules)) throw Error('Changed methodology requires a new version')
  if (!row.signature) await anchorPublication(ledger, id, hash, commit)
}

export async function publishDailyReviews(
  ledger: Ledger,
  day: string,
  commit: Commit,
): Promise<void> {
  ledger.atomic(() => {
    const id = 'review/' + day
    if (ledger.db.prepare('SELECT 1 FROM publications WHERE id=?').get(id)) return
    const snapshot = review(ledger.entries(), day, 'live')
    ledger.db
      .prepare('INSERT INTO publications(id,body) VALUES(?,?)')
      .run(id, JSON.stringify(snapshot))
  })
  await publishPendingReviews(ledger, 'review/', commit)
}

export async function publishPendingReviews(
  ledger: Ledger,
  prefix: 'review/' | 'v2-review/',
  commit: Commit,
): Promise<void> {
  const pending = ledger.db
    .prepare('SELECT id,body FROM publications WHERE id LIKE ? AND signature IS NULL ORDER BY id')
    .all(prefix + '%')
  for (const row of pending) {
    await anchorPublication(ledger, String(row.id), digest(JSON.parse(String(row.body))), commit)
  }
}
