import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { normalizeTimes } from './schedule';
import type { DoseLog, DoseStatus, FoodTiming, Med, Person, PersonKind, PlanChange } from './types';

export const newId = (): string => randomUUID();

export type SyncKind = 'person' | 'med' | 'dose';

/** Remembers that a row changed here, so the next sync sends it (or its deletion) to the family. */
export async function track(db: SQLiteDatabase, kind: SyncKind, ids: readonly string[], at = Date.now()): Promise<void> {
  for (const id of ids) {
    await db.runAsync('INSERT INTO sync_outbox (kind, id, at) VALUES (?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET at = excluded.at', kind, id, at);
  }
}

interface PersonRow {
  id: string;
  name: string;
  kind: string;
  birth_date: string | null;
}

interface MedRow {
  id: string;
  person_id: string;
  name: string;
  purpose: string;
  dose: string;
  times_per_day: number;
  times: string;
  as_needed: number;
  as_needed_reason: string;
  food: string;
  chew: number;
  must_finish: number;
  remaining: number | null;
  units_per_dose: number;
  alternate_with: string | null;
  notes: string;
  active: number;
  photo_uri: string | null;
  created_at: number;
  plan_history: string;
}

interface LogRow {
  id: string;
  med_id: string;
  slot_at: number | null;
  at: number;
  status: string;
}

const KINDS: readonly PersonKind[] = ['mother', 'baby', 'other'];
const FOODS: readonly FoodTiming[] = ['after', 'before', 'with', 'any'];

function parseHistory(raw: string): PlanChange[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((v): v is { until: number; times: unknown } => typeof v === 'object' && v !== null && typeof (v as { until?: unknown }).until === 'number')
      .map((v) => ({ until: v.until, times: Array.isArray(v.times) ? normalizeTimes(v.times.filter((t): t is string => typeof t === 'string')) : [] }))
      .sort((a, b) => a.until - b.until);
  } catch {
    return [];
  }
}

function parseTimes(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? normalizeTimes(value.filter((v): v is string => typeof v === 'string')) : [];
  } catch {
    return [];
  }
}

const toPerson = (r: PersonRow): Person => ({
  id: r.id,
  name: r.name,
  kind: (KINDS as readonly string[]).includes(r.kind) ? (r.kind as PersonKind) : 'other',
  birthDate: r.birth_date,
});

const toMed = (r: MedRow): Med => ({
  id: r.id,
  personId: r.person_id,
  name: r.name,
  purpose: r.purpose,
  dose: r.dose,
  timesPerDay: r.times_per_day,
  times: parseTimes(r.times),
  asNeeded: r.as_needed === 1,
  asNeededReason: r.as_needed_reason,
  food: (FOODS as readonly string[]).includes(r.food) ? (r.food as FoodTiming) : 'any',
  chew: r.chew === 1,
  mustFinish: r.must_finish === 1,
  remaining: r.remaining,
  unitsPerDose: r.units_per_dose,
  alternateWith: r.alternate_with,
  notes: r.notes,
  active: r.active === 1,
  photoUri: r.photo_uri,
  createdAt: r.created_at,
  planHistory: parseHistory(r.plan_history),
});

const toLog = (r: LogRow): DoseLog => ({
  id: r.id,
  medId: r.med_id,
  slotAt: r.slot_at,
  at: r.at,
  status: r.status === 'skipped' ? 'skipped' : 'taken',
});

export async function loadPeople(db: SQLiteDatabase): Promise<Person[]> {
  return (await db.getAllAsync<PersonRow>('SELECT * FROM people ORDER BY sort, name')).map(toPerson);
}

export async function loadMeds(db: SQLiteDatabase): Promise<Med[]> {
  return (await db.getAllAsync<MedRow>('SELECT * FROM meds ORDER BY active DESC, created_at')).map(toMed);
}

export async function loadLogs(db: SQLiteDatabase, since: number): Promise<DoseLog[]> {
  return (await db.getAllAsync<LogRow>('SELECT * FROM dose_logs WHERE at >= ? OR slot_at >= ? ORDER BY at', since, since)).map(toLog);
}

