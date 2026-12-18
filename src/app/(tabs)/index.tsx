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
import { fmtClock, isSameDay, medRules, personName } from '@/features/meds/describe';
import { useMeds } from '@/features/meds/MedsProvider';
import { askNotificationPermission, notificationsAllowed } from '@/features/meds/notifications';
import { buildSlots, dueNow, nextSlot, SHIFT_AFTER, shiftAfterLateDose, slotState, startOfDay, type SlotState } from '@/features/meds/schedule';
import type { Med, Slot } from '@/features/meds/types';
import { useLocale } from '@/i18n';
import { spacing, useColors } from '@/theme';

const HOUR = 3_600_000;
/** The tap's time (a handler, not render: the compiler's purity rule cannot tell). */
const tappedAt = (): number => Date.now();

export default function TodayScreen() {
  const { t } = useTranslation('today');
  const { t: tm } = useTranslation('meds');
  const locale = useLocale();
  const { meds, logs, people, now, mark, unmark, ready, reload, shiftPlan } = useMeds();
  const [allowed, setAllowed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void notificationsAllowed().then(setAllowed);
  }, [now]);

  // Today from midnight, plus the night until 09:00 tomorrow (the 00:00 and 04:00 doses).
  const slots = useMemo(() => {
    const from = startOfDay(now);
    return buildSlots(meds, logs, from, from + 33 * HOUR, now);
  }, [meds, logs, now]);
  const due = dueNow(slots, now);
  const next = nextSlot(slots, now);
  const medOf = (id: string) => meds.find((m) => m.id === id);
  const dateLabel = new Date(now).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const enable = async () => {
    const ok = await askNotificationPermission();
    setAllowed(ok);
    if (ok) await reload();
    else appAlert(t('notifications.deniedTitle'), t('notifications.deniedBody'));
  };

  /** Marks a dose taken; when it is an hour or more late, offers to move the rest of the plan so the spacing stays right. */
  const take = async (slot: Slot) => {
    const at = tappedAt();
    await mark(slot.medId, slot.at, 'taken', at);
    const med = medOf(slot.medId);
    if (!med || at - slot.at < SHIFT_AFTER) return;
    const preview = shiftAfterLateDose(meds, med.id, at);
    if (preview.length === 0) return;
    const others = preview.slice(1).map((m) => m.name);
    appAlert(
      t('shift.title'),
      t('shift.body', {
        late: Math.round(((at - slot.at) / HOUR) * 10) / 10,
        hours: Math.round(24 / preview[0].times.length),
        times: preview[0].times.join(', '),
      }) + (others.length ? `\n\n${t('shift.alsoMoves', { meds: others.join(', ') })}` : ''),
      [
        { text: t('shift.move'), onPress: () => void shiftPlan(med.id, at) },
        { text: t('shift.keep'), style: 'cancel' },
      ],
    );
  };

  /** The buttons mark with a tap of feedback; `take` and `mark` themselves are unchanged. */
  const onTaken = (slot: Slot) => {
    haptic.success();
    void take(slot);
  };
  const onSkip = (slot: Slot) => {
    haptic.tap();
    void mark(slot.medId, slot.at, 'skipped');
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
      { text: t('actions.taken'), onPress: () => onTaken(slot) },
      { text: t('actions.skip'), onPress: () => onSkip(slot) },
      { text: t('actions.close'), style: 'cancel' },
    ]);
  };

  if (!ready) {
    return (
      <Screen title={t('title')} caption={dateLabel} decorated>
        <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel={t('loading')}>
          <Skeleton width="100%" height={168} radius="card" />
          <Skeleton width="100%" height={232} radius="card" />
        </View>
      </Screen>
    );
  }

  if (meds.length === 0) {
    return (
      <Screen title={t('title')} caption={dateLabel} decorated refresh={refresh}>
        <EmptyState icon="medkit-outline" title={t('empty.title')} description={t('empty.body')} />
        <ButtonRow>
          <Button label={t('empty.scan')} icon="camera" onPress={() => router.push('/scan')} />
          <Button label={t('empty.manual')} icon="add" variant="secondary" onPress={() => router.push({ pathname: '/med/[id]', params: { id: 'new' } })} />
        </ButtonRow>
      </Screen>
    );
  }

  return (
    <Screen title={t('title')} caption={dateLabel} decorated refresh={refresh}>
      {!allowed ? (
        <Notice tone="danger" icon="notifications-off-outline" action={{ label: t('notifications.enable'), onPress: () => void enable() }}>
          {t('notifications.off')}
        </Notice>
      ) : null}

      <Section title={t('now.title')} icon="alarm-outline" tint="heart">
        {due.length === 0 ? (
          <AppText muted>{t('now.nothing')}</AppText>
        ) : (
          due.map((slot) => {
            const med = medOf(slot.medId)!;
            return (
              <DueRow
                key={`${slot.medId}-${slot.at}`}
                slot={slot}
                med={med}
                who={personName(people, slot.personId)}
                late={slotState(slot, now) === 'late'}
                onTaken={() => onTaken(slot)}
                onSkip={() => onSkip(slot)}
              />
            );
          })
        )}
        {next ? (
          <AppText variant="caption" muted>
            {t('now.next', {
              time: fmtClock(next.at),
              day: isSameDay(next.at, now) ? '' : t('tomorrow'),
              who: personName(people, next.personId),
              meds: slots
                .filter((s) => s.at === next.at && s.personId === next.personId)
                .map((s) => medOf(s.medId)?.name)
                .join(' + '),
            })}
          </AppText>
        ) : null}
      </Section>

      <Section title={t('timeline.title')} icon="time-outline" tint="sleep">
        {slots.length === 0 ? <AppText muted>{t('timeline.empty')}</AppText> : null}
        {slots.map((slot, i) => {
          const med = medOf(slot.medId);
          if (!med) return null;
          return (
            <View key={`${slot.medId}-${slot.at}`}>
              {i > 0 ? <Divider /> : null}
              <TimelineRow slot={slot} med={med} who={personName(people, slot.personId)} state={slotState(slot, now)} tomorrow={!isSameDay(slot.at, now)} onPress={() => onSlot(slot)} />
            </View>
          );
        })}
      </Section>

      <AppText variant="caption" muted style={styles.disclaimer}>
        {t('disclaimer')}
      </AppText>
    </Screen>
  );
}

