import { statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { resolveLiveLedgerPath } from './live-config'
import { outstandingReserve } from './ledger'

export function readLiveReserve(path: string = resolveLiveLedgerPath()): number {
  try {
    statSync(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0
    throw error
  }
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    return outstandingReserve(db)
  } finally {
    db.close()
  }
}
