import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, View } from 'react-native';

import { appAlert } from '@/components/AppAlert';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ButtonRow } from '@/components/ButtonRow';
import { Chip } from '@/components/Chip';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { haptic } from '@/components/haptics';
import { Field } from '@/components/Input';
import { Screen, Section } from '@/components/Screen';
import { EmptyState, LoadingState } from '@/components/States';
import { Segmented } from '@/components/Segmented';
import { SwitchRow } from '@/components/SwitchRow';
import { fmtClock } from '@/features/meds/describe';
import { blankMed, useMeds } from '@/features/meds/MedsProvider';
import { alternateTimes, evenTimes, formatTime, lastTaken, normalizeTimes, parseTime, timesFromLastDose } from '@/features/meds/schedule';
import type { FoodTiming, Med } from '@/features/meds/types';
import { TimeField } from '@/features/meds/ui/TimeField';
import { spacing, useTheme } from '@/theme';

const FOODS: FoodTiming[] = ['after', 'before', 'with', 'any'];

/**
 * The form's starting values are read once, so the form waits until the medicines are loaded (a notification or a link can open this
 * screen before they are), and an id that no longer exists (deleted on another phone, an old link) says so instead of showing a blank
 * new medicine.
 */
export default function MedEditScreen() {
  const { t } = useTranslation('meds');
  const params = useLocalSearchParams<{ id: string; personId?: string }>();
  const { meds, ready } = useMeds();
  // Decided once, when the medicines have loaded: deleting this medicine from the form must not flash the "not found" page on the way out.
  const [found, setFound] = useState<boolean | null>(null);
  if (ready && found === null) setFound(params.id === 'new' || meds.some((m) => m.id === params.id));
  if (!ready || found === null) {
    return (
      <Screen>
        <LoadingState label={t('loading')} />
      </Screen>
    );
  }
  if (!found) {
    return (
      <Screen>
        <EmptyState icon="medkit-outline" title={t('edit.missingTitle')} description={t('edit.missingBody')} action={{ label: t('edit.missingAction'), onPress: () => router.dismissTo('/meds'), icon: 'list-outline' }} />
      </Screen>
    );
  }
  return <MedForm id={params.id} personId={params.personId} />;
}

