import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { spacing, useColors } from '@/theme';

type Busy = 'google' | 'send' | 'verify' | null;

export default function SignInScreen() {
  const { t } = useTranslation('auth');
  const colors = useColors();
  const { signInGoogle, sendEmailCode, signInEmail } = useAuth();
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  const run = async (kind: Busy, job: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t('error'));
    } finally {
      setBusy(null);
    }
  };

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <Screen>
      <View style={styles.hero}>
        <Image source={require('../../assets/icon.png')} style={styles.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
        <AppText variant="title" style={styles.center}>
          {t('title')}
        </AppText>
        <AppText variant="body" muted style={styles.center}>
          {t('subtitle')}
        </AppText>
      </View>

      <Button label={t('google')} icon="logo-google" variant="primary" loading={busy === 'google'} disabled={busy !== null} onPress={() => void run('google', signInGoogle)} />

      <View style={styles.divider}>
        <View style={[styles.line, { backgroundColor: colors.hairline }]} />
        <AppText variant="caption" muted>
          {t('or')}
        </AppText>
        <View style={[styles.line, { backgroundColor: colors.hairline }]} />
      </View>

      {sentTo === null ? (
        <View style={styles.form}>
          <Input icon="mail-outline" placeholder={t('emailPlaceholder')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="send" onSubmitEditing={() => emailOk && void run('send', async () => { await sendEmailCode(email); setSentTo(email.trim()); })} />
          <Button label={t('sendCode')} icon="mail" disabled={!emailOk || busy !== null} loading={busy === 'send'} onPress={() => void run('send', async () => { await sendEmailCode(email); setSentTo(email.trim()); })} />
        </View>
      ) : (
        <View style={styles.form}>
          <AppText variant="body">{t('codeSent', { email: sentTo })}</AppText>
          <Input icon="key-outline" placeholder={t('codePlaceholder')} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={8} />
          <Button label={t('verify')} icon="log-in-outline" variant="primary" disabled={code.trim().length < 4 || busy !== null} loading={busy === 'verify'} onPress={() => void run('verify', () => signInEmail(sentTo, code))} />
          <Button label={t('otherEmail')} variant="ghost" onPress={() => { setSentTo(null); setCode(''); }} />
        </View>
      )}

      {error ? (
        <AppText variant="body" danger accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}

      <AppText variant="caption" muted style={styles.center}>
        {t('why')}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xl * 2, paddingBottom: spacing.lg },
  logo: { width: 96, height: 96, borderRadius: 24 },
  center: { textAlign: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: spacing.md },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  form: { gap: spacing.sm },
});
