import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { appAlert } from '@/components/AppAlert';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ButtonRow } from '@/components/ButtonRow';
import { haptic } from '@/components/haptics';
import { PressableScale } from '@/components/PressableScale';
import { Card, Divider, Screen, Section } from '@/components/Screen';
import { EmptyState, Notice, Skeleton } from '@/components/States';
import { useToast } from '@/components/Toast';
import { fmtClock, isBaby, medRules, medTags, personName } from '@/features/meds/describe';
import { useMeds } from '@/features/meds/MedsProvider';
import { askNotificationPermission, notificationsAllowed } from '@/features/meds/notifications';
import { buildSlots, dayOffset, focusSlots, groupSlots, RECENT_WINDOW, SHIFT_AFTER, shiftDay, slotState, startOfDay, type SlotState } from '@/features/meds/schedule';
import type { Med, Slot } from '@/features/meds/types';
import { DaySwitcher, useDayLabel } from '@/features/meds/ui/DaySwitcher';
import { GivenAtDialog } from '@/features/meds/ui/GivenAtDialog';
import { MedTags } from '@/features/meds/ui/MedTags';
import { spacing, useColors } from '@/theme';

const HOUR = 3_600_000;
const MIN = 60_000;

/** Doses being marked taken, waiting for the time they were given. */
interface Taking {
  slots: Slot[];
  label: string;
}

