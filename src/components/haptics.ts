import * as Haptics from 'expo-haptics';

/**
 * Short physical feedback for a tap that changes something. Fire and forget: a device or platform without a haptic engine rejects,
 * and that must never reach the user.
 */
const quiet = (run: Promise<void>): void => {
  run.catch(() => {});
};

export const haptic = {
  /** A light tick: a choice that is not a result (a dose skipped). */
  tap: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** The action worked (a dose taken, a medicine saved). */
  success: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something was thrown away. */
  warning: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
