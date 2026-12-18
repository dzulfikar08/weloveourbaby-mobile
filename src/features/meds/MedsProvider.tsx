import * as Notifications from 'expo-notifications';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { NotSignedInError } from '@/features/auth/api';
import { onFamilyPush, registerPush } from '@/features/push/push';
import { syncOnce } from '@/features/sync/engine';
import { t } from '@/i18n';

import { ACTION_SNOOZE, ACTION_TAKEN, askNotificationPermission, isDoseData, rescheduleAll, snooze } from './notifications';
import * as repo from './repo';
import { shiftAfterLateDose, withTimes } from './schedule';
import type { DoseLog, DoseStatus, Med, Person } from './types';

const DAY = 86_400_000;
/** Marks older than this are not loaded: the plan and the AI only look at the last two weeks. */
const LOG_WINDOW = 14 * DAY;

interface MedsValue {
  ready: boolean;
  people: Person[];
  meds: Med[];
  logs: DoseLog[];
  /** Ticks every minute so "due now" stays current. */
  now: number;
  saveMed(med: Med): Promise<void>;
  saveMeds(meds: Med[]): Promise<void>;
  deleteMed(id: string): Promise<void>;
  savePerson(person: Person): Promise<void>;
  deletePerson(id: string): Promise<void>;
  mark(medId: string, slotAt: number | null, status: DoseStatus, at?: number): Promise<void>;
  unmark(logId: string): Promise<void>;
  /** Moves the rest of the plan after a late dose (and medicines alternating with it); returns the medicines that moved. */
  shiftPlan(medId: string, takenAt: number): Promise<Med[]>;
  reload(): Promise<void>;
  sync: SyncStatus;
  /** Sends and fetches the family's changes now (pull to refresh, the Settings button). */
  syncNow(): Promise<void>;
}

export interface SyncStatus {
  busy: boolean;
  lastAt: number | null;
  error: string | null;
}

const MedsContext = createContext<MedsValue | null>(null);