export default function TodayScreen() {
  const { t } = useTranslation('today');
  const { t: tm } = useTranslation('meds');
  const { meds, logs, people, now, mark, unmark, ready, reload, shiftPlan } = useMeds();
  const [allowed, setAllowed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [day, setDay] = useState(() => startOfDay(Date.now()));
  const [taking, setTaking] = useState<Taking | null>(null);
  const { toast, show } = useToast();
  const dayLabel = useDayLabel();

  useEffect(() => {
    void notificationsAllowed().then(setAllowed);
  }, [now]);

  const isToday = dayOffset(day, now) === 0;
  // The chosen day, midnight to midnight.
  const slots = useMemo(() => buildSlots(meds, logs, day, shiftDay(day, 1), now), [meds, logs, day, now]);
  // The top of the screen: the last few hours and the next day and a half, whatever day is shown below.
  const focus = useMemo(() => {
    const around = buildSlots(meds, logs, now - RECENT_WINDOW - HOUR, now + 36 * HOUR, now);
    const { recent, next } = focusSlots(around, meds, now);
    const groups = (list: Slot[]) =>
      groupSlots(list).map((g) => list.filter((s) => s.at === g.at && s.personId === g.personId));
    return { recent: groups(recent), next: next.length > 0 ? next : null };
  }, [meds, logs, now]);
  const medOf = (id: string) => meds.find((m) => m.id === id);

  const enable = async () => {
    const ok = await askNotificationPermission();
    setAllowed(ok);
    if (ok) await reload();
    else appAlert(t('notifications.deniedTitle'), t('notifications.deniedBody'));
  };

  const labelOf = (list: Slot[]) =>
    `${fmtClock(list[0].at)} · ${personName(people, list[0].personId)}: ${list.map((s) => medOf(s.medId)?.name ?? '').join(' + ')}`;

  /** "Sudah diminum": asks what time it was given (now by default). */
  const onTaken = (list: Slot[]) => {
    haptic.tap();
    setTaking({ slots: list, label: labelOf(list) });
  };

  /** Marks the doses at the time given; a dose an hour or more late moves the rest of its plan so the spacing stays right. */
  const saveTaken = async (list: Slot[], at: number) => {
    setTaking(null);
    haptic.success();
    for (const slot of list) await mark(slot.medId, slot.at, 'taken', at);
    const notes: string[] = [];
    for (const slot of list) {
      const med = medOf(slot.medId);
      if (!med || med.asNeeded || at - slot.at < SHIFT_AFTER) continue;
      const moved = await shiftPlan(med.id, at);
      if (moved[0]) notes.push(t('shifted', { med: med.name, times: moved[0].times.join(', ') }));
    }
    if (notes.length > 0) show(notes.join('\n'));
  };

  const onSkip = (list: Slot[]) => {
    haptic.tap();
    for (const slot of list) void mark(slot.medId, slot.at, 'skipped');
  };

  /** Pull to refresh: the list reloads from the database; the spinner shows until it is done. */
  const refresh = {
    refreshing,
    onRefresh: () => {
      setRefreshing(true);
      void reload().finally(() => setRefreshing(false));
    },
  };

  const onSlot = (slot: Slot) => {
    const med = medOf(slot.medId);
    if (!med) return;
    const title = `${fmtClock(slot.at)} · ${med.name}`;
    if (slot.log) {
      appAlert(title, slot.log.status === 'taken' ? t('slot.takenAt', { time: fmtClock(slot.log.at) }) : t('slot.skipped'), [
        { text: t('actions.undo'), style: 'destructive', onPress: () => void unmark(slot.log!.id) },
        { text: t('actions.close'), style: 'cancel' },
      ]);
      return;
    }
    appAlert(title, medRules(med, tm), [
      { text: t('actions.taken'), onPress: () => onTaken([slot]) },
      { text: t('actions.skip'), onPress: () => onSkip([slot]) },
      { text: t('actions.close'), style: 'cancel' },
    ]);
  };

  if (!ready) {
    return (
      <Screen title={t('title')} decorated>
        <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel={t('loading')}>
          <Skeleton width="100%" height={168} radius="card" />
          <Skeleton width="100%" height={232} radius="card" />
        </View>
      </Screen>
    );
  }

  if (meds.length === 0) {
    return (
      <Screen title={t('title')} decorated refresh={refresh}>
        <EmptyState icon="medkit-outline" title={t('empty.title')} description={t('empty.body')} />
        <ButtonRow>
          <Button label={t('empty.scan')} icon="camera" onPress={() => router.push('/scan')} />
          <Button label={t('empty.manual')} icon="add" variant="secondary" onPress={() => router.push({ pathname: '/med/[id]', params: { id: 'new' } })} />
        </ButtonRow>
      </Screen>
    );
  }

  const groupProps = (list: Slot[]) => ({
    slots: list,
    meds: list.map((s) => medOf(s.medId)).filter((m): m is Med => !!m),
    who: personName(people, list[0].personId),
    baby: isBaby(people, list[0].personId),
    day: dayOffset(list[0].at, now) === 0 ? '' : dayLabel(list[0].at, now).toLowerCase(),
    now,
    onTaken,
    onSkip,
  });

  return (
    <Screen title={t('title')} decorated refresh={refresh} overlay={toast}>
      {!allowed ? (
        <Notice tone="danger" icon="notifications-off-outline" action={{ label: t('notifications.enable'), onPress: () => void enable() }}>
          {t('notifications.off')}
        </Notice>
      ) : null}

      <Section title={t('focus.title')} icon="alarm-outline" tint="heart">
        {focus.recent.length === 0 && !focus.next ? <AppText muted>{t('focus.allDone')}</AppText> : null}
        {focus.recent.map((list) => (
          <FocusGroup key={`${list[0].at}|${list[0].personId}`} {...groupProps(list)} recent />
        ))}
        {focus.next ? <FocusGroup {...groupProps(focus.next)} recent={false} /> : null}
      </Section>

      <DaySwitcher day={day} today={now} onChange={setDay} />

      <Section title={isToday ? t('timeline.title') : dayLabel(day, now)} icon="time-outline" tint="sleep">
        {slots.length === 0 ? <AppText muted>{t('timeline.empty')}</AppText> : null}
        {slots.map((slot, i) => {
          const med = medOf(slot.medId);
          if (!med) return null;
          return (
            <View key={`${slot.medId}-${slot.at}`}>
              {i > 0 ? <Divider /> : null}
              <TimelineRow slot={slot} med={med} who={personName(people, slot.personId)} state={slotState(slot, now)} onPress={() => onSlot(slot)} />
            </View>
          );
        })}
      </Section>

      <AppText variant="caption" muted style={styles.disclaimer}>
        {t('disclaimer')}
      </AppText>

      <GivenAtDialog
        request={taking ? { label: taking.label, slotAt: taking.slots[0].at } : null}
        now={now}
        onSave={(at) => taking && void saveTaken(taking.slots, at)}
        onCancel={() => setTaking(null)}
      />
    </Screen>
  );
}

/** "2 jam 10 mnt". */
function useDuration(): (ms: number) => string {
  const { t } = useTranslation('today');
  return (ms) => {
    const total = Math.max(1, Math.round(Math.abs(ms) / MIN));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h === 0) return t('duration.m', { n: m });
    if (m === 0) return t('duration.h', { n: h });
    return t('duration.hm', { h, m });
  };
}

