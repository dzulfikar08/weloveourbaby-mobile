import { normalizeTimes } from '@/features/meds/schedule';
import type { DoseLog, FoodTiming, Med, Person, PersonKind, PlanChange } from '@/features/meds/types';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v: unknown): boolean => v === true;
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

const KINDS: readonly PersonKind[] = ['mother', 'baby', 'other'];
const FOODS: readonly FoodTiming[] = ['after', 'before', 'with', 'any'];

/** Rows from the server are data another phone wrote (maybe an older app version): every field is checked, nothing is trusted. */
export function parsePerson(id: string, data: unknown): Person | null {
  if (!isObj(data) || typeof data.name !== 'string') return null;
  return {
    id,
    name: data.name,
    kind: (KINDS as readonly unknown[]).includes(data.kind) ? (data.kind as PersonKind) : 'other',
    birthDate: typeof data.birthDate === 'string' ? data.birthDate : null,
  };
}

export function parseMed(id: string, data: unknown): Med | null {
  if (!isObj(data) || typeof data.name !== 'string' || typeof data.personId !== 'string') return null;
  const history: PlanChange[] = Array.isArray(data.planHistory)
    ? data.planHistory.filter(isObj).flatMap((c) => (typeof c.until === 'number' ? [{ until: c.until, times: normalizeTimes(strings(c.times)) }] : []))
    : [];
  return {
    id,
    personId: data.personId,
    name: data.name,
    purpose: str(data.purpose),
    dose: str(data.dose),
    timesPerDay: num(data.timesPerDay, 1),
    times: normalizeTimes(strings(data.times)),
    asNeeded: bool(data.asNeeded),
    asNeededReason: str(data.asNeededReason),
    food: (FOODS as readonly unknown[]).includes(data.food) ? (data.food as FoodTiming) : 'any',
    chew: bool(data.chew),
    mustFinish: bool(data.mustFinish),
    remaining: numOrNull(data.remaining),
    unitsPerDose: num(data.unitsPerDose, 1),
    alternateWith: typeof data.alternateWith === 'string' ? data.alternateWith : null,
    notes: str(data.notes),
    active: data.active !== false,
    photoUri: null,
    createdAt: num(data.createdAt, Date.now()),
    planHistory: history.sort((a, b) => a.until - b.until),
  };
}

export function parseLog(id: string, data: unknown): DoseLog | null {
  if (!isObj(data) || typeof data.medId !== 'string' || typeof data.at !== 'number') return null;
  return {
    id,
    medId: data.medId,
    slotAt: numOrNull(data.slotAt),
    at: data.at,
    status: data.status === 'skipped' ? 'skipped' : 'taken',
  };
}
