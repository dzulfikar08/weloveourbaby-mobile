import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { t } from '@/i18n';

import { buildSlots, groupSlots, type SlotGroup } from './schedule';
import type { DoseLog, Med, Person } from './types';

const HOUR = 3_600_000;
/** iOS keeps at most 64 pending local notifications; stay under it. */
const MAX_PENDING = 60;
/** Plan this far ahead; the app re-plans every time it opens and after every change. */
const HORIZON = 72 * HOUR;

export const CATEGORY = 'dose';
export const ACTION_TAKEN = 'taken';
export const ACTION_SNOOZE = 'snooze';
const CHANNEL = 'doses';

/** What a reminder carries, so "Sudah diminum" knows which doses to mark. */
export interface DoseNotificationData {
  kind: 'dose';
  at: number;
  medIds: string[];
  [key: string]: unknown;
}

export function isDoseData(value: unknown): value is DoseNotificationData {
  return typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'dose' && Array.isArray((value as { medIds?: unknown }).medIds);
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let setupDone = false;

/** Channel (Android) and the two buttons on a reminder. Safe to call often. */
export async function setupNotifications(): Promise<void> {
  if (setupDone) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: t('settings:notifications.channel'),
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 300, 200, 300],
    });
    // Pushes from the server ("Mama: Dexketoprofen — sudah diminum 08:05, ditandai pasangan").
    await Notifications.setNotificationChannelAsync('family', {
      name: t('settings:notifications.familyChannel'),
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
  }
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: ACTION_TAKEN, buttonTitle: t('today:actions.taken'), options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: t('today:actions.snooze'), options: { opensAppToForeground: false } },
  ]);
  setupDone = true;
}

export async function notificationsAllowed(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  return current.granted || current.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

export async function askNotificationPermission(): Promise<boolean> {
  if (await notificationsAllowed()) return true;
  const asked = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return asked.granted;
}

/** "Mama: Dexketoprofen + Disflatyl", "Bayi: Nystatin". */
export function reminderText(group: SlotGroup, meds: readonly Med[], people: readonly Person[]): { title: string; body: string } {
  const person = people.find((p) => p.id === group.personId);
  const list = group.medIds.map((id) => meds.find((m) => m.id === id)).filter((m): m is Med => !!m);
  const title = `${person?.name ?? ''}: ${list.map((m) => m.name).join(' + ')}`;
  const lines = list.map((m) => {
    const bits = [m.dose];
    if (m.asNeeded) bits.push(m.asNeededReason ? t('meds:card.onlyIfReason', { reason: m.asNeededReason }) : t('meds:card.onlyIfNeeded'));
    if (m.chew) bits.push(t('meds:card.chew'));
    if (m.food !== 'any') bits.push(t(`meds:food.${m.food}`));
    if (m.mustFinish) bits.push(t('meds:card.mustFinish'));
    return `${m.name}: ${bits.filter(Boolean).join(', ')}`;
  });
  return { title, body: lines.join('\n') };
}

/** Cancels every pending reminder and plans the next 72 hours again from the current medicines and marks. */
export async function rescheduleAll(meds: readonly Med[], logs: readonly DoseLog[], people: readonly Person[], now = Date.now()): Promise<number> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!(await notificationsAllowed())) return 0;
  await setupNotifications();
  const slots = buildSlots(meds, logs, now, now + HORIZON, now).filter((s) => !s.log && s.at > now + 30_000);
  const groups = groupSlots(slots).slice(0, MAX_PENDING);
  for (const group of groups) {
    const { title, body } = reminderText(group, meds, people);
    const data: DoseNotificationData = { kind: 'dose', at: group.at, medIds: group.medIds };
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data, categoryIdentifier: CATEGORY, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: group.at, channelId: CHANNEL },
    });
  }
  return groups.length;
}

/** "Nanti 10 menit": the same reminder again in 10 minutes. */
export async function snooze(content: Notifications.NotificationContent): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: { title: content.title ?? '', body: content.body ?? '', data: content.data, categoryIdentifier: CATEGORY, sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 600, channelId: CHANNEL },
  });
}

/** A test reminder in 5 seconds, from Settings. */
export async function testReminder(): Promise<void> {
  await setupNotifications();
  await Notifications.scheduleNotificationAsync({
    content: { title: t('settings:notifications.testTitle'), body: t('settings:notifications.testBody'), sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL },
  });
}