export function MedsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [state, setState] = useState<{ people: Person[]; meds: Med[]; logs: DoseLog[] }>({ people: [], meds: [], logs: [] });
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const reload = useCallback(async () => {
    await repo.seedPeople(db, { mother: t('common:people.mother'), baby: t('common:people.baby') });
    const [people, meds, logs] = await Promise.all([repo.loadPeople(db), repo.loadMeds(db), repo.loadLogs(db, Date.now() - LOG_WINDOW)]);
    setState({ people, meds, logs });
    setNow(Date.now());
    setReady(true);
    // Reminders follow every change; a failure here must not break the screen.
    rescheduleAll(meds, logs, people).catch(() => undefined);
  }, [db]);

  // Sync with the family: one round at a time; a change during a round runs another right after.
  const { account } = useAuth();
  const [sync, setSync] = useState<SyncStatus>({ busy: false, lastAt: null, error: null });
  const running = useRef(false);
  const again = useRef(false);
  const syncNow = useCallback(async () => {
    if (!account) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    setSync((s) => ({ ...s, busy: true }));
    try {
      do {
        again.current = false;
        const changed = await syncOnce(db, t('common:familyName', { name: account.name.split(' ')[0] || account.name }));
        if (changed) await reload();
      } while (again.current);
      setSync({ busy: false, lastAt: Date.now(), error: null });
    } catch (e) {
      const message = e instanceof NotSignedInError ? t('common:sync.signedOut') : e instanceof Error ? e.message : String(e as string);
      setSync((s) => ({ ...s, busy: false, error: message }));
    } finally {
      running.current = false;
    }
  }, [account, db, reload]);

  // Local edits go up a moment later (several taps become one round).
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changedHere = useCallback(async () => {
    await reload();
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void syncNow(), 1500);
  }, [reload, syncNow]);

  useEffect(() => {
    // syncNow() sets state as the round runs (after awaits), not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void syncNow();
    const timer = setInterval(() => void syncNow(), 60_000);
    const unsubscribePush = onFamilyPush(() => void syncNow());
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncNow();
    });
    return () => {
      clearInterval(timer);
      unsubscribePush();
      sub.remove();
    };
  }, [syncNow]);

  // The push token goes to the server once signed in (again on every start: Expo tokens can change).
  useEffect(() => {
    if (account) registerPush().catch(() => undefined);
  }, [account]);

  useEffect(() => {
    // reload() sets state only after the database reads resolve, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void reload();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [reload]);

  const mark = useCallback(
    async (medId: string, slotAt: number | null, status: DoseStatus, at = Date.now()) => {
      await repo.markDose(db, medId, slotAt, status, at);
      await changedHere();
    },
    [db, changedHere],
  );

  // "Sudah diminum" / "Nanti 10 menit" on a reminder.
  const handled = useRef(new Set<string>());
  const lastResponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!lastResponse || !ready) return;
    const id = lastResponse.notification.request.identifier + lastResponse.actionIdentifier;
    if (handled.current.has(id)) return;
    handled.current.add(id);
    const content = lastResponse.notification.request.content;
    const data = content.data;
    if (lastResponse.actionIdentifier === ACTION_SNOOZE) {
      void snooze(content);
    } else if (lastResponse.actionIdentifier === ACTION_TAKEN && isDoseData(data)) {
      void (async () => {
        for (const medId of data.medIds) await repo.markDose(db, medId, data.at, 'taken', Date.now());
        await changedHere();
      })();
    }
    Notifications.clearLastNotificationResponse();
  }, [lastResponse, ready, db, changedHere]);

  /** New clock times apply from now on: past doses stay where they were planned. */
  const keepHistory = useCallback(
    async (med: Med): Promise<Med> => {
      const stored = (await repo.loadMeds(db)).find((m) => m.id === med.id);
      if (!stored) return med;
      return { ...med, planHistory: withTimes(stored, med.times, Date.now()).planHistory };
    },
    [db],
  );

  const value = useMemo<MedsValue>(
    () => ({
      ready,
      ...state,
      now,
      async saveMed(med) {
        await repo.saveMed(db, await keepHistory(med));
        // The first medicine is when reminders start to matter: ask once (no-op when already decided).
        if (await askNotificationPermission().catch(() => false)) registerPush().catch(() => undefined);
        await changedHere();
      },
      async saveMeds(meds) {
        for (const med of meds) await repo.saveMed(db, await keepHistory(med));
        await askNotificationPermission().catch(() => false);
        await changedHere();
      },
      async deleteMed(id) {
        await repo.deleteMed(db, id);
        await changedHere();
      },
      async savePerson(person) {
        await repo.savePerson(db, person);
        await changedHere();
      },
      async deletePerson(id) {
        await repo.deletePerson(db, id);
        await changedHere();
      },
      mark,
      async shiftPlan(medId, takenAt) {
        const moved = shiftAfterLateDose(await repo.loadMeds(db), medId, takenAt);
        for (const med of moved) await repo.saveMed(db, med);
        await changedHere();
        return moved;
      },
      async unmark(logId) {
        await repo.unmarkDose(db, logId);
        await changedHere();
      },
      reload,
      sync,
      syncNow,
    }),
    [ready, state, now, db, reload, mark, keepHistory, changedHere, sync, syncNow],
  );

  return <MedsContext.Provider value={value}>{children}</MedsContext.Provider>;
}

export function useMeds(): MedsValue {
  const value = useContext(MedsContext);
  if (!value) throw new Error('useMeds needs a MedsProvider above it.');
  return value;
}

/** An empty medicine for a person, ready to edit. */
export function blankMed(personId: string): Med {
  return {
    id: repo.newId(),
    personId,
    name: '',
    purpose: '',
    dose: '1 tablet',
    timesPerDay: 1,
    times: ['08:00'],
    asNeeded: false,
    asNeededReason: '',
    food: 'after',
    chew: false,
    mustFinish: false,
    remaining: null,
    unitsPerDose: 1,
    alternateWith: null,
    notes: '',
    active: true,
    photoUri: null,
    createdAt: Date.now(),
    planHistory: [],
  };
}