/** First launch: a mother and a baby, renamed in Settings. */
export async function seedPeople(db: SQLiteDatabase, names: { mother: string; baby: string }): Promise<void> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM people');
  if ((row?.n ?? 0) > 0) return;
  const [mother, baby] = [newId(), newId()];
  await db.runAsync('INSERT INTO people (id, name, kind, sort) VALUES (?, ?, ?, 0), (?, ?, ?, 1)', mother, names.mother, 'mother', baby, names.baby, 'baby');
  await track(db, 'person', [mother, baby]);
}

export async function savePerson(db: SQLiteDatabase, p: Person): Promise<void> {
  await writePerson(db, p);
  await track(db, 'person', [p.id]);
}

export async function writePerson(db: SQLiteDatabase, p: Person): Promise<void> {
  await db.runAsync(
    `INSERT INTO people (id, name, kind, birth_date, sort) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM people))
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind, birth_date = excluded.birth_date`,
    p.id,
    p.name.trim(),
    p.kind,
    p.birthDate,
  );
}

export async function deletePerson(db: SQLiteDatabase, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const meds = (await db.getAllAsync<{ id: string }>('SELECT id FROM meds WHERE person_id = ?', id)).map((r) => r.id);
    const logs = (await db.getAllAsync<{ id: string }>('SELECT id FROM dose_logs WHERE med_id IN (SELECT id FROM meds WHERE person_id = ?)', id)).map((r) => r.id);
    await track(db, 'dose', logs);
    await track(db, 'med', meds);
    await track(db, 'person', [id]);
    await db.runAsync('DELETE FROM dose_logs WHERE med_id IN (SELECT id FROM meds WHERE person_id = ?)', id);
    await db.runAsync('DELETE FROM meds WHERE person_id = ?', id);
    await db.runAsync('DELETE FROM people WHERE id = ?', id);
  });
}

export async function saveMed(db: SQLiteDatabase, m: Med): Promise<void> {
  await writeMed(db, m);
  await track(db, 'med', [m.id]);
}

export async function writeMed(db: SQLiteDatabase, m: Med): Promise<void> {
  await db.runAsync(
    `INSERT INTO meds (id, person_id, name, purpose, dose, times_per_day, times, as_needed, as_needed_reason, food, chew, must_finish,
       remaining, units_per_dose, alternate_with, notes, active, photo_uri, created_at, plan_history)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET person_id = excluded.person_id, name = excluded.name, purpose = excluded.purpose, dose = excluded.dose,
       times_per_day = excluded.times_per_day, times = excluded.times, as_needed = excluded.as_needed,
       as_needed_reason = excluded.as_needed_reason, food = excluded.food, chew = excluded.chew, must_finish = excluded.must_finish,
       remaining = excluded.remaining, units_per_dose = excluded.units_per_dose, alternate_with = excluded.alternate_with,
       notes = excluded.notes, active = excluded.active, photo_uri = excluded.photo_uri, plan_history = excluded.plan_history`,
    m.id,
    m.personId,
    m.name.trim(),
    m.purpose.trim(),
    m.dose.trim(),
    m.timesPerDay,
    JSON.stringify(normalizeTimes(m.times)),
    m.asNeeded ? 1 : 0,
    m.asNeededReason.trim(),
    m.food,
    m.chew ? 1 : 0,
    m.mustFinish ? 1 : 0,
    m.remaining,
    m.unitsPerDose,
    m.alternateWith,
    m.notes.trim(),
    m.active ? 1 : 0,
    m.photoUri,
    m.createdAt,
    JSON.stringify(m.planHistory),
  );
}

export async function deleteMed(db: SQLiteDatabase, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const logs = (await db.getAllAsync<{ id: string }>('SELECT id FROM dose_logs WHERE med_id = ?', id)).map((r) => r.id);
    const partners = (await db.getAllAsync<{ id: string }>('SELECT id FROM meds WHERE alternate_with = ?', id)).map((r) => r.id);
    await track(db, 'dose', logs);
    await track(db, 'med', [id, ...partners]);
    await db.runAsync('DELETE FROM dose_logs WHERE med_id = ?', id);
    await db.runAsync('UPDATE meds SET alternate_with = NULL WHERE alternate_with = ?', id);
    await db.runAsync('DELETE FROM meds WHERE id = ?', id);
  });
}

