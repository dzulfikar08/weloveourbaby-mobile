import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Field } from '@/components/Input';
import { Screen, Section } from '@/components/Screen';
import { Notice } from '@/components/States';
import { SwitchRow } from '@/components/SwitchRow';
import { callModel } from '@/features/ai/call';
import { cleanPastedKey, maskKey } from '@/features/ai/keyVault';
import { PROVIDER_ORDER, PROVIDERS } from '@/features/ai/providers';
import { keyVault, modelFor, updateAiSettings, useAiSettings } from '@/features/ai/settings';
import { AiError, type ProviderId } from '@/features/ai/types';
import { spacing } from '@/theme';

const NAMES: Record<ProviderId, string> = { openrouter: 'OpenRouter', openai: 'OpenAI', anthropic: 'Anthropic (Claude)', gemini: 'Google Gemini', custom: 'Custom' };

export default function AiSettingsScreen() {
  const { t } = useTranslation('settings');
  const s = useAiSettings();
  const provider = s.provider;
  const [key, setKey] = useState('');
  const [savedMask, setSavedMask] = useState<string | null>(null);
  const [test, setTest] = useState<{ busy: boolean; result: string | null; ok: boolean }>({ busy: false, result: null, ok: false });

  useEffect(() => {
    void (provider ? keyVault.get(provider) : Promise.resolve(null)).then((k) => setSavedMask(k ? maskKey(k) : null));
  }, [provider]);

  const choose = (p: ProviderId) => {
    setKey('');
    setTest({ busy: false, result: null, ok: false });
    updateAiSettings({ provider: p });
  };

  const saveKey = async () => {
    if (!provider) return;
    const clean = cleanPastedKey(key);
    if (!clean) return;
    await keyVault.set(provider, clean);
    updateAiSettings({ keySaved: { ...s.keySaved, [provider]: true } });
    setSavedMask(maskKey(clean));
    setKey('');
  };

  const removeKey = async () => {
    if (!provider) return;
    await keyVault.delete(provider);
    const next = { ...s.keySaved };
    delete next[provider];
    updateAiSettings({ keySaved: next });
    setSavedMask(null);
  };

  const runTest = async () => {
    setTest({ busy: true, result: null, ok: false });
    try {
      const reply = await callModel({ system: 'Reply with the single word OK.', messages: [{ role: 'user', content: 'Test' }], maxTokens: 20, fast: true });
      setTest({ busy: false, result: t('aiSetup.testOk', { reply: reply.text.trim().slice(0, 40) }), ok: true });
    } catch (e) {
      const detail = e instanceof AiError ? `${e.kind}${e.status ? ` ${e.status}` : ''}${e.detail ? `: ${e.detail.slice(0, 160)}` : ''}` : String(e);
      setTest({ busy: false, result: t('aiSetup.testFail', { detail }), ok: false });
    }
  };

  const preset = provider ? PROVIDERS[provider] : null;

  return (
    <Screen>
      <AppText muted>{t('aiSetup.intro')}</AppText>

      <Section title={t('aiSetup.provider')} icon="cloud-outline">
        <View style={styles.chips}>
          {PROVIDER_ORDER.map((p) => (
            <Chip key={p} label={NAMES[p]} selected={provider === p} onPress={() => choose(p)} />
          ))}
        </View>
        {preset?.keyUrl ? <Button label={t('aiSetup.getKey')} icon="open-outline" variant="ghost" onPress={() => void WebBrowser.openBrowserAsync(preset.keyUrl!)} /> : null}
        {preset?.freeTierTrainsOnData ? <Notice tone="danger">{t('aiSetup.freeTier')}</Notice> : null}
      </Section>

      {provider && preset ? (
        <>
          {preset.customUrl ? (
            <Section title={t('aiSetup.endpoint')} icon="link-outline">
              <Field label={t('aiSetup.baseUrl')} value={s.customBaseUrl} onChangeText={(customBaseUrl) => updateAiSettings({ customBaseUrl })} autoCapitalize="none" autoCorrect={false} placeholder="https://..." />
            </Section>
          ) : null}

          <Section title={t('aiSetup.key')} icon="key-outline">
            {savedMask ? <AppText>{t('aiSetup.keySaved', { mask: savedMask })}</AppText> : null}
            <Field
              label={savedMask ? t('aiSetup.replaceKey') : t('aiSetup.pasteKey')}
              value={key}
              onChangeText={setKey}
              placeholder={preset.keyPlaceholder}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
            <Button label={t('aiSetup.saveKey')} icon="lock-closed-outline" disabled={!key.trim()} onPress={() => void saveKey()} />
            {savedMask ? <Button label={t('aiSetup.removeKey')} variant="ghost" onPress={() => void removeKey()} /> : null}
            <AppText variant="caption" muted>
              {t('aiSetup.keyPrivacy')}
            </AppText>
          </Section>

          <Section title={t('aiSetup.model')} icon="hardware-chip-outline">
            <Field
              label={t('aiSetup.modelId')}
              hint={t('aiSetup.modelHint')}
              value={s.models[provider] ?? ''}
              placeholder={modelFor(s, provider)}
              onChangeText={(v) => updateAiSettings({ models: { ...s.models, [provider]: v.trim() } })}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.chips}>
              {preset.suggested.map((m) => (
                <Chip key={m} label={m} selected={modelFor(s, provider) === m} onPress={() => updateAiSettings({ models: { ...s.models, [provider]: m } })} />
              ))}
            </View>
          </Section>
        </>
      ) : null}

      <Section title={t('aiSetup.consentTitle')} icon="shield-checkmark-outline" tint="steps">
        <AppText>{t('aiSetup.consentBody', { provider: provider ? NAMES[provider] : '-' })}</AppText>
        <SwitchRow label={t('aiSetup.consentAgree')} value={s.consent} onValueChange={(consent) => updateAiSettings({ consent })} />
      </Section>

      <Button label={t('aiSetup.test')} icon="flash-outline" variant="secondary" loading={test.busy} disabled={!provider || !s.consent || !savedMask} onPress={() => void runTest()} />
      {test.result ? <Notice tone={test.ok ? 'info' : 'danger'}>{test.result}</Notice> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
