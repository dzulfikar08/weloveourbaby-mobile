import { describe, expect, test } from 'bun:test';

import { alternateTimes, buildSlots, dayOffset, dueNow, focusSlots, defaultGivenClock, evenTimes, givenAtFromClock, groupSlots, nextSlot, normalizeTimes, shiftAfterLateDose, slotState, shiftDay, slotTimes, timesFromLastDose, withTimes } from './schedule';
import type { DoseLog, Med } from './types';

const at = (iso: string) => new Date(iso).getTime();

function med(over: Partial<Med>): Med {
  return {
    id: 'm',
    personId: 'mom',
    name: 'Med',
    purpose: '',
    dose: '1 tablet',
    timesPerDay: 3,
    times: [],
    asNeeded: false,
    asNeededReason: '',
    food: 'after',
    chew: false,
    mustFinish: false,
    remaining: null,
    unitsPerDose: 1,
    alternateWith: null,
    notes: '',
    active: true,
    photoUri: null,
    createdAt: at('2026-12-15T00:00:00'),
    planHistory: [],
    ...over,
  };
}

describe('times', () => {
  test('3 a day from the last dose at 16:00 = 00:00, 08:00, 16:00', () => {
    expect(timesFromLastDose(3, at('2026-12-17T16:00:00'))).toEqual(['00:00', '08:00', '16:00']);
  });

  test('paracetamol taken in turns with dexketoprofen sits halfway: 04:00, 12:00, 20:00', () => {
    expect(alternateTimes(['00:00', '08:00', '16:00'], 3)).toEqual(['04:00', '12:00', '20:00']);
  });

  test('2 a day from 08:00 = 08:00 and 20:00', () => {
    expect(evenTimes(2, '08:00')).toEqual(['08:00', '20:00']);
  });

  test('normalize drops junk and sorts', () => {
    expect(normalizeTimes(['20:00', 'x', '8:05', '25:00', '20:00'])).toEqual(['08:05', '20:00']);
  });
});

describe('slots', () => {
  const dexketo = med({ id: 'dex', times: ['00:00', '08:00', '16:00'] });
  const cefa = med({ id: 'cefa', timesPerDay: 2, times: ['08:00', '20:00'], remaining: 9, mustFinish: true });

  test('a counted course stops when the capsules run out', () => {
    // 21:30: tonight's 20:00 capsule is late but still to take, so it uses one of the 9.
    const now = at('2026-12-17T21:30:00');
    const slots = buildSlots([cefa], [], at('2026-12-17T12:00:00'), now + 10 * 86_400_000, now);
    expect(slots).toHaveLength(9);
    expect(new Date(slots.at(-1)!.at).toString()).toContain('Dec 21 2026 20:00');
  });

  test('due, late, missed and upcoming', () => {
    const slots = buildSlots([dexketo], [], at('2026-12-17T00:00:00'), at('2026-12-18T00:00:00'), at('2026-12-17T16:20:00'));
    const now = at('2026-12-17T16:20:00');
    expect(slots.map((s) => slotState(s, now))).toEqual(['missed', 'missed', 'due']);
    expect(dueNow(slots, now).map((s) => s.medId)).toEqual(['dex']);
  });

  test('a marked dose is not due and the next one is offered', () => {
    const log: DoseLog = { id: 'l', medId: 'dex', slotAt: at('2026-12-17T16:00:00'), at: at('2026-12-17T16:05:00'), status: 'taken' };
    const now = at('2026-12-17T16:20:00');
    const slots = buildSlots([dexketo], [log], at('2026-12-17T00:00:00'), at('2026-12-19T00:00:00'), now);
    expect(dueNow(slots, now)).toHaveLength(0);
    expect(new Date(nextSlot(slots, now)!.at).getHours()).toBe(0);
  });

  test('same minute, same person = one reminder', () => {
    const disflatyl = med({ id: 'dis', times: ['00:00', '08:00', '16:00'] });
    const now = at('2026-12-17T21:00:00');
    const groups = groupSlots(buildSlots([dexketo, disflatyl], [], now, at('2026-12-18T01:00:00'), now));
    expect(groups).toHaveLength(1);
    expect(groups[0].medIds.sort()).toEqual(['dex', 'dis']);
  });
});

