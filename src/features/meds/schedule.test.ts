import { describe, expect, test } from 'bun:test';

import { alternateTimes, buildSlots, dueNow, evenTimes, groupSlots, nextSlot, normalizeTimes, slotState, timesFromLastDose } from './schedule';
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
