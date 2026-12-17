import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { formatTime, parseTime } from '@/features/meds/schedule';
import { fontSize, spacing, useTheme } from '@/theme';

/** One "HH:MM" with buttons for 30 minutes earlier and later, and a remove button. */
export function TimeField({ value, onChange, onRemove }: { value: string; onChange: (v: string) => void; onRemove?: () => void }) {
  const { t } = useTranslation('meds');
  const { colors, radius, fonts } = useTheme();
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  // A new value from outside (the +/- buttons, a re-plan) replaces what is typed.
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const shift = (delta: number) => onChange(formatTime((parseTime(value) ?? 480) + delta));
  const commit = () => {
    const clean = text.replace('.', ':');
    const m = parseTime(/^\d{1,2}$/.test(clean) ? `${clean}:00` : clean);
    if (m === null) setText(value);
    else onChange(formatTime(m));
  };
  return (
    <View style={[styles.box, { backgroundColor: colors.muted, borderRadius: radius.input }]}>
      <Step icon="remove" label={t('edit.earlier')} onPress={() => shift(-30)} />
      <TextInput
        value={text}
        onChangeText={setText}
        onEndEditing={commit}
        onBlur={commit}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        accessibilityLabel={t('edit.time')}
        style={[styles.input, { color: colors.foreground, fontFamily: fonts.bold }]}
      />
      <Step icon="add" label={t('edit.later')} onPress={() => shift(30)} />
      {onRemove ? <Step icon="close" label={t('edit.removeTime')} onPress={onRemove} /> : null}
    </View>
  );
}

function Step({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.step}>
      <Ionicons name={icon} size={20} color={colors.foreground} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xs, minHeight: 48 },
  input: { flex: 1, textAlign: 'center', fontSize: fontSize.lg, padding: 0 },
  step: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
