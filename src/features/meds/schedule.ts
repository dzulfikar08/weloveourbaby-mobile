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

/** The clock times in effect at `at`: the earlier plan that was still running then, or the current one. */
export function timesAt(med: Med, at: number): readonly string[] {
  for (const change of med.planHistory) if (at < change.until) return change.times;
  return med.times;
}

/** Every planned time of one medicine in [from, to). Inactive medicines have none. */
export function slotTimes(med: Med, from: number, to: number): number[] {
  if (!med.active) return [];
  const plans = [...med.planHistory.map((c) => c.times), med.times];
  const minutes = [...new Set(plans.flat().map(parseTime).filter((m): m is number => m !== null))];
  if (minutes.length === 0) return [];
  const out: number[] = [];
  // Never before the medicine was added: no "missed" doses from before it existed.
  const floor = Math.max(from, med.createdAt - 30 * MIN);
  for (let day = startOfDay(floor); day < to; day += DAY) {
    // Re-anchor every day so a DST change cannot drift the clock time.
    const dayStart = startOfDay(day + 2 * HOUR);
    for (const m of minutes) {
      const at = atTime(dayStart, m);
      if (at < floor || at >= to) continue;
      // Each dose time belongs to the plan that was running at that moment.
      if (timesAt(med, at).some((t) => parseTime(t) === m)) out.push(at);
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

/** Plan changes older than this are dropped: the app never shows history that far back. */
const HISTORY_KEEP = 30 * DAY;

/**
 * The medicine with new clock times from `since` on, keeping the old ones for the doses before it. Used for every edit of the
 * times, so moving a plan never rewrites what already happened.
 */
export function withTimes(med: Med, times: readonly string[], since: number): Med {
  const next = normalizeTimes(times);
  const same = next.length === med.times.length && next.every((t, i) => t === med.times[i]);
  if (same) return med;
  const kept = med.planHistory.filter((c) => c.until > since - HISTORY_KEEP && c.until < since);
  // A plan that never ran (changed twice within a minute) leaves no trace.
  const history = med.times.length > 0 ? [...kept, { until: since, times: [...med.times] }] : kept;
  return { ...med, times: next, planHistory: history };
}

/** A dose this late (or later) is worth moving the plan for. */
export const SHIFT_AFTER = HOUR;

/**
 * Moves the plan so the rest of the doses keep their spacing from a dose taken late: Nystatin due 06:00, given 11:00, so the next
 * ones are 19:00 and 03:00 instead of 14:00 and 22:00. Medicines that alternate with this one ("gantian") move with it so they stay
 * halfway between. Returns only the medicines that changed. The new plan starts just after the late dose, so that dose's own slot
 * (already marked) is not planned again.
 */
export function shiftAfterLateDose(meds: readonly Med[], medId: string, takenAt: number): Med[] {
  const med = meds.find((m) => m.id === medId);
  if (!med || med.asNeeded || med.times.length === 0) return [];
  const d = new Date(takenAt);
  const clock = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5;
  const since = Math.max(takenAt, atTime(startOfDay(takenAt), clock)) + MIN;
  const moved = withTimes(med, evenTimes(med.times.length, formatTime(clock)), since);
  if (moved === med) return [];
  const out = [moved];
  for (const other of meds) {
    if (other.id === med.id || other.alternateWith !== med.id || !other.active) continue;
    const times = alternateTimes(moved.times, other.times.length || other.timesPerDay);
    const shifted = withTimes(other, times, since);
    if (shifted !== other) out.push(shifted);
  }
  return out;
}

/** The planned dose closest after `at` in a list of slots for one medicine, used to describe the new plan ("next 19:00"). */
export function upcomingTimes(med: Med, after: number, count: number): number[] {
  return slotTimes(med, after, after + 2 * DAY).slice(0, count);
}

/** An unmarked dose this recent still shows at the top: older than this it is history, not something to act on. */
export const RECENT_WINDOW = 6 * HOUR;

/**
 * What the top of Today shows, so it is never empty while medicines are planned: doses missed in the last few hours (nobody opens
 * the app exactly at 20:00), then the next planned dose with everything given at the same minute to the same person. As-needed
 * doses never count as missed and never stand alone as "next"; they come along when they share the next dose's time.
 */
export function focusSlots(slots: readonly Slot[], meds: readonly Med[], now: number): { recent: Slot[]; next: Slot[] } {
  const asNeeded = new Set(meds.filter((m) => m.asNeeded).map((m) => m.id));
  const open = slots.filter((s) => !s.log);
  const recent = open.filter((s) => !asNeeded.has(s.medId) && s.at >= now - RECENT_WINDOW && s.at <= now + 30 * MIN);
  const first = open.find((s) => !asNeeded.has(s.medId) && s.at > now + 30 * MIN);
  const next = first ? open.filter((s) => s.at === first.at && s.personId === first.personId) : [];
  return { recent, next };
}

/** -1, 0, 1 for yesterday, today, tomorrow; otherwise the whole days between the two local dates. */
export function dayOffset(day: number, today: number): number {
  return Math.round((startOfDay(day) - startOfDay(today)) / DAY);
}

/** The start of the local day `days` after the one holding `ms` (DST-safe: steps from noon). */
export function shiftDay(ms: number, days: number): number {
  return startOfDay(startOfDay(ms) + 12 * HOUR + days * DAY);
}

/**
 * The moment a dose was given, from the clock time picked for it. For a dose of the last half day the time is the latest one not
 * after now ("21:30" picked at 00:10 is last night); for an older dose it is the one closest to its planned time.
 */
export function givenAtFromClock(clock: string, slotAt: number, now: number): number | null {
  const minutes = parseTime(clock);
  if (minutes === null) return null;
  const recent = Math.abs(now - slotAt) < DAY / 2;
  const ref = recent ? now : slotAt;
  const at = atTime(startOfDay(ref), minutes);
  if (recent) return at > now + 5 * MIN ? atTime(shiftDay(at, -1), minutes) : at;
  if (at < slotAt - DAY / 2) return atTime(shiftDay(at, 1), minutes);
  if (at > slotAt + DAY / 2) return atTime(shiftDay(at, -1), minutes);
  return at;
}

/** The clock time the "time given" picker starts at: now for a dose of the last half day, else the planned time. */
export function defaultGivenClock(slotAt: number, now: number): string {
  const d = new Date(Math.abs(now - slotAt) < DAY / 2 ? now : slotAt);
  return formatTime(d.getHours() * 60 + d.getMinutes());
}
