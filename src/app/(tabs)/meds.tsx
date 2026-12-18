import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ButtonRow } from '@/components/ButtonRow';
import { PressableScale } from '@/components/PressableScale';
import { Divider, Screen, Section } from '@/components/Screen';
import { EmptyState, Skeleton } from '@/components/States';
import { leftText, medTags } from '@/features/meds/describe';
import { MedTags } from '@/features/meds/ui/MedTags';
import { useMeds } from '@/features/meds/MedsProvider';
import type { Med } from '@/features/meds/types';
import { spacing, useColors } from '@/theme';

export default function MedsScreen() {
  const { t } = useTranslation('meds');
  const { meds, people, ready, reload } = useMeds();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = {
    refreshing,
    onRefresh: () => {
      setRefreshing(true);
      void reload().finally(() => setRefreshing(false));
    },
  };

  return (
    <Screen title={t('title')} caption={t('caption')} refresh={refresh}>
      <ButtonRow>
        <Button label={t('actions.scan')} icon="camera" onPress={() => router.push('/scan')} />
        <Button label={t('actions.add')} icon="add" variant="secondary" onPress={() => router.push({ pathname: '/med/[id]', params: { id: 'new' } })} />
      </ButtonRow>

      {!ready ? (
        <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel={t('loading')}>
          <Skeleton width="100%" height={176} radius="card" />
          <Skeleton width="100%" height={120} radius="card" />
        </View>
      ) : null}

      {ready && meds.length === 0 ? <EmptyState icon="medkit-outline" title={t('empty.title')} description={t('empty.body')} /> : null}

      {people.map((person) => {
        const own = meds.filter((m) => m.personId === person.id);
        if (own.length === 0) return null;
        return (
          <Section key={person.id} title={person.name} icon={person.kind === 'baby' ? 'happy-outline' : 'heart-outline'} tint={person.kind === 'baby' ? 'sleep' : 'heart'}>
            {own.map((med, i) => (
              <View key={med.id}>
                {i > 0 ? <Divider /> : null}
                <MedRow med={med} baby={person.kind === 'baby'} onPress={() => router.push({ pathname: '/med/[id]', params: { id: med.id } })} />
              </View>
            ))}
          </Section>
        );
      })}
    </Screen>
  );
}

function MedRow({ med, baby, onPress }: { med: Med; baby: boolean; onPress: () => void }) {
  const { t } = useTranslation('meds');
  const colors = useColors();
  const left = leftText(med, t);
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={med.name}>
      <View style={[styles.row, !med.active && styles.stopped]}>
        <View style={styles.text}>
          <AppText variant="bodyStrong">{med.name}</AppText>
          {med.purpose ? (
            <AppText variant="caption" muted>
              {med.purpose}
            </AppText>
          ) : null}
          <MedTags tags={medTags(med, t, { baby })} />
          <AppText variant="caption" color={colors.primary}>
            {med.active ? (med.times.length ? med.times.join(' · ') : t('card.noTimes')) : t('card.stopped')}
            {left ? `  ·  ${left}` : ''}
          </AppText>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  stopped: { opacity: 0.5 },
  loading: { gap: spacing.lg },
  text: { flex: 1, gap: 2 },
});
