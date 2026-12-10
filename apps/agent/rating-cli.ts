import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { Ledger } from '@receipts/engine/ledger'
import { replayRating } from '@receipts/engine/v2/rating-store'

const args = process.argv.slice(2)
if (args.length !== 0 && args.length !== 2)
  throw Error('Usage: replay:rating [ledger.sqlite rating-id]')
const db = args.length ? new DatabaseSync(args[0], { readOnly: true }) : new Ledger(':memory:').db
try {
  let id = args[1]
  if (!args.length) {
    const fixture = JSON.parse(
      readFileSync(new URL('./fixtures/v2-rating.json', import.meta.url), 'utf8'),
    )
    id = fixture.id
    db.prepare('INSERT INTO eligibility_decisions VALUES(?,?)').run(
      fixture.record.scan,
      JSON.stringify(fixture.scan),
    )
    db.prepare('INSERT INTO analyst_ratings VALUES(?,?,?,?)').run(
      id,
      fixture.record.scan,
      fixture.record.pool,
      JSON.stringify(fixture.record),
    )
  }
  console.info(
    JSON.stringify(
      {
        source: args.length ? 'Stored decision' : 'Synthetic fixture',
        id,
        ...replayRating(db, id),
      },
      null,
      2,
    ),
  )
} finally {
  db.close()
}
