import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { dayOffset, shiftDay } from '@/features/meds/schedule';
import { useLocale } from '@/i18n';
import { spacing, useTheme } from '@/theme';

/** "Hari ini" / "Kemarin" / "Besok", else "Sen, 21 Des". */
export function useDayLabel(): (day: number, today: number) => string {
  const { t } = useTranslation('today');
  const locale = useLocale();
  return (day, today) => {
    const offset = dayOffset(day, today);
    if (offset === 0) return t('day.today');
    if (offset === -1) return t('day.yesterday');
    if (offset === 1) return t('day.tomorrow');
    return new Date(day).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  };
}

/**
 * Prev/next day row (the same control as JoyoRogo's): chevrons around the day's name. On another day a "Hari ini" button under
 * the row jumps back; it sits below so the chevrons never move under a repeating thumb. Days ahead are allowed: tomorrow's doses.
 */
export function DaySwitcher({ day, today, onChange }: { day: number; today: number; onChange: (day: number) => void }) {
  const { t } = useTranslation('today');
  const { colors, radius } = useTheme();
  const label = useDayLabel();
  const isToday = dayOffset(day, today) === 0;
  const arrow = [styles.arrow, { backgroundColor: colors.card }];
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('day.prev')} onPress={() => onChange(shiftDay(day, -1))} style={arrow}>
          <Ionicons name="chevron-back" size={20} color={colors.foreground} />
        </PressableScale>
        <AppText variant="bodyStrong" style={styles.label} numberOfLines={1}>
          {label(day, today)}
        </AppText>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('day.next')} onPress={() => onChange(shiftDay(day, 1))} style={arrow}>
          <Ionicons name="chevron-forward" size={20} color={colors.foreground} />
        </PressableScale>
      </View>
      {isToday ? null : (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('day.backToToday')}
          onPress={() => onChange(shiftDay(today, 0))}
          hitSlop={8}
          style={[styles.today, { backgroundColor: colors.card, borderRadius: radius.input }]}>
          <Ionicons name="today-outline" size={14} color={colors.foreground} />
          <AppText variant="caption">{t('day.today')}</AppText>
        </PressableScale>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.sm },
  row: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  label: { minWidth: 120, textAlign: 'center', fontVariant: ['tabular-nums'] },
  today: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: spacing.md },
});
