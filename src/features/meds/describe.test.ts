import { describe, expect, test } from 'bun:test';
import type { TFunction } from 'i18next';

import { medTags } from './describe';
import type { Med } from './types';

const t = ((key: string, o?: Record<string, unknown>) => (o ? `${key}:${JSON.stringify(o)}` : key)) as unknown as TFunction<'meds'>;
const base = { id: 'm', personId: 'p', name: 'X', purpose: '', dose: '1 kapsul', timesPerDay: 2, times: [], asNeeded: false, asNeededReason: '', food: 'after', chew: false, mustFinish: false, remaining: null, unitsPerDose: 1, alternateWith: null, notes: '', active: true, photoUri: null, createdAt: 0, planHistory: [] } as Med;

describe('medicine tags', () => {
  test('one tag per rule, with the form of the dose', () => {
    const tags = medTags({ ...base, mustFinish: true, asNeeded: true, asNeededReason: 'jika nyeri', chew: true }, t);
    expect(tags.map((x) => [x.key, x.icon, x.tone])).toEqual([
      ['dose', 'pill', 'plain'],
      ['perDay', 'repeat', 'plain'],
      ['food', 'silverware-fork-knife', 'plain'],
      ['chew', 'tooth-outline', 'plain'],
      ['asNeeded', 'hand-heart-outline', 'needed'],
      ['finish', 'check-all', 'finish'],
    ]);
  });

  test('drops get a dropper; a baby takes it after a feed; any time has no food tag', () => {
    expect(medTags({ ...base, dose: '0,3 ml' }, t, { baby: true }).map((x) => x.icon)).toEqual(['eyedropper-variant', 'repeat', 'baby-bottle-outline']);
    expect(medTags({ ...base, food: 'any' }, t).map((x) => x.key)).toEqual(['dose', 'perDay']);
  });
});
