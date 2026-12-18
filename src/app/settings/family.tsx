import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, View } from 'react-native';

import { appAlert } from '@/components/AppAlert';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Screen, Section } from '@/components/Screen';
import { useAuth } from '@/features/auth/AuthProvider';
import { ApiError, createInvite, getMe, inviteToken, joinFamily, listMembers, type FamilyMember } from '@/features/auth/api';
import { useMeds } from '@/features/meds/MedsProvider';
import { fmtClock } from '@/features/meds/describe';
import { currentFamily, switchFamily } from '@/features/sync/engine';
import { spacing } from '@/theme';

export default function FamilyScreen() {
  const { t } = useTranslation('settings');
  const { t: tc } = useTranslation('common');
  const db = useSQLiteContext();
  const { account, signOut } = useAuth();
  const { sync, syncNow } = useMeds();
  const [familyId, setFamilyId] = useState<string | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState<'invite' | 'join' | null>(null);

  const load = useCallback(async () => {
    const id = await currentFamily(db);
    setFamilyId(id);
    if (!id) return;
    const [me, list] = await Promise.all([getMe(), listMembers(id)]);
    setMembers(list.members);
    setIsOwner(me.families.some((f) => f.id === id && f.ownerUserId === me.user?.id));
  }, [db]);

  useEffect(() => {
    // load() sets state after the network answers, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch(() => undefined);
  }, [load, sync.lastAt]);

  const invite = async () => {
    if (!familyId) return;
    setBusy('invite');
    try {
      const { url } = await createInvite(familyId);
      await Share.share({ message: t('family.inviteMessage', { url }) });
    } catch (e) {
      appAlert(e instanceof ApiError && e.status === 403 ? t('family.onlyOwner') : String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(null);
    }
  };

  const join = async () => {
    const token = inviteToken(link);
    if (!token) {
      appAlert(t('family.badLink'));
      return;
    }
    setBusy('join');
    try {
      const { member } = await joinFamily(token);
      await switchFamily(db, member.familyId);
      setLink('');
      appAlert(t('family.joined'));
      await syncNow();
      await load();
    } catch (e) {
      appAlert(e instanceof ApiError && e.code === 'INVALID_OR_EXPIRED_INVITE' ? t('family.expired') : String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(null);
    }
  };

  const status = sync.busy
    ? tc('sync.syncing')
    : sync.error
      ? tc('sync.failed', { error: sync.error })
      : sync.lastAt
        ? tc('sync.last', { time: fmtClock(sync.lastAt) })
        : tc('sync.never');

  return (
    <Screen>
      <Section title={t('family.account')} icon="person-circle-outline" tint="heart">
        <AppText>{t('family.signedInAs', { email: account?.email ?? '' })}</AppText>
        <AppText variant="caption" muted danger={!!sync.error && !sync.busy}>
          {status}
        </AppText>
        <Button label={t('family.syncNow')} icon="sync-outline" loading={sync.busy} onPress={() => void syncNow()} />
      </Section>

      <Section title={t('family.members')} icon="people-outline" tint="sleep">
        {members.map((m) => (
          <View key={m.id} style={styles.member}>
            <AppText variant="bodyStrong">
              {m.name || m.email}
              {m.userId === account?.id ? ` (${t('family.you')})` : ''}
            </AppText>
            {m.email && m.name ? (
              <AppText variant="caption" muted>
                {m.email}
              </AppText>
            ) : null}
          </View>
        ))}
        {isOwner ? (
          <>
            <AppText variant="caption" muted>
              {t('family.inviteHint')}
            </AppText>
            <Button label={t('family.invite')} icon="share-outline" variant="primary" loading={busy === 'invite'} disabled={busy !== null || !familyId} onPress={() => void invite()} />
          </>
        ) : null}
      </Section>

      <Section title={t('family.join')} icon="enter-outline" tint="workouts">
        <AppText variant="caption" muted>
          {t('family.joinHint')}
        </AppText>
        <Input icon="link-outline" placeholder={t('family.joinPlaceholder')} value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} />
        <Button label={t('family.joinButton')} icon="checkmark" loading={busy === 'join'} disabled={busy !== null || !inviteToken(link)} onPress={() => void join()} />
      </Section>

      <Button
        label={t('family.signOut')}
        icon="log-out-outline"
        variant="destructive"
        onPress={() =>
          appAlert(t('family.signOut'), t('family.signOutConfirm'), [
            { text: tc('actions.cancel'), style: 'cancel' },
            { text: t('family.signOut'), style: 'destructive', onPress: () => void signOut() },
          ])
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  member: { gap: spacing.xs / 2 },
});
