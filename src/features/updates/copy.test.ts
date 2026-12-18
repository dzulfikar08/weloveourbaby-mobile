import { describe, expect, test } from 'bun:test';

import { fill, UPDATE_COPY } from './copy';

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

describe('update copy', () => {
  test('both languages carry the same placeholders for every line', () => {
    const flat = (c: object): [string, string][] =>
      Object.entries(c).flatMap(([k, v]) =>
        typeof v === 'string' ? [[k, v] as [string, string]] : flat(v as object).map(([a, b]) => [`${k}.${a}`, b] as [string, string]),
      );
    const id = new Map(flat(UPDATE_COPY.id));
    for (const [key, en] of flat(UPDATE_COPY.en)) {
      expect(id.has(key)).toBe(true);
      expect(placeholders(en)).toBe(placeholders(id.get(key) ?? ''));
    }
  });
  test('fill replaces named values and blanks unknown ones', () => {
    expect(fill('Update {id} ({date})', { id: 'abcd1234', date: '2026-12-18' })).toBe('Update abcd1234 (2026-12-18)');
    expect(fill('x {missing}', {})).toBe('x ');
  });
});
