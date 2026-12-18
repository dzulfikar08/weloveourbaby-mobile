import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { appAlert } from '@/components/AppAlert';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { NavRow } from '@/components/NavRow';
import { Screen, Section } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { PROVIDERS } from '@/features/ai/providers';
import { useAiSettings } from '@/features/ai/settings';
import { useAuth } from '@/features/auth/AuthProvider';
import { OtaSection } from '@/features/updates';
import { useMeds } from '@/features/meds/MedsProvider';
import { askNotificationPermission, notificationsAllowed, rescheduleAll, testReminder } from '@/features/meds/notifications';
import { LOCALE_NAMES, LOCALE_PREFS, type LocalePref } from '@/i18n';
import { getLocalePref, setLocalePref } from '@/i18n/native';
import { spacing, THEMES, useTheme } from '@/theme';
import type { ThemeId } from '@/theme';

const REPO_URL = 'https://github.com/dzulfikar08/weloveourbaby-mobile';
/** Soft themes that suit the app; the rest of JoyoFit's themes stay available in code. */
const THEME_CHOICES: ThemeId[] = ['peach', 'sakura', 'lavender', 'matcha', 'ocean', 'classic', 'amoled'];

export default function SettingsScreen() {
  const { t } = useTranslation('settings');
  const ai = useAiSettings();
  const { theme, applyThemeAndRestart } = useTheme();
  const { meds, logs, people } = useMeds();
  const { account } = useAuth();
  const [pref, setPref] = useState<LocalePref>(getLocalePref());
  const [allowed, setAllowed] = useState(true);

  useEffect(() => {
    void notificationsAllowed().then(setAllowed);
  }, []);

  const replan = async () => {
    const ok = await askNotificationPermission();
    setAllowed(ok);
    if (!ok) {
      appAlert(t('notifications.deniedTitle'), t('notifications.deniedBody'));
      return;
    }
    const n = await rescheduleAll(meds, logs, people);
    appAlert(t('notifications.replanned', { count: n }));
  };

  return (
    <Screen title={t('title')}>
      <Section title={t('sections.family')} icon="people-outline" tint="heart">
        <NavRow icon="person-circle-outline" title={t('family.row')} subtitle={account?.email} onPress={() => router.push('/settings/family')} />
        <NavRow icon="person-outline" title={t('people.title')} subtitle={people.map((p) => p.name).join(', ')} onPress={() => router.push('/settings/people')} />
      </Section>

      <Section title={t('sections.ai')} icon="sparkles-outline" tint="sleep">
        <NavRow
          icon="key-outline"
          title={t('ai.title')}
          subtitle={ai.provider && ai.keySaved[ai.provider] ? t('ai.connected', { provider: PROVIDERS[ai.provider].id }) : t('ai.notSet')}
          onPress={() => router.push('/settings/ai')}
        />
      </Section>

      <Section title={t('sections.notifications')} icon="notifications-outline" tint="workouts">
        <AppText muted>{allowed ? t('notifications.on') : t('notifications.off')}</AppText>
        <Button label={allowed ? t('notifications.replan') : t('notifications.enable')} icon="refresh" variant="secondary" onPress={() => void replan()} />
        <Button label={t('notifications.test')} icon="notifications-outline" variant="ghost" onPress={() => void testReminder().then(() => appAlert(t('notifications.testSent')))} />
      </Section>

      <Section title={t('sections.language')} icon="language-outline">
        <Segmented
          options={LOCALE_PREFS.map((p) => ({ value: p, label: p === 'auto' ? t('language.auto') : LOCALE_NAMES[p] }))}
          value={pref}
          onChange={(p) => {
            setPref(p);
            setLocalePref(p);
          }}
        />
      </Section>

      <Section title={t('sections.theme')} icon="color-palette-outline">
        <View style={styles.chips}>
          {THEMES.filter((th) => THEME_CHOICES.includes(th.id)).map((th) => (
            <Chip key={th.id} label={t(`theme.${th.id as 'peach'}`, { defaultValue: th.id })} selected={theme.id === th.id} onPress={() => void applyThemeAndRestart(th.id)} />
          ))}
        </View>
      </Section>

      <Section title={t('sections.about')} icon="information-circle-outline">
        <AppText>{t('about.body')}</AppText>
        <AppText variant="caption" muted>
          {t('about.disclaimer')}
        </AppText>
        <NavRow icon="logo-github" title={t('about.source')} subtitle={REPO_URL.replace('https://', '')} onPress={() => void WebBrowser.openBrowserAsync(REPO_URL)} />
        <AppText variant="caption" muted>
          {t('about.version', { version: Constants.expoConfig?.version ?? '?' })}
        </AppText>
      </Section>

      <OtaSection />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
