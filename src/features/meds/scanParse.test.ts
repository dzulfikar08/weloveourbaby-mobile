import { describe, expect, mock, test } from 'bun:test';

// scan.ts pulls in the provider call and expo-crypto; only the pure parts are tested here.
mock.module('expo-crypto', () => ({ randomUUID: () => 'id-1' }));
mock.module('@/features/ai/call', () => ({
  callModel: async () => ({ text: '' }),
  extractJson: (text: string) => {
    const s = text.indexOf('{');
    return JSON.parse(text.slice(s, text.lastIndexOf('}') + 1));
  },
}));

const { parseScan, scannedToMed } = await import('./scan');

describe('label scan', () => {
  test('a Cefadroxil label: 2 a day, after food, finish the course, 10 capsules, for the mother', () => {
    const raw = {
      meds: [
        {
          patient: 'mother',
          name: 'CEFADROXIL 500 MG KAPS',
          purpose: 'antibiotik',
          dose: '1 kapsul',
          unitsPerDose: 1,
          timesPerDay: 2,
          asNeeded: false,
          food: 'after',
          mustFinish: true,
          quantity: 10,
        },
      ],
    };
    const [s] = parseScan(raw);
    expect(s).toMatchObject({ patient: 'mother', timesPerDay: 2, mustFinish: true, quantity: 10, food: 'after', unclear: false });
    const med = scannedToMed(s, [{ id: 'mom', name: 'Mama', kind: 'mother', birthDate: null }, { id: 'bb', name: 'Bayi', kind: 'baby', birthDate: null }], null);
    expect(med.personId).toBe('mom');
    expect(med.times).toEqual(['08:00', '20:00']);
    expect(med.remaining).toBe(10);
  });

  test('a blurry label with no name is unclear', () => {
    const [s] = parseScan({ meds: [{ patient: 'unknown', name: '', timesPerDay: 3 }] });
    expect(s.unclear).toBe(true);
  });

  test('junk gives nothing', () => {
    expect(parseScan(null)).toEqual([]);
    expect(parseScan({ meds: 'x' })).toEqual([]);
  });
});
