import type { DatabaseSync } from 'node:sqlite'

export function prepareTrackingSchema(db: DatabaseSync): void {
  db.exec('PRAGMA foreign_keys=OFF')
  try {
    db.exec('BEGIN IMMEDIATE')
    const legacy = db.prepare("SELECT 1 FROM pragma_index_list('receipts') WHERE origin='u'").get()
    if (legacy) {
      db.exec(`CREATE TABLE receipts_migrating(id TEXT PRIMARY KEY,mint TEXT,body TEXT NOT NULL,
        start INTEGER,signature TEXT,reserve INTEGER NOT NULL,closed INTEGER DEFAULT 0);
        INSERT INTO receipts_migrating SELECT * FROM receipts ORDER BY rowid;
        DROP TABLE receipts; ALTER TABLE receipts_migrating RENAME TO receipts;`)
      if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Invalid ledger references')
    }
    db.exec(`CREATE INDEX IF NOT EXISTS receipts_mint_start ON receipts(mint,start);
      CREATE TABLE IF NOT EXISTS eligibility_decisions(
        id TEXT PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS analyst_ratings(
        id TEXT PRIMARY KEY, decision TEXT NOT NULL REFERENCES eligibility_decisions(id),
        pool TEXT NOT NULL, body TEXT NOT NULL, UNIQUE(decision,pool));
      CREATE TABLE IF NOT EXISTS tracking_windows(
        id TEXT PRIMARY KEY, decision TEXT NOT NULL REFERENCES eligibility_decisions(id),
        mint TEXT NOT NULL,pool TEXT NOT NULL,reserved_at INTEGER NOT NULL,start INTEGER,
        price REAL,reserve REAL);
      CREATE INDEX IF NOT EXISTS tracking_mint_start ON tracking_windows(mint,start);
      CREATE UNIQUE INDEX IF NOT EXISTS pending_tracking_mint ON tracking_windows(mint) WHERE start IS NULL;
      CREATE TABLE IF NOT EXISTS pool_observations(
        id TEXT NOT NULL REFERENCES tracking_windows(id), kind TEXT NOT NULL,slot INTEGER NOT NULL,
        observed_at INTEGER NOT NULL,source TEXT NOT NULL,value REAL,price REAL,issue TEXT,
        PRIMARY KEY(id,kind,slot));
      CREATE TABLE IF NOT EXISTS tracking_candle_sync(
        id TEXT NOT NULL REFERENCES tracking_windows(id),horizon INTEGER NOT NULL,
        attempted INTEGER NOT NULL,complete INTEGER NOT NULL, PRIMARY KEY(id,horizon));
      CREATE TABLE IF NOT EXISTS token_metadata(mint TEXT PRIMARY KEY,name TEXT,symbol TEXT,image_url TEXT);
      CREATE TABLE IF NOT EXISTS issued_ratings(
        id TEXT PRIMARY KEY,rating TEXT UNIQUE NOT NULL REFERENCES analyst_ratings(id),
        body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',start INTEGER,signature TEXT,reason TEXT);
      CREATE TABLE IF NOT EXISTS rating_horizons(
        id TEXT REFERENCES issued_ratings(id),horizon INTEGER,locked INTEGER NOT NULL,
        result TEXT,resolved INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(id,horizon));
      CREATE TABLE IF NOT EXISTS rating_claims(
        id TEXT REFERENCES issued_ratings(id),wallet TEXT,at INTEGER NOT NULL,signature TEXT NOT NULL,
        PRIMARY KEY(id,wallet));
      CREATE INDEX IF NOT EXISTS rating_claim_day ON rating_claims(wallet,at);
      CREATE TABLE IF NOT EXISTS rating_payments(
        id TEXT,horizon INTEGER,wallet TEXT,amount INTEGER NOT NULL,signature TEXT,reason TEXT,
        PRIMARY KEY(id,horizon,wallet),FOREIGN KEY(id,horizon) REFERENCES rating_horizons(id,horizon),
        FOREIGN KEY(id,wallet) REFERENCES rating_claims(id,wallet));
      CREATE TABLE IF NOT EXISTS agent_runs(
        id INTEGER PRIMARY KEY, startedAt INTEGER NOT NULL, finishedAt INTEGER,
        status TEXT NOT NULL, scan TEXT REFERENCES eligibility_decisions(id),
        marketCalls INTEGER NOT NULL DEFAULT 0, inputTokens INTEGER, outputTokens INTEGER,
        missingUsage INTEGER NOT NULL DEFAULT 0, error TEXT);
      CREATE TABLE IF NOT EXISTS agent_attempts(
        run INTEGER REFERENCES agent_runs(id), pool TEXT NOT NULL,
        rating TEXT REFERENCES analyst_ratings(id), receipt TEXT REFERENCES issued_ratings(id),
        outcome TEXT NOT NULL, reason TEXT, PRIMARY KEY(run,pool));
      CREATE TABLE IF NOT EXISTS feed_events(
        id INTEGER PRIMARY KEY AUTOINCREMENT,event TEXT NOT NULL,transition TEXT NOT NULL,
        payload TEXT NOT NULL, UNIQUE(event,transition));
      CREATE TRIGGER IF NOT EXISTS journal_finished_run AFTER UPDATE OF status ON agent_runs
        WHEN OLD.status='running' AND NEW.status<>'running'
        BEGIN
          INSERT INTO feed_events(event,transition,payload) VALUES('run.finished',NEW.id,
            json_object('id',NEW.id,'status',NEW.status,'confirmed',
              (SELECT count(*) FROM agent_attempts WHERE run=NEW.id AND outcome='confirmed')));
        END;
      COMMIT`)
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  } finally {
    db.exec('PRAGMA foreign_keys=ON')
  }
}