function MedForm({ id, personId }: { id: string; personId?: string }) {
  const { t } = useTranslation('meds');
  const { t: tc } = useTranslation('common');
  const { radius } = useTheme();
  const navigation = useNavigation();
  const { meds, people, logs, saveMed, deleteMed, mark, shiftPlan } = useMeds();
  const existing = meds.find((m) => m.id === id);
  const isNew = !existing;
  const [med, setMed] = useState<Med>(() => existing ?? blankMed(personId ?? people[0]?.id ?? ''));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastDose, setLastDose] = useState(() => formatTime(new Date().getHours() * 60));

  useEffect(() => {
    navigation.setOptions({ title: isNew ? t('edit.newTitle') : t('edit.title') });
  }, [navigation, isNew, t]);

  const set = (patch: Partial<Med>) => setMed((m) => ({ ...m, ...patch }));
  const others = useMemo(() => meds.filter((m) => m.id !== med.id && m.personId === med.personId && m.active), [meds, med.id, med.personId]);
  const partner = meds.find((m) => m.id === med.alternateWith) ?? null;
  const last = existing ? lastTaken(logs, existing.id) : null;

  const setTimesPerDay = (n: number) => {
    const first = med.times[0] ?? '08:00';
    set({ timesPerDay: n, times: partner ? alternateTimes(partner.times, n) : evenTimes(n, first) });
  };

  const setPartner = (id: string | null) => {
    const other = meds.find((m) => m.id === id);
    set({ alternateWith: id, ...(other ? { times: alternateTimes(other.times, med.timesPerDay) } : {}) });
  };

  const save = async () => {
    if (!med.name.trim()) {
      appAlert(t('edit.nameMissing'));
      return;
    }
    setBusy(true);
    try {
      await saveMed({ ...med, personId: med.personId || people[0]?.id || '', times: normalizeTimes(med.times) });
      haptic.success();
      router.back();
    } finally {
      setBusy(false);
    }
  };

  /** "Last dose was at 16:00": logs it and re-plans the times from there. */
  const recordLastDose = async () => {
    const minutes = parseTime(lastDose);
    if (minutes === null) return;
    const d = new Date();
    d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    // A time later than now means yesterday.
    if (d.getTime() > Date.now() + 5 * 60_000) d.setDate(d.getDate() - 1);
    const at = d.getTime();
    let times: string[];
    if (med.times.length > 0) {
      // Save edits first, then move the plan from that dose on (earlier doses keep their times).
      await saveMed(med);
      await mark(med.id, null, 'taken', at);
      const moved = await shiftPlan(med.id, at);
      times = moved[0]?.times ?? med.times;
    } else {
      times = normalizeTimes(timesFromLastDose(med.timesPerDay, at));
      await saveMed({ ...med, times });
      await mark(med.id, null, 'taken', at);
    }
    const next = { ...med, times };
    setMed(next);
    haptic.success();
    appAlert(t('edit.lastDoseSaved', { time: fmtClock(d.getTime()), times: next.times.join(', ') }));
  };

  return (
    <Screen>
      {med.photoUri ? <Image source={{ uri: med.photoUri }} style={[styles.photo, { borderRadius: radius.tile }]} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}

      <Section title={t('edit.who')} icon="person-outline">
        <View style={styles.chips}>
          {people.map((p) => (
            <Chip key={p.id} label={p.name} selected={med.personId === p.id} onPress={() => set({ personId: p.id, alternateWith: null })} />
          ))}
        </View>
      </Section>

      <Section title={t('edit.what')} icon="medkit-outline" tint="heart">
        <Field label={t('edit.name')} value={med.name} onChangeText={(name) => set({ name })} placeholder={t('edit.namePlaceholder')} />
        <Field label={t('edit.purpose')} value={med.purpose} onChangeText={(purpose) => set({ purpose })} placeholder={t('edit.purposePlaceholder')} />
        <Field label={t('edit.dose')} value={med.dose} onChangeText={(dose) => set({ dose })} placeholder="1 tablet" />
      </Section>

      <Section title={t('edit.howOften')} icon="repeat-outline" tint="sleep">
        <Segmented
          options={[1, 2, 3, 4].map((n) => ({ value: n, label: t('edit.xPerDay', { count: n }) }))}
          value={[1, 2, 3, 4].includes(med.timesPerDay) ? med.timesPerDay : null}
          onChange={setTimesPerDay}
        />
        <AppText variant="caption" muted>
          {t('edit.everyHours', { hours: Math.round((24 / Math.max(1, med.timesPerDay)) * 10) / 10 })}
        </AppText>
        <AppText variant="label" muted>
          {t('edit.food')}
        </AppText>
        <Segmented options={FOODS.map((f) => ({ value: f, label: t(`foodShort.${f}`) }))} value={med.food} onChange={(food) => set({ food })} />
        <SwitchRow label={t('edit.asNeeded')} hint={t('edit.asNeededHint')} value={med.asNeeded} onValueChange={(asNeeded) => set({ asNeeded })} />
        {med.asNeeded ? <Field label={t('edit.asNeededReason')} value={med.asNeededReason} onChangeText={(asNeededReason) => set({ asNeededReason })} placeholder={t('edit.asNeededPlaceholder')} /> : null}
        <SwitchRow label={t('edit.chew')} value={med.chew} onValueChange={(chew) => set({ chew })} />
        <SwitchRow label={t('edit.mustFinish')} hint={t('edit.mustFinishHint')} value={med.mustFinish} onValueChange={(mustFinish) => set({ mustFinish })} />
      </Section>

      <Section title={t('edit.times')} icon="alarm-outline" tint="workouts">
        {others.length > 0 ? (
          <>
            <AppText variant="label" muted>
              {t('edit.alternate')}
            </AppText>
            <View style={styles.chips}>
              <Chip label={t('edit.alternateNone')} selected={!med.alternateWith} onPress={() => setPartner(null)} />
              {others.map((o) => (
                <Chip key={o.id} label={o.name} selected={med.alternateWith === o.id} onPress={() => setPartner(o.id)} />
              ))}
            </View>
            {partner ? (
              <AppText variant="caption" muted>
                {t('edit.alternateHint', { other: partner.name, times: partner.times.join(', ') })}
              </AppText>
            ) : null}
          </>
        ) : null}
        {med.times.map((time, i) => (
          <TimeField
            key={`${i}-${time}`}
            value={time}
            onChange={(v) => set({ times: med.times.map((x, j) => (j === i ? v : x)) })}
            onRemove={() => set({ times: med.times.filter((_, j) => j !== i) })}
          />
        ))}
        <ButtonRow>
          <Button label={t('edit.addTime')} icon="add" variant="secondary" onPress={() => set({ times: [...med.times, med.times.at(-1) ?? '08:00'] })} />
          <Button label={t('edit.spread')} icon="git-commit-outline" variant="secondary" onPress={() => set({ times: evenTimes(med.timesPerDay, med.times[0] ?? '08:00') })} />
        </ButtonRow>
        {med.asNeeded && med.times.length > 0 ? (
          <AppText variant="caption" muted>
            {t('edit.asNeededTimesHint')}
          </AppText>
        ) : null}
      </Section>

      <Section title={t('edit.lastDose')} icon="checkmark-done-outline" tint="steps">
        <AppText variant="caption" muted>
          {last ? t('edit.lastDoseWas', { time: new Date(last).toLocaleString() }) : t('edit.lastDoseHint')}
        </AppText>
        <TimeField value={lastDose} onChange={setLastDose} />
        <Button label={t('edit.lastDoseSave')} icon="time-outline" variant="secondary" onPress={() => void recordLastDose()} />
      </Section>

      <Section title={t('edit.stock')} icon="cube-outline">
        <Field
          label={t('edit.remaining')}
          hint={t('edit.remainingHint')}
          value={med.remaining === null ? '' : String(med.remaining)}
          onChangeText={(v) => {
            const n = Number(v.replace(',', '.'));
            set({ remaining: v.trim() === '' || !Number.isFinite(n) ? null : n });
          }}
          keyboardType="decimal-pad"
        />
        <Field
          label={t('edit.unitsPerDose')}
          value={String(med.unitsPerDose)}
          onChangeText={(v) => {
            const n = Number(v.replace(',', '.'));
            if (Number.isFinite(n) && n > 0) set({ unitsPerDose: n });
          }}
          keyboardType="decimal-pad"
        />
        <Field label={t('edit.notes')} value={med.notes} onChangeText={(notes) => set({ notes })} multiline />
        {!isNew ? <SwitchRow label={t('edit.active')} hint={t('edit.activeHint')} value={med.active} onValueChange={(active) => set({ active })} /> : null}
      </Section>

      <Button label={tc('actions.save')} icon="checkmark" loading={busy} onPress={() => void save()} />
      {!isNew ? <Button label={t('edit.delete')} icon="trash-outline" variant="destructive" onPress={() => setConfirmDelete(true)} /> : null}

      <ConfirmDialog
        visible={confirmDelete}
        title={t('edit.deleteTitle', { name: med.name })}
        message={t('edit.deleteBody')}
        confirmLabel={t('edit.delete')}
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void deleteMed(med.id).then(() => {
            haptic.warning();
            router.back();
          });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 180 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
