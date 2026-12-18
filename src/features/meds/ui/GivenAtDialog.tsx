import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { defaultGivenClock, formatTime, givenAtFromClock } from '@/features/meds/schedule';
import { overlay, spacing, useTheme } from '@/theme';

import { TimeField } from './TimeField';

export interface GivenAtRequest {
  /** What is being marked, for the title line ("Mama: Dexketoprofen + Disflatyl"). */
  label: string;
  /** The planned time of the dose(s). */
  slotAt: number;
}

/** Picks the time a dose was given, starting at now; quick chips for "a moment ago". Pure JS, so it ships over the air. */
export function GivenAtDialog({
  request,
  now,
  onSave,
  onCancel,
}: {
  request: GivenAtRequest | null;
  now: number;
  onSave: (at: number) => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={request !== null} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      {request ? <Body key={`${request.label}|${request.slotAt}`} request={request} now={now} onSave={onSave} onCancel={onCancel} /> : null}
    </Modal>
  );
}

function Body({ request, now, onSave, onCancel }: { request: GivenAtRequest; now: number; onSave: (at: number) => void; onCancel: () => void }) {
  const { t } = useTranslation('today');
  const { t: tc } = useTranslation('common');
  const { colors, radius } = useTheme();
  const [clock, setClock] = useState(() => defaultGivenClock(request.slotAt, now));
  const nowClock = defaultGivenClock(now, now);
  const ago = (minutes: number) => {
    const d = new Date(now - minutes * 60_000);
    return formatTime(d.getHours() * 60 + d.getMinutes());
  };
  const recent = Math.abs(now - request.slotAt) < 12 * 3_600_000;
  const chips = recent
    ? [
        { label: t('given.now'), value: nowClock },
        { label: t('given.ago', { n: 15 }), value: ago(15) },
        { label: t('given.ago', { n: 30 }), value: ago(30) },
        { label: t('given.hourAgo'), value: ago(60) },
      ]
    : [];
  const save = () => {
    const at = givenAtFromClock(clock, request.slotAt, Date.now());
    if (at !== null) onSave(at);
  };
  return (
    <Pressable style={styles.scrim} onPress={onCancel} accessibilityLabel={tc('actions.cancel')}>
      <Pressable
        accessibilityViewIsModal
        style={[styles.card, { backgroundColor: colors.card, borderColor: colors.hairline, borderRadius: radius.card }]}
        onPress={() => {}}>
        <AppText variant="heading" accessibilityRole="header">
          {t('given.title')}
        </AppText>
        <AppText variant="caption" muted>
          {request.label}
        </AppText>
        <TimeField value={clock} onChange={setClock} step={5} />
        {chips.length > 0 ? (
          <View style={styles.chips}>
            {chips.map((c) => (
              <Chip key={c.label} label={c.label} selected={clock === c.value} onPress={() => setClock(c.value)} />
            ))}
          </View>
        ) : null}
        <AppText variant="caption" muted>
          {t('given.body')}
        </AppText>
        <View style={styles.actions}>
          <Button label={t('given.save')} icon="checkmark" variant="primary" onPress={save} />
          <Button label={tc('actions.cancel')} onPress={onCancel} />
        </View>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: overlay.scrim, justifyContent: 'center', padding: spacing.lg },
  card: { borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  actions: { gap: spacing.sm, paddingTop: spacing.xs },
});
