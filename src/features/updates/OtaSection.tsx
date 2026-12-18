import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { fill, useUpdateCopy } from '@/features/updates/copy';
import { OTA_ENABLED, useOtaUpdate } from '@/features/updates/useOtaUpdate';
import { spacing, useTheme } from '@/theme';

/**
 * Settings block for over-the-air JS updates (docs/ota.md): which bundle runs, whether a newer one is downloading or
 * waits for a restart, and a manual check. Renders nothing in dev clients and Expo Go, where OTA is off.
 */
export function OtaSection() {
  const copy = useUpdateCopy();
  const { colors, radius } = useTheme();
  const ota = useOtaUpdate();
  if (!OTA_ENABLED) return null;

  const busy = ota.phase === 'checking' || ota.phase === 'downloading';
  const running =
    ota.source === 'update' && ota.updateId
      ? fill(copy.runningUpdate, {
          id: ota.updateId.slice(0, 8),
          date: ota.createdAt ? ota.createdAt.toISOString().slice(0, 10) : '',
        })
      : ota.source === 'emergency'
        ? copy.runningEmergency
        : copy.runningEmbedded;
  const status =
    ota.phase === 'downloading' && ota.percent !== null
      ? fill(copy.downloadingPercent, { percent: ota.percent })
      : copy.status[ota.phase];
  const rows: [string, string | null][] = [
    [copy.labelStatus, status],
    [copy.labelRunning, running],
    [copy.labelChannel, ota.channel],
    [copy.labelRuntime, ota.runtimeVersion ? ota.runtimeVersion.slice(0, 8) : null],
  ];

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.hairline, borderRadius: radius.card }]}>
      <AppText variant="bodyStrong">{copy.title}</AppText>
      {rows.map(([label, value]) =>
        value ? (
          <View key={label} style={styles.pair}>
            <AppText variant="caption" muted>
              {label}
            </AppText>
            <AppText variant="body">{value}</AppText>
          </View>
        ) : null,
      )}
      <View style={styles.actions}>
        {ota.phase === 'ready' ? <Button label={copy.restart} variant="primary" onPress={() => void ota.restart()} /> : null}
        <Button
          label={busy ? copy.checking : copy.check}
          onPress={() => void ota.check()}
          loading={busy}
          disabled={busy}
        />
      </View>
      <AppText variant="caption" muted>
        {copy.hint}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  pair: { gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
