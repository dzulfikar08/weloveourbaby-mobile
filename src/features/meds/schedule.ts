import type { DoseLog, Med, Slot } from './types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** "HH:MM" -> minutes after midnight, or null when it is not a time. */
export function parseTime(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function formatTime(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Sorted, de-duplicated, valid "HH:MM" only. */
export function normalizeTimes(times: readonly string[]): string[] {
  const minutes = [...new Set(times.map(parseTime).filter((m): m is number => m !== null))].sort((a, b) => a - b);
  return minutes.map(formatTime);
}

/** Hours between doses for n doses a day: 3 a day = every 8 hours. */
export function intervalHours(timesPerDay: number): number {
  return timesPerDay > 0 ? 24 / timesPerDay : 24;
}

/** n doses a day spread evenly from the first one: 3 a day from 08:00 = 08:00, 16:00, 00:00. */
export function evenTimes(timesPerDay: number, first: string): string[] {
  const start = parseTime(first) ?? 8 * 60;
  const n = Math.max(1, Math.min(12, Math.round(timesPerDay)));
  const step = 1440 / n;
  return normalizeTimes(Array.from({ length: n }, (_, k) => formatTime(start + k * step)));
}

/**
 * Times for a medicine taken in turns with another ("gantian"): halfway between the other's doses. Dexketoprofen at 00:00, 08:00,
 * 16:00 and paracetamol alternating = 04:00, 12:00, 20:00, so one of the two kicks in every 4 hours.
 */
export function alternateTimes(otherTimes: readonly string[], timesPerDay: number): string[] {
  const other = normalizeTimes(otherTimes);
  if (other.length === 0) return evenTimes(timesPerDay, '08:00');
  const first = parseTime(other[0])!;
  const step = 1440 / Math.max(1, other.length);
  return evenTimes(timesPerDay, formatTime(first + step / 2));
}

/** Local midnight of the day holding `ms`. */
export function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The ms of "HH:MM" on the day that starts at `dayStart` (local; DST-safe through Date). */
function atTime(dayStart: number, minutes: number): number {
  const d = new Date(dayStart);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d.getTime();
}

/** Every planned time of one medicine in [from, to). Inactive medicines have none. */
export function slotTimes(med: Med, from: number, to: number): number[] {
  if (!med.active) return [];
  const minutes = med.times.map(parseTime).filter((m): m is number => m !== null);
  if (minutes.length === 0) return [];
  const out: number[] = [];
  // Never before the medicine was added: no "missed" doses from before it existed.
  const floor = Math.max(from, med.createdAt - 30 * MIN);
  for (let day = startOfDay(floor); day < to; day += DAY) {
    // Re-anchor every day so a DST change cannot drift the clock time.
    const dayStart = startOfDay(day + 2 * HOUR);
    for (const m of minutes) {
      const at = atTime(dayStart, m);
      if (at >= floor && at < to) out.push(at);
    }
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/** How many more doses the units left allow; Infinity when nobody counts. */
export function dosesLeft(med: Med): number {
  if (med.remaining === null) return Infinity;
  return Math.max(0, Math.floor(med.remaining / Math.max(med.unitsPerDose, 0.0001) + 1e-9));
}

/** A log belongs to a slot when it names that slot (a mark from the list or the notification). */
function logFor(logs: readonly DoseLog[], medId: string, at: number): DoseLog | null {
  return logs.find((log) => log.medId === medId && log.slotAt === at) ?? null;
}

/**
 * The plan of [from, to) with what happened to each dose, oldest first. Future doses stop when the units run out (a course of
 * 10 capsules ends after the 10th), counting from `now`.
 */
export function buildSlots(meds: readonly Med[], logs: readonly DoseLog[], from: number, to: number, now: number): Slot[] {
  const out: Slot[] = [];
  for (const med of meds) {
    let budget = dosesLeft(med);
    for (const at of slotTimes(med, from, to)) {
      const log = logFor(logs, med.id, at);
      if (!log && at >= now - 2 * HOUR) {
        // Untaken doses from now on (and the last two hours, still worth taking) each need a unit.
        if (budget <= 0) continue;
        budget -= 1;
      }
      out.push({ medId: med.id, personId: med.personId, at, log });
    }
  }
  return out.sort((a, b) => a.at - b.at || a.medId.localeCompare(b.medId));
}

export type SlotState = 'taken' | 'skipped' | 'due' | 'late' | 'missed' | 'upcoming';

/** Due from 30 minutes before to 1 hour after; late up to 4 hours after; missed after that. */
export function slotState(slot: Slot, now: number): SlotState {
  if (slot.log) return slot.log.status;
  const delta = now - slot.at;
  if (delta < -30 * MIN) return 'upcoming';
  if (delta <= HOUR) return 'due';
  if (delta <= 4 * HOUR) return 'late';
  return 'missed';
}

/** What to take now: doses due or late, not yet marked. */
export function dueNow(slots: readonly Slot[], now: number): Slot[] {
  return slots.filter((slot) => {
    const state = slotState(slot, now);
    return state === 'due' || state === 'late';
  });
}

/** The next planned time after now that nobody has marked, or null. */
export function nextSlot(slots: readonly Slot[], now: number): Slot | null {
  return slots.find((slot) => !slot.log && slot.at > now + 30 * MIN) ?? null;
}

/** Doses at the same minute for the same person: one notification ("Mama: Dexketoprofen + Disflatyl"). */
export interface SlotGroup {
  at: number;
  personId: string;
  medIds: string[];
}

export function groupSlots(slots: readonly Slot[]): SlotGroup[] {
  const map = new Map<string, SlotGroup>();
  for (const slot of slots) {
    const key = `${slot.at}|${slot.personId}`;
    const group = map.get(key);
    if (group) group.medIds.push(slot.medId);
    else map.set(key, { at: slot.at, personId: slot.personId, medIds: [slot.medId] });
  }
  return [...map.values()].sort((a, b) => a.at - b.at);
}

/** The last time this medicine was taken, or null. */
export function lastTaken(logs: readonly DoseLog[], medId: string): number | null {
  let best: number | null = null;
  for (const log of logs) if (log.medId === medId && log.status === 'taken' && (best === null || log.at > best)) best = log.at;
  return best;
}

/**
 * When the next dose may be taken, from the last one and the label's interval (an as-needed painkiller "3 x sehari" = not sooner
 * than 8 hours apart). Null when it was never taken.
 */
export function earliestNext(med: Med, logs: readonly DoseLog[]): number | null {
  const last = lastTaken(logs, med.id);
  return last === null ? null : last + intervalHours(med.timesPerDay) * HOUR;
}

/**
 * Shifts a medicine's whole plan so its next dose comes one interval after the last time it was really taken: "she took it at 16:00,
 * so the next ones are 00:00, 08:00, 16:00". Keeps the count a day.
 */
export function timesFromLastDose(timesPerDay: number, lastTakenAt: number): string[] {
  const d = new Date(lastTakenAt);
  return evenTimes(timesPerDay, formatTime(d.getHours() * 60 + d.getMinutes()));
}
