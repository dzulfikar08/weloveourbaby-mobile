import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { api } from '@/features/auth/api';
import { notificationsAllowed } from '@/features/meds/notifications';

const TOKEN_KEY = 'wlob.pushToken';

/** The EAS project the Expo push token belongs to; null in a build without one (no push, reminders still work). */
function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

/**
 * Hands this phone's Expo push token to the server, so a dose marked on the partner's phone shows up here. Only when
 * notifications are already allowed (the first saved medicine asks); quiet on any failure.
 */
export async function registerPush(): Promise<void> {
  const id = projectId();
  if (!id || !(await notificationsAllowed())) return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  await api('PUT', '/api/push-tokens', { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

/** Before signing out: this phone stops hearing the family. */
export async function unregisterPush(): Promise<void> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (!token) return;
  await api('DELETE', '/api/push-tokens', { token }).catch(() => undefined);
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

/** A push from the server means the family changed: sync now rather than at the next minute. */
export function onFamilyPush(listener: () => void): () => void {
  const sub = Notifications.addNotificationReceivedListener((n) => {
    const data = n.request.content.data as { type?: unknown } | undefined;
    if (data?.type === 'wlob-sync') listener();
  });
  return () => sub.remove();
}