/**
 * One time for one person at the top of Today: a dose missed in the last hours, or the next one. Each medicine has its own
 * taken/skip; "all taken" marks the planned ones together (an as-needed one in the same group stays a choice).
 */
function FocusGroup({
  slots,
  meds,
  who,
  baby,
  day,
  now,
  recent,
  onTaken,
  onSkip,
}: {
  slots: Slot[];
  meds: Med[];
  who: string;
  baby: boolean;
  day: string;
  now: number;
  recent: boolean;
  onTaken: (slots: Slot[]) => void;
  onSkip: (slots: Slot[]) => void;
}) {
  const { t } = useTranslation('today');
  const { t: tm } = useTranslation('meds');
  const colors = useColors();
  const duration = useDuration();
  const at = slots[0].at;
  const status = recent
    ? now - at > 30 * MIN
      ? t('focus.missed', { ago: duration(now - at) })
      : t('focus.dueNow')
    : t('focus.inTime', { time: fmtClock(at), day, left: duration(at - now) });
  const medOf = (id: string) => meds.find((m) => m.id === id);
  const planned = slots.filter((s) => !medOf(s.medId)?.asNeeded);
  const single = slots.length === 1;
  return (
    <Card style={[styles.due, { backgroundColor: recent ? colors.heartSoft : colors.card }]}>
      <AppText variant="caption" color={recent ? colors.heartText : colors.mutedForeground}>
        {recent ? `${fmtClock(at)} · ` : ''}
        {who} · {status}
      </AppText>
      {slots.map((slot) => {
        const med = medOf(slot.medId);
        if (!med) return null;
        return (
          <View key={slot.medId} style={styles.focusRow}>
            <View style={styles.rowText}>
              <AppText variant="bodyStrong">{med.name}</AppText>
              <MedTags tags={medTags(med, tm, { baby })} />
            </View>
            {single ? null : (
              <>
                <Button label={t('actions.taken')} icon="checkmark" iconOnly variant="primary" onPress={() => onTaken([slot])} />
                <Button label={t('actions.skip')} icon="close" iconOnly onPress={() => onSkip([slot])} />
              </>
            )}
          </View>
        );
      })}
      {single ? (
        <ButtonRow>
          <Button label={t('actions.taken')} icon="checkmark" variant="primary" onPress={() => onTaken(slots)} />
          <Button label={t('actions.skip')} variant="secondary" onPress={() => onSkip(slots)} />
        </ButtonRow>
      ) : planned.length > 1 ? (
        <Button label={t('focus.allTaken')} icon="checkmark-done" variant="primary" onPress={() => onTaken(planned)} />
      ) : null}
    </Card>
  );
}

const STATE_ICON: Record<SlotState, keyof typeof Ionicons.glyphMap> = {
  taken: 'checkmark-circle',
  skipped: 'remove-circle-outline',
  due: 'alarm',
  late: 'alert-circle',
  missed: 'close-circle-outline',
  upcoming: 'ellipse-outline',
};

function TimelineRow({ slot, med, who, state, onPress }: { slot: Slot; med: Med; who: string; state: SlotState; onPress: () => void }) {
  const { t } = useTranslation('today');
  const colors = useColors();
  const tone = state === 'taken' ? colors.stepsText : state === 'due' || state === 'late' ? colors.heartText : state === 'missed' ? colors.destructive : colors.mutedForeground;
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`${fmtClock(slot.at)} ${who} ${med.name} ${t(`state.${state}`)}`}>
      <View style={styles.row}>
        <View style={styles.time}>
          <AppText variant="bodyStrong">{fmtClock(slot.at)}</AppText>
        </View>
        <View style={styles.rowText}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {med.name}
          </AppText>
          <AppText variant="caption" muted numberOfLines={1}>
            {who}
            {med.asNeeded ? ` · ${t('ifNeeded')}` : ''}
          </AppText>
        </View>
        <Ionicons name={STATE_ICON[state]} size={22} color={tone} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  due: { gap: spacing.sm },
  focusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  time: { width: 56 },
  rowText: { flex: 1 },
  loading: { gap: spacing.lg },
  disclaimer: { textAlign: 'center', paddingHorizontal: spacing.md },
});