describe('moving the plan after a late dose', () => {
  const nystatin = med({ id: 'nys', personId: 'baby', times: ['06:00', '14:00', '22:00'] });

  test('Nystatin due 06:00, given 11:00: next 19:00 and 03:00, and 06:00 stays in the past as it was', () => {
    const [moved] = shiftAfterLateDose([nystatin], 'nys', at('2026-12-18T11:00:00'));
    expect(moved.times).toEqual(['03:00', '11:00', '19:00']);
    const day = slotTimes(moved, at('2026-12-18T00:00:00'), at('2026-12-19T12:00:00')).map((ms) => new Date(ms).toTimeString().slice(0, 5));
    // 06:00 (old plan, before the move), then 19:00 today, 03:00 and 11:00 tomorrow; no second 11:00 today.
    expect(day).toEqual(['06:00', '19:00', '03:00', '11:00']);
  });

  test('a late 14:00 given at 15:32 keeps the marked 14:00 dose and rounds the new plan to 15:30', () => {
    const [moved] = shiftAfterLateDose([nystatin], 'nys', at('2026-12-18T15:32:00'));
    expect(moved.times).toEqual(['07:30', '15:30', '23:30']);
    const logs: DoseLog[] = [{ id: 'l', medId: 'nys', slotAt: at('2026-12-18T14:00:00'), at: at('2026-12-18T15:32:00'), status: 'taken' }];
    const slots = buildSlots([moved], logs, at('2026-12-18T12:00:00'), at('2026-12-19T00:00:00'), at('2026-12-18T15:33:00'));
    expect(slots.map((s) => [new Date(s.at).toTimeString().slice(0, 5), s.log?.status ?? null])).toEqual([
      ['14:00', 'taken'],
      ['23:30', null],
    ]);
  });

  test('paracetamol alternating with dexketoprofen moves with it', () => {
    const dex = med({ id: 'dex', times: ['00:00', '08:00', '16:00'] });
    const para = med({ id: 'para', times: ['04:00', '12:00', '20:00'], asNeeded: true, alternateWith: 'dex' });
    const moved = shiftAfterLateDose([dex, para], 'dex', at('2026-12-18T10:00:00'));
    expect(moved.map((m) => [m.id, m.times])).toEqual([
      ['dex', ['02:00', '10:00', '18:00']],
      ['para', ['06:00', '14:00', '22:00']],
    ]);
  });

  test('an as-needed medicine never moves the plan', () => {
    expect(shiftAfterLateDose([med({ id: 'p', times: ['04:00'], asNeeded: true })], 'p', at('2026-12-18T09:00:00'))).toEqual([]);
  });

  test('editing the times keeps yesterday where it was', () => {
    const edited = withTimes(nystatin, ['07:00', '15:00', '23:00'], at('2026-12-18T12:00:00'));
    const yesterday = slotTimes(edited, at('2026-12-17T00:00:00'), at('2026-12-18T00:00:00')).map((ms) => new Date(ms).getHours());
    const tomorrow = slotTimes(edited, at('2026-12-19T00:00:00'), at('2026-12-20T00:00:00')).map((ms) => new Date(ms).getHours());
    expect(yesterday).toEqual([6, 14, 22]);
    expect(tomorrow).toEqual([7, 15, 23]);
  });
});

describe('what Today shows first', () => {
  const cef = med({ id: 'cef', times: ['08:00', '20:00'], timesPerDay: 2 });
  const para = med({ id: 'para', times: ['04:00', '12:00', '20:00'], asNeeded: true });
  const nys = med({ id: 'nys', personId: 'baby', times: ['06:00', '14:00', '22:00'] });
  const meds = [cef, para, nys];
  const logs: DoseLog[] = [{ id: 'l', medId: 'cef', slotAt: at('2026-12-18T08:00:00'), at: at('2026-12-18T08:00:00'), status: 'taken' }];
  const slots = (now: number) => buildSlots(meds, logs, at('2026-12-18T00:00:00'), at('2026-12-19T12:00:00'), now);

  test('a dose missed a few hours ago comes first, then the next dose with its as-needed companion', () => {
    const now = at('2026-12-18T16:30:00');
    const { recent, next } = focusSlots(slots(now), meds, now);
    expect(recent.map((s) => s.medId)).toEqual(['nys']);
    expect(next.map((s) => s.medId).sort()).toEqual(['cef', 'para']);
    expect(next[0].at).toBe(at('2026-12-18T20:00:00'));
  });

  test('long-missed doses and lone as-needed doses are not shown', () => {
    const now = at('2026-12-18T21:10:00');
    const { recent, next } = focusSlots(slots(now), meds, now);
    // 14:00 Nystatin is 7 hours ago; 20:00 Cefadroxil is still recent; 12:00/20:00 paracetamol is as-needed.
    expect(recent.map((s) => s.medId)).toEqual(['cef']);
    expect(next.map((s) => s.medId)).toEqual(['nys']);
  });

  test('next looks past midnight', () => {
    const now = at('2026-12-18T22:40:00');
    const { next } = focusSlots(slots(now), meds, now);
    expect(next.map((s) => [s.medId, s.at])).toEqual([['nys', at('2026-12-19T06:00:00')]]);
  });

  test('day steps and labels', () => {
    const today = at('2026-12-18T16:30:00');
    expect(shiftDay(today, 1)).toBe(at('2026-12-19T00:00:00'));
    expect(shiftDay(today, -1)).toBe(at('2026-12-17T00:00:00'));
    expect(dayOffset(at('2026-12-19T03:00:00'), today)).toBe(1);
    expect(dayOffset(at('2026-12-17T23:00:00'), today)).toBe(-1);
  });
});

describe('time given', () => {
  test('a time after now is yesterday; an old dose stays near its plan', () => {
    const now = at('2026-12-19T00:10:00');
    expect(givenAtFromClock('21:30', at('2026-12-18T22:00:00'), now)).toBe(at('2026-12-18T21:30:00'));
    expect(givenAtFromClock('00:05', at('2026-12-18T22:00:00'), now)).toBe(at('2026-12-19T00:05:00'));
    expect(givenAtFromClock('08:20', at('2026-12-17T08:00:00'), now)).toBe(at('2026-12-17T08:20:00'));
    expect(givenAtFromClock('23:50', at('2026-12-17T00:00:00'), now)).toBe(at('2026-12-16T23:50:00'));
    expect(givenAtFromClock('nope', at('2026-12-18T22:00:00'), now)).toBeNull();
  });

  test('starts at now for a recent dose, at the plan for an old one', () => {
    const now = at('2026-12-18T16:09:00');
    expect(defaultGivenClock(at('2026-12-18T16:00:00'), now)).toBe('16:09');
    expect(defaultGivenClock(at('2026-12-17T08:00:00'), now)).toBe('08:00');
  });
});
