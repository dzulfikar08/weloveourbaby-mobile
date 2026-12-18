import * as Updates from 'expo-updates';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { otaPercent, otaPhase, otaSource, shouldCheckOnForeground } from '@/features/updates/otaPolicy';

/** True in a release build that embeds expo-updates; false in dev clients and Expo Go. */
export const OTA_ENABLED = Platform.OS !== 'web' && Updates.isEnabled;

/**
 * Asks the update server for a newer JS bundle and downloads it. The cold-start check is done by expo-updates itself
 * (`checkAutomatically: ON_LOAD`); this is for the manual button and the foreground re-check. A downloaded update
 * waits for the next cold start, or `restartOta()`. A failure leaves the running bundle (and the cached one) alone.
 * Resolves true when a bundle is downloaded and waits for a restart.
 */
export async function checkAndFetchOta(): Promise<boolean> {
  const check = await Updates.checkForUpdateAsync();
  if (!check.isAvailable && !check.isRollBackToEmbedded) return false;
  const fetched = await Updates.fetchUpdateAsync();
  return fetched.isNew || fetched.isRollBackToEmbedded;
}

/** Reloads into the downloaded update (or the embedded bundle after a rollback). */
export async function restartOta(): Promise<void> {
  try {
    await Updates.reloadAsync();
  } catch {
    // Reload refused (no pending update, updates disabled): the app just keeps running.
  }
}

let lastCheckAt: number | null = null;

/** OTA state for the settings block and the banner. Shares expo-updates' global state across callers. */
export function useOtaUpdate() {
  const state = Updates.useUpdates();
  const [failed, setFailed] = useState(false);

  const check = useCallback(async () => {
    if (!OTA_ENABLED) return;
    setFailed(false);
    lastCheckAt = Date.now();
    try {
      await checkAndFetchOta();
    } catch {
      setFailed(true);
    }
  }, []);

  const phase = otaPhase({
    enabled: OTA_ENABLED,
    isChecking: state.isChecking,
    isDownloading: state.isDownloading,
    isUpdatePending: state.isUpdatePending,
    hasError: failed || Boolean(state.checkError ?? state.downloadError),
  });
  const running = state.currentlyRunning;

  return {
    phase,
    percent: otaPercent(state.downloadProgress),
    source: otaSource(running.isEmbeddedLaunch, running.isEmergencyLaunch),
    updateId: running.updateId ?? null,
    createdAt: running.createdAt ?? null,
    runtimeVersion: running.runtimeVersion ?? null,
    channel: running.channel ?? null,
    check,
    restart: restartOta,
  };
}

/**
 * Re-checks when the app returns to the foreground, at most every 6 hours, so a phone that is never cold-started still
 * gets fixes. Mounted once, by `UpdateBanner`. Does nothing in dev clients and Expo Go.
 */
export function useOtaForegroundCheck(check: () => Promise<void>): void {
  useEffect(() => {
    if (!OTA_ENABLED) return;
    // The cold start's own ON_LOAD check counts as the first one.
    lastCheckAt = Date.now();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && shouldCheckOnForeground(lastCheckAt, Date.now())) void check();
    });
    return () => sub.remove();
  }, [check]);
}
