import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ButtonRow } from '@/components/ButtonRow';
import { Chip } from '@/components/Chip';
import { haptic } from '@/components/haptics';
import { Card, Screen, Section } from '@/components/Screen';
import { EmptyState, LoadingState, Notice } from '@/components/States';
import { SwitchRow } from '@/components/SwitchRow';
import { useAiSettings } from '@/features/ai/settings';
import { AiError } from '@/features/ai/types';
import { isBaby, medTags } from '@/features/meds/describe';
import { useMeds } from '@/features/meds/MedsProvider';
import { MedTags } from '@/features/meds/ui/MedTags';
import { pickLabelPhotos, takeLabelPhoto, type LabelPhoto } from '@/features/meds/photo';
import { scanLabels, scannedToMed } from '@/features/meds/scan';
import type { Med } from '@/features/meds/types';
import { useLocale } from '@/i18n';
import { spacing, useTheme } from '@/theme';

interface Draft {
  med: Med;
  include: boolean;
  unclear: boolean;
}

/** Runs `fn` over `items` with at most `limit` at a time. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

export default function ScanScreen() {
  const { t } = useTranslation('meds');
  const locale = useLocale();
  const { radius } = useTheme();
  const ai = useAiSettings();
  const { people, saveMeds } = useMeds();
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const aiReady = !!ai.provider && ai.consent && !!ai.keySaved[ai.provider];

  const run = async (source: 'camera' | 'library') => {
    setError(null);
    const photos = source === 'camera' ? await takeLabelPhoto() : await pickLabelPhotos();
    if (!photos?.length) return;
    setBusy({ done: 0, total: photos.length });
    try {
      let done = 0;
      const results = await pool(photos, 3, async (photo: LabelPhoto) => {
        try {
          const read = await scanLabels([photo.image], locale);
          return read.map((s): Draft => ({ med: scannedToMed(s, people, photo.uri), include: !s.unclear, unclear: s.unclear }));
        } catch (e) {
          if (e instanceof AiError && e.kind === 'blocked') throw e;
          return [{ med: { ...scannedToMed({ patient: 'unknown', name: '', purpose: '', dose: '1', unitsPerDose: 1, timesPerDay: 1, asNeeded: false, asNeededReason: '', food: 'any', chew: false, mustFinish: false, quantity: null, notes: '', unclear: true }, people, photo.uri) }, include: false, unclear: true }];
        } finally {
          done += 1;
          setBusy({ done, total: photos.length });
        }
      });
      setDrafts((d) => [...d, ...results.flat()]);
      haptic.success();
    } catch (e) {
      haptic.warning();
      setError(e instanceof AiError ? t(`scan.errors.${e.kind === 'blocked' ? 'blocked' : 'failed'}`) : t('scan.errors.failed'));
    } finally {
      setBusy(null);
    }
  };

  const update = (i: number, patch: Partial<Draft>) => setDrafts((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const chosen = drafts.filter((d) => d.include && d.med.name.trim());

  const saveAll = async () => {
    await saveMeds(chosen.map((d) => d.med));
    haptic.success();
    router.dismissTo('/meds');
  };

  return (
    <Screen>
      {!aiReady ? (
        <Notice icon="sparkles-outline" action={{ label: t('scan.setupAi'), onPress: () => router.push('/settings/ai') }}>
          {t('scan.needsAi')}
        </Notice>
      ) : drafts.length === 0 && !busy ? (
        <EmptyState icon="camera-outline" title={t('scan.emptyTitle')} description={t('scan.intro')} />
      ) : null}

      <ButtonRow>
        <Button label={t('scan.camera')} icon="camera" disabled={!aiReady || !!busy} onPress={() => void run('camera')} />
        <Button label={t('scan.library')} icon="images-outline" variant="secondary" disabled={!aiReady || !!busy} onPress={() => void run('library')} />
      </ButtonRow>

      {busy ? <LoadingState label={t('scan.reading', { done: busy.done, total: busy.total })} /> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {drafts.length > 0 ? (
        <Section title={t('scan.found', { count: drafts.length })} icon="list-outline">
          <AppText variant="caption" muted>
            {t('scan.check')}
          </AppText>
        </Section>
      ) : null}

      {drafts.map((d, i) => (
        <Card key={d.med.id}>
          <View style={styles.head}>
            {d.med.photoUri ? <Image source={{ uri: d.med.photoUri }} style={[styles.thumb, { borderRadius: radius.tile }]} accessibilityIgnoresInvertColors /> : null}
            <View style={styles.headText}>
              <AppText variant="bodyStrong">{d.med.name || t('scan.unreadable')}</AppText>
              {d.med.purpose ? (
                <AppText variant="caption" muted>
                  {d.med.purpose}
                </AppText>
              ) : null}
              {d.med.name ? <MedTags tags={medTags(d.med, t, { baby: isBaby(people, d.med.personId) })} /> : null}
            </View>
          </View>
          {d.unclear ? <Notice tone="danger">{t('scan.unclear')}</Notice> : null}
          <View style={styles.chips}>
            {people.map((p) => (
              <Chip key={p.id} label={p.name} selected={d.med.personId === p.id} onPress={() => update(i, { med: { ...d.med, personId: p.id } })} />
            ))}
          </View>
          <AppText variant="caption" muted>
            {t('scan.times', { times: d.med.times.join(', ') })}
          </AppText>
          <SwitchRow label={t('scan.include')} value={d.include} disabled={!d.med.name.trim()} onValueChange={(include) => update(i, { include })} />
        </Card>
      ))}

      {chosen.length > 0 ? (
        <>
          <AppText variant="caption" muted>
            {t('scan.afterSave')}
          </AppText>
          <Button label={t('scan.save', { count: chosen.length })} icon="checkmark" onPress={() => void saveAll()} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', gap: spacing.md },
  thumb: { width: 64, height: 64 },
  headText: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
