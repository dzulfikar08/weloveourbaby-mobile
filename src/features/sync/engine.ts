import type { SQLiteDatabase } from 'expo-sqlite';

import { api, createFamily, getMe } from '@/features/auth/api';
import * as repo from '@/features/meds/repo';
import type { DoseLog, Med, Person } from '@/features/meds/types';

import { parsePerson, parseMed, parseLog } from './parse';

type Kind = repo.SyncKind;

interface RemoteRow {
  kind: Kind;
  id: string;
  data: unknown;
  updatedAt: number;
  deleted: boolean;
  serverAt: number;
}

interface OutboxRow {
  kind: Kind;
  id: string;
  at: number;
}

const PUSH_BATCH = 200;

async function getState(db: SQLiteDatabase, key: string): Promise<string | null> {
  return (await db.getFirstAsync<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', key))?.value ?? null;
}

async function setState(db: SQLiteDatabase, key: string, value: string | null): Promise<void> {
  if (value === null) await db.runAsync('DELETE FROM sync_state WHERE key = ?', key);
  else await db.runAsync('INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

export async function currentFamily(db: SQLiteDatabase): Promise<string | null> {
  return getState(db, 'familyId');
}

/** Everything on this phone goes to the family on the next sync (after joining one, or the first sign-in). */
async function queueEverything(db: SQLiteDatabase): Promise<void> {
  const at = Date.now();
  await db.runAsync("INSERT OR IGNORE INTO sync_outbox (kind, id, at) SELECT 'person', id, ? FROM people", at);
  await db.runAsync("INSERT OR IGNORE INTO sync_outbox (kind, id, at) SELECT 'med', id, ? FROM meds", at);
  await db.runAsync("INSERT OR IGNORE INTO sync_outbox (kind, id, at) SELECT 'dose', id, ? FROM dose_logs", at);
}

/** Uses this family from now on: pulls it from the start and sends what is on the phone into it. */
export async function switchFamily(db: SQLiteDatabase, familyId: string): Promise<void> {
  if ((await getState(db, 'familyId')) === familyId) return;
  await setState(db, 'familyId', familyId);
  await setState(db, 'cursor', '0');
  await queueEverything(db);
}

/** Signed out: the phone keeps its data, but syncs nowhere until the next sign-in. */
export async function forgetFamily(db: SQLiteDatabase): Promise<void> {
  await setState(db, 'familyId', null);
  await setState(db, 'cursor', null);
}

/** The family this account belongs to; makes one on the first sign-in. */
async function ensureFamily(db: SQLiteDatabase, familyName: string): Promise<string> {
  const stored = await getState(db, 'familyId');
  if (stored) return stored;
  const me = await getMe();
  // The family joined last: a partner who made their own before accepting the invite lands in the shared one.
  const latest = [...me.roles].sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())[0];
  const familyId = latest?.familyId ?? me.families[0]?.id ?? (await createFamily(familyName)).family.id;
  await switchFamily(db, familyId);
  return familyId;
}

async function apply(db: SQLiteDatabase, row: RemoteRow): Promise<boolean> {
  if (row.kind === 'person') {
    if (row.deleted) await db.runAsync('DELETE FROM people WHERE id = ?', row.id);
    else {
      const p = parsePerson(row.id, row.data);
      if (!p) return false;
      await repo.writePerson(db, p);
    }
  } else if (row.kind === 'med') {
    if (row.deleted) await db.runAsync('DELETE FROM meds WHERE id = ?', row.id);
    else {
      const m = parseMed(row.id, row.data);
      if (!m) return false;
      // The label photo is a file on the phone that took it; keep ours.
      const local = await repo.loadMed(db, row.id);
      await repo.writeMed(db, { ...m, photoUri: local?.photoUri ?? null });
    }
  } else if (row.kind === 'dose') {
    if (row.deleted) await db.runAsync('DELETE FROM dose_logs WHERE id = ?', row.id);
    else {
      const l = parseLog(row.id, row.data);
      if (!l) return false;
      await repo.writeLog(db, l);
    }
  } else return false;
  return true;
}

/**
 * Both phones start with their own "Mama" and "Bayi". When a phone joins a family that already has them, its own empty ones
 * (no medicines) go, so the family has one mother and one baby.
 */
async function dropDuplicateSeeds(db: SQLiteDatabase): Promise<void> {
  const people = await repo.loadPeople(db);
  const used = new Set((await db.getAllAsync<{ person_id: string }>('SELECT DISTINCT person_id FROM meds')).map((r) => r.person_id));
  const pending = new Set((await db.getAllAsync<{ id: string }>("SELECT id FROM sync_outbox WHERE kind = 'person'")).map((r) => r.id));
  for (const kind of ['mother', 'baby'] as const) {
    const group = people.filter((p) => p.kind === kind);
    if (group.length < 2) continue;
    // Keep one that has medicines, else one that came from the family (not only on this phone).
    const keep = group.find((p) => used.has(p.id)) ?? group.find((p) => !pending.has(p.id)) ?? group[0];
    for (const p of group) {
      if (p.id === keep.id || used.has(p.id)) continue;
      await repo.deletePerson(db, p.id);
    }
  }
}

async function pull(db: SQLiteDatabase, familyId: string): Promise<boolean> {
  let cursor = Number((await getState(db, 'cursor')) ?? '0') || 0;
  const firstPull = cursor === 0;
  let changed = false;
  for (;;) {
    const page = await api<{ rows: RemoteRow[]; cursor: number; more: boolean }>('GET', `/api/families/${familyId}/meds/sync?since=${cursor}`);
    await db.withTransactionAsync(async () => {
      for (const row of page.rows) {
        const local = await db.getFirstAsync<OutboxRow>('SELECT * FROM sync_outbox WHERE kind = ? AND id = ?', row.kind, row.id);
        // A newer change made here wins; it goes up in the push that follows.
        if (local && local.at > row.updatedAt) continue;
        if (await apply(db, row)) changed = true;
        if (local) await db.runAsync('DELETE FROM sync_outbox WHERE kind = ? AND id = ? AND at = ?', row.kind, row.id, local.at);
      }
      await setState(db, 'cursor', String(page.cursor));
    });
    cursor = page.cursor;
    if (!page.more) break;
  }
  if (firstPull && changed) await dropDuplicateSeeds(db);
  return changed;
}

async function rowData(db: SQLiteDatabase, kind: Kind, id: string): Promise<Person | Omit<Med, 'photoUri'> | DoseLog | null> {
  if (kind === 'person') return repo.loadPerson(db, id);
  if (kind === 'dose') return repo.loadLog(db, id);
  const med = await repo.loadMed(db, id);
  if (!med) return null;
  const { photoUri: _photo, ...rest } = med;
  return rest;
}

async function push(db: SQLiteDatabase, familyId: string): Promise<void> {
  for (;;) {
    const batch = await db.getAllAsync<OutboxRow>('SELECT * FROM sync_outbox ORDER BY at LIMIT ?', PUSH_BATCH);
    if (batch.length === 0) return;
    const rows = [];
    for (const entry of batch) {
      const data = await rowData(db, entry.kind, entry.id);
      rows.push({ kind: entry.kind, id: entry.id, data: data ?? {}, updatedAt: entry.at, deleted: data === null });
    }
    await api('POST', `/api/families/${familyId}/meds/sync`, { rows });
    for (const entry of batch) {
      // A change made while sending stays queued (its time moved on).
      await db.runAsync('DELETE FROM sync_outbox WHERE kind = ? AND id = ? AND at = ?', entry.kind, entry.id, entry.at);
    }
    if (batch.length < PUSH_BATCH) return;
  }
}

/** One round: the family's changes come down, then this phone's go up. True when something here changed. */
export async function syncOnce(db: SQLiteDatabase, familyName: string): Promise<boolean> {
  const familyId = await ensureFamily(db, familyName);
  const changed = await pull(db, familyId);
  await push(db, familyId);
  return changed;
}
