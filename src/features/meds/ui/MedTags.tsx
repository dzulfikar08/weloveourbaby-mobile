import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import type { MedTag } from '@/features/meds/describe';
import { radius, spacing, tintColors, useColors } from '@/theme';

/** A medicine's rules as small icon pills that wrap: what stands out (only if needed, finish it) is tinted, the rest is quiet. */
export function MedTags({ tags }: { tags: readonly MedTag[] }) {
  const colors = useColors();
  const scheme = (tone: MedTag['tone']) =>
    tone === 'finish'
      ? { bg: tintColors(colors, 'heart').soft, fg: tintColors(colors, 'heart').text }
      : tone === 'needed'
        ? { bg: tintColors(colors, 'workouts').soft, fg: tintColors(colors, 'workouts').text }
        : { bg: colors.muted, fg: colors.foreground };
  return (
    <View style={styles.wrap}>
      {tags.map((tag) => {
        const { bg, fg } = scheme(tag.tone);
        return (
          <View key={tag.key} style={[styles.tag, { backgroundColor: bg }]}>
            <MaterialCommunityIcons name={tag.icon} size={14} color={fg} accessible={false} />
            <AppText variant="caption" color={fg} numberOfLines={1}>
              {tag.label}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, paddingTop: 2 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
});