function DueRow({ slot, med, who, late, onTaken, onSkip }: { slot: Slot; med: Med; who: string; late: boolean; onTaken: () => void; onSkip: () => void }) {
  const { t } = useTranslation('today');
  const { t: tm } = useTranslation('meds');
  const colors = useColors();
  return (
    <Card style={[styles.due, { backgroundColor: colors.heartSoft }]}>
      <AppText variant="caption" color={colors.heartText}>
        {fmtClock(slot.at)} · {who}
        {late ? ` · ${t('state.late')}` : ''}
      </AppText>
      <AppText variant="bodyStrong">{med.name}</AppText>
      <AppText variant="caption">{medRules(med, tm)}</AppText>
      <ButtonRow>
        <Button label={t('actions.taken')} icon="checkmark" onPress={onTaken} />
        <Button label={t('actions.skip')} variant="secondary" onPress={onSkip} />
      </ButtonRow>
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

function TimelineRow({ slot, med, who, state, tomorrow, onPress }: { slot: Slot; med: Med; who: string; state: SlotState; tomorrow: boolean; onPress: () => void }) {
  const { t } = useTranslation('today');
  const colors = useColors();
  const tone = state === 'taken' ? colors.stepsText : state === 'due' || state === 'late' ? colors.heartText : state === 'missed' ? colors.destructive : colors.mutedForeground;
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`${fmtClock(slot.at)} ${who} ${med.name} ${t(`state.${state}`)}`}>
      <View style={styles.row}>
        <View style={styles.time}>
          <AppText variant="bodyStrong">{fmtClock(slot.at)}</AppText>
          {tomorrow ? (
            <AppText variant="caption" muted>
              {t('tomorrow')}
            </AppText>
          ) : null}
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
  due: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  time: { width: 56 },
  rowText: { flex: 1 },
  loading: { gap: spacing.lg },
  disclaimer: { textAlign: 'center', paddingHorizontal: spacing.md },
});
