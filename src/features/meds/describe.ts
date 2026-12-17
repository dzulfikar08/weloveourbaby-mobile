import type { TFunction } from 'i18next';

import { dosesLeft } from './schedule';
import type { Med, Person } from './types';

/** "1 tablet · 3x sehari · sesudah makan · dikunyah". */
export function medRules(med: Med, t: TFunction<'meds'>): string {
  const bits = [med.dose, t('card.perDay', { count: med.timesPerDay })];
  if (med.asNeeded) bits.push(med.asNeededReason ? t('card.onlyIfReason', { reason: med.asNeededReason }) : t('card.onlyIfNeeded'));
  if (med.food !== 'any') bits.push(t(`food.${med.food}`));
  if (med.chew) bits.push(t('card.chew'));
  if (med.mustFinish) bits.push(t('card.mustFinish'));
  return bits.filter(Boolean).join(' · ');
}

/** "9 left, until Mon 21 Dec 20:00" style line, or null when nobody counts. */
export function leftText(med: Med, t: TFunction<'meds'>): string | null {
  if (med.remaining === null) return null;
  const left = dosesLeft(med);
  return left === 0 ? t('card.finished') : t('card.left', { count: Math.round(med.remaining * 100) / 100, doses: left });
}

export function personName(people: readonly Person[], id: string): string {
  return people.find((p) => p.id === id)?.name ?? '?';
}

export function fmtClock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function isSameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}
