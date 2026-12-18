import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { TFunction } from 'i18next';
import type { ComponentProps } from 'react';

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

export type TagIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];
/** `needed`: only if needed; `finish`: finish the course; `plain`: the rest. */
export type MedTagTone = 'plain' | 'needed' | 'finish';
export interface MedTag {
  key: string;
  icon: TagIcon;
  label: string;
  tone: MedTagTone;
}

/** The form of one dose, from how the label says it: drops and syrups get a dropper, the rest a pill. */
function doseIcon(dose: string): TagIcon {
  if (/tetes|drop|\bml\b|sirup|syrup|suspensi/i.test(dose)) return 'eyedropper-variant';
  if (/sendok|spoon|cth/i.test(dose)) return 'spoon-sugar';
  return 'pill';
}

/** The label's rules as short tags with icons ("1 kapsul", "2x sehari", "sesudah makan", "habiskan"). For a baby, after food is after a feed. */
export function medTags(med: Med, t: TFunction<'meds'>, opts: { baby?: boolean } = {}): MedTag[] {
  const tags: MedTag[] = [];
  if (med.dose) tags.push({ key: 'dose', icon: doseIcon(med.dose), label: med.dose, tone: 'plain' });
  tags.push({ key: 'perDay', icon: 'repeat', label: t('card.perDay', { count: med.timesPerDay }), tone: 'plain' });
  if (med.food !== 'any') {
    const feed = opts.baby && med.food === 'after';
    tags.push({ key: 'food', icon: feed ? 'baby-bottle-outline' : 'silverware-fork-knife', label: feed ? t('card.afterFeed') : t(`food.${med.food}`), tone: 'plain' });
  }
  if (med.chew) tags.push({ key: 'chew', icon: 'tooth-outline', label: t('card.chew'), tone: 'plain' });
  if (med.asNeeded)
    tags.push({ key: 'asNeeded', icon: 'hand-heart-outline', label: med.asNeededReason ? t('card.onlyIfReason', { reason: med.asNeededReason }) : t('card.onlyIfNeeded'), tone: 'needed' });
  if (med.mustFinish) tags.push({ key: 'finish', icon: 'check-all', label: t('card.mustFinish'), tone: 'finish' });
  return tags;
}

/** True when the person is the baby. */
export function isBaby(people: readonly Person[], id: string): boolean {
  return people.find((p) => p.id === id)?.kind === 'baby';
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
