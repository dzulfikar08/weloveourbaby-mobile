import { describe, expect, test } from 'bun:test';

import {
  CHECK_THROTTLE_MS,
  otaPercent,
  otaPhase,
  otaSource,
  shouldCheckOnForeground,
  type OtaSnapshot,
} from './otaPolicy';

const base: OtaSnapshot = {
  enabled: true,
  isChecking: false,
  isDownloading: false,
  isUpdatePending: false,
  hasError: false,
};

describe('otaPhase', () => {
  test('disabled builds report disabled whatever else is set', () => {
    expect(otaPhase({ ...base, enabled: false, isUpdatePending: true })).toBe('disabled');
  });
  test('idle when nothing is going on', () => {
    expect(otaPhase(base)).toBe('idle');
  });
  test('checking and downloading', () => {
    expect(otaPhase({ ...base, isChecking: true })).toBe('checking');
    expect(otaPhase({ ...base, isDownloading: true })).toBe('downloading');
    expect(otaPhase({ ...base, isChecking: true, isDownloading: true })).toBe('downloading');
  });
  test('a pending update wins over a failed re-check', () => {
    expect(otaPhase({ ...base, isUpdatePending: true, hasError: true })).toBe('ready');
  });
  test('error only when nothing better applies', () => {
    expect(otaPhase({ ...base, hasError: true })).toBe('error');
    expect(otaPhase({ ...base, hasError: true, isChecking: true })).toBe('checking');
  });
});

describe('otaSource', () => {
  test('emergency launch beats embedded', () => {
    expect(otaSource(true, true)).toBe('emergency');
  });
  test('embedded vs downloaded', () => {
    expect(otaSource(true, false)).toBe('embedded');
    expect(otaSource(false, false)).toBe('update');
  });
});

describe('otaPercent', () => {
  test('rounds and clamps', () => {
    expect(otaPercent(0.456)).toBe(46);
    expect(otaPercent(2)).toBe(100);
    expect(otaPercent(-1)).toBe(0);
    expect(otaPercent(undefined)).toBeNull();
    expect(otaPercent(Number.NaN)).toBeNull();
  });
});

describe('shouldCheckOnForeground', () => {
  const t0 = 1_000_000;
  test('the first foreground check goes through', () => {
    expect(shouldCheckOnForeground(null, t0)).toBe(true);
  });
  test('throttled inside the window, allowed after it', () => {
    expect(shouldCheckOnForeground(t0, t0 + CHECK_THROTTLE_MS - 1)).toBe(false);
    expect(shouldCheckOnForeground(t0, t0 + CHECK_THROTTLE_MS)).toBe(true);
  });
  test('a clock that moved backwards does not block', () => {
    expect(shouldCheckOnForeground(t0, t0 - 5)).toBe(true);
  });
});
