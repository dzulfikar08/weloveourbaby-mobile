import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'weloveourbaby.db';

/** Each entry runs once, in order; `PRAGMA user_version` holds how many ran. Never edit an entry that shipped: add one. */
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE people (
     id TEXT PRIMARY KEY NOT NULL,
     name TEXT NOT NULL,
     kind TEXT NOT NULL,
     birth_date TEXT,
     sort INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE meds (
     id TEXT PRIMARY KEY NOT NULL,
     person_id TEXT NOT NULL,
     name TEXT NOT NULL,
     purpose TEXT NOT NULL DEFAULT '',
     dose TEXT NOT NULL DEFAULT '',
     times_per_day REAL NOT NULL DEFAULT 1,
     times TEXT NOT NULL DEFAULT '[]',
     as_needed INTEGER NOT NULL DEFAULT 0,
     as_needed_reason TEXT NOT NULL DEFAULT '',
     food TEXT NOT NULL DEFAULT 'any',
     chew INTEGER NOT NULL DEFAULT 0,
     must_finish INTEGER NOT NULL DEFAULT 0,
     remaining REAL,
     units_per_dose REAL NOT NULL DEFAULT 1,
     alternate_with TEXT,
     notes TEXT NOT NULL DEFAULT '',
     active INTEGER NOT NULL DEFAULT 1,
     photo_uri TEXT,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE dose_logs (
     id TEXT PRIMARY KEY NOT NULL,
     med_id TEXT NOT NULL,
     slot_at INTEGER,
     at INTEGER NOT NULL,
     status TEXT NOT NULL
   );
   CREATE INDEX dose_logs_med ON dose_logs (med_id, at);
   CREATE TABLE chat_messages (
     id TEXT PRIMARY KEY NOT NULL,
     role TEXT NOT NULL,
     content TEXT NOT NULL,
     at INTEGER NOT NULL
   );`,
  `ALTER TABLE meds ADD COLUMN plan_history TEXT NOT NULL DEFAULT '[]';`,
  // Sync with the family on the server: what changed here and is not sent yet, and where the last pull stopped.
  `CREATE TABLE sync_outbox (
     kind TEXT NOT NULL,
     id TEXT NOT NULL,
     at INTEGER NOT NULL,
     PRIMARY KEY (kind, id)
   );
   CREATE TABLE sync_state (
     key TEXT PRIMARY KEY NOT NULL,
     value TEXT NOT NULL
   );`,
];

export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const from = row?.user_version ?? 0;
  for (let i = from; i < MIGRATIONS.length; i++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[i]);
      await db.execAsync(`PRAGMA user_version = ${i + 1}`);
    });
  }
}
