import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { useUpdateCopy } from '@/features/updates/copy';
import { OTA_ENABLED, useOtaForegroundCheck, useOtaUpdate } from '@/features/updates/useOtaUpdate';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { spacing, useTheme } from '@/theme';

/**
 * Over-the-air update banner (expo-updates, docs/ota.md): "Update ready, restart" once a JS update is downloaded.
 * Also owns the foreground re-check. Mount once, inside the providers (theme, safe area), above the screens.
 * Renders nothing in dev clients, Expo Go, or while there is nothing to offer.
 */
export function UpdateBanner() {
  const ota = useOtaUpdate();
  useOtaForegroundCheck(ota.check);
  const [dismissed, setDismissed] = useState(false);

  if (!OTA_ENABLED || ota.phase !== 'ready' || dismissed) return null;
  return <ReadyCard onRestart={() => void ota.restart()} onLater={() => setDismissed(true)} />;
}

function ReadyCard({ onRestart, onLater }: { onRestart: () => void; onLater: () => void }) {
  const copy = useUpdateCopy();
  const { colors, radius: radii } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [enter] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: reduced ? 0 : 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enter, reduced]);

  return (
    <View pointerEvents="box-none" style={[styles.anchor, { paddingTop: insets.top + spacing.sm }]}>
      <Animated.View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: colors.hairline,
            borderRadius: radii.tile,
            opacity: enter,
            transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }],
          },
        ]}>
        <View style={styles.row}>
          <View style={[styles.chip, { backgroundColor: colors.stepsSoft }]}>
            <Ionicons name="refresh-circle" size={22} color={colors.stepsText} />
          </View>
          <View style={styles.texts}>
            <AppText variant="bodyStrong" numberOfLines={1}>
              {copy.readyTitle}
            </AppText>
            <AppText variant="caption" muted numberOfLines={2}>
              {copy.readyBody}
            </AppText>
          </View>
        </View>
        <View style={styles.actions}>
          <Button label={copy.later} variant="ghost" onPress={onLater} />
          <Button label={copy.restart} variant="primary" onPress={onRestart} />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 90, elevation: 90, paddingHorizontal: spacing.lg },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    gap: spacing.md,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  chip: { width: 40, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
});