/**
 * Marks a dose. A taken dose subtracts its units from what is left; the course ends (no more reminders) when nothing is left.
 * Marking the same planned dose again replaces the first mark and gives its units back first.
 */
export async function markDose(db: SQLiteDatabase, medId: string, slotAt: number | null, status: DoseStatus, at: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    const med = await db.getFirstAsync<MedRow>('SELECT * FROM meds WHERE id = ?', medId);
    if (!med) return;
    let remaining = med.remaining;
    if (slotAt !== null) {
      const old = await db.getFirstAsync<LogRow>('SELECT * FROM dose_logs WHERE med_id = ? AND slot_at = ?', medId, slotAt);
      if (old) {
        if (old.status === 'taken' && remaining !== null) remaining += med.units_per_dose;
        await db.runAsync('DELETE FROM dose_logs WHERE id = ?', old.id);
        await track(db, 'dose', [old.id]);
      }
    }
    const logId = newId();
    await db.runAsync('INSERT INTO dose_logs (id, med_id, slot_at, at, status) VALUES (?, ?, ?, ?, ?)', logId, medId, slotAt, at, status);
    if (status === 'taken' && remaining !== null) remaining = Math.max(0, remaining - med.units_per_dose);
    await db.runAsync('UPDATE meds SET remaining = ? WHERE id = ?', remaining, medId);
    await track(db, 'dose', [logId]);
    await track(db, 'med', [medId]);
  });
}

/** Removes a mark (tapped by mistake) and gives its units back. */
export async function unmarkDose(db: SQLiteDatabase, logId: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const log = await db.getFirstAsync<LogRow>('SELECT * FROM dose_logs WHERE id = ?', logId);
    if (!log) return;
    if (log.status === 'taken') {
      await db.runAsync('UPDATE meds SET remaining = remaining + units_per_dose WHERE id = ? AND remaining IS NOT NULL', log.med_id);
    }
    await db.runAsync('DELETE FROM dose_logs WHERE id = ?', logId);
    await track(db, 'dose', [logId]);
    await track(db, 'med', [log.med_id]);
  });
}

export async function writeLog(db: SQLiteDatabase, l: DoseLog): Promise<void> {
  await db.runAsync(
    `INSERT INTO dose_logs (id, med_id, slot_at, at, status) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET med_id = excluded.med_id, slot_at = excluded.slot_at, at = excluded.at, status = excluded.status`,
    l.id,
    l.medId,
    l.slotAt,
    l.at,
    l.status,
  );
}

export async function loadPerson(db: SQLiteDatabase, id: string): Promise<Person | null> {
  const r = await db.getFirstAsync<PersonRow>('SELECT * FROM people WHERE id = ?', id);
  return r ? toPerson(r) : null;
}

export async function loadMed(db: SQLiteDatabase, id: string): Promise<Med | null> {
  const r = await db.getFirstAsync<MedRow>('SELECT * FROM meds WHERE id = ?', id);
  return r ? toMed(r) : null;
}

export async function loadLog(db: SQLiteDatabase, id: string): Promise<DoseLog | null> {
  const r = await db.getFirstAsync<LogRow>('SELECT * FROM dose_logs WHERE id = ?', id);
  return r ? toLog(r) : null;
}

export interface ChatRow {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  at: number;
}

export async function loadChat(db: SQLiteDatabase): Promise<ChatRow[]> {
  const rows = await db.getAllAsync<ChatRow>('SELECT * FROM chat_messages ORDER BY at');
  return rows.map((r) => ({ ...r, role: r.role === 'assistant' ? 'assistant' : 'user' }));
}

export async function addChat(db: SQLiteDatabase, role: ChatRow['role'], content: string): Promise<ChatRow> {
  const row: ChatRow = { id: newId(), role, content, at: Date.now() };
  await db.runAsync('INSERT INTO chat_messages (id, role, content, at) VALUES (?, ?, ?, ?)', row.id, row.role, row.content, row.at);
  return row;
}

export async function clearChat(db: SQLiteDatabase): Promise<void> {
  await db.runAsync('DELETE FROM chat_messages');
}
