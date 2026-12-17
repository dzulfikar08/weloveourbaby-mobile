import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Chip } from '@/components/Chip';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PressableScale } from '@/components/PressableScale';
import { PageHeader } from '@/components/Screen';
import { EmptyState } from '@/components/States';
import { callModel } from '@/features/ai/call';
import { useAiSettings } from '@/features/ai/settings';
import { AiError, type NeutralMessage } from '@/features/ai/types';
import { chatSystemPrompt, describePlan } from '@/features/meds/chatContext';
import { useMeds } from '@/features/meds/MedsProvider';
import { addChat, clearChat, loadChat, type ChatRow } from '@/features/meds/repo';
import { useLocale } from '@/i18n';
import { fontSize, spacing, useTheme } from '@/theme';

/** Turns kept in the request: enough for a follow-up, short enough to stay cheap. */
const HISTORY = 16;

export default function ChatScreen() {
  const { t } = useTranslation('chat');
  const locale = useLocale();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const { colors, radius, fonts } = useTheme();
  const ai = useAiSettings();
  const { people, meds, logs } = useMeds();
  const [messages, setMessages] = useState<ChatRow[]>([]);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const listRef = useRef<FlatList<ChatRow>>(null);
  const abort = useRef<AbortController | null>(null);
  const aiReady = !!ai.provider && ai.consent && !!ai.keySaved[ai.provider];

  useEffect(() => {
    void loadChat(db).then(setMessages);
  }, [db]);

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || streaming !== null) return;
      setDraft('');
      const mine = await addChat(db, 'user', question);
      const history = [...messages, mine].slice(-HISTORY);
      setMessages((m) => [...m, mine]);
      setStreaming('');
      abort.current = new AbortController();
      let answer = '';
      try {
        const plan = describePlan(people, meds, logs, Date.now());
        const reply = await callModel(
          {
            system: chatSystemPrompt(plan, locale),
            messages: history.map((m): NeutralMessage => (m.role === 'user' ? { role: 'user', content: m.content } : { role: 'assistant', content: m.content })),
            maxTokens: 1500,
            fast: true,
          },
          {
            signal: abort.current.signal,
            onDelta: (d) => {
              if (d.text) {
                answer += d.text;
                setStreaming(answer);
              }
            },
          },
        );
        answer = reply.text.trim() || answer.trim();
      } catch (e) {
        const kind = e instanceof AiError ? e.kind : 'network';
        answer = t('errors.prefix', { reason: t(`errors.${kind === 'blocked' ? 'blocked' : kind === 'badKey' ? 'badKey' : kind === 'quota' || kind === 'rateLimit' ? 'quota' : 'other'}`) });
      } finally {
        abort.current = null;
      }
      const theirs = await addChat(db, 'assistant', answer || t('errors.empty'));
      setMessages((m) => [...m, theirs]);
      setStreaming(null);
    },
    [db, messages, streaming, people, meds, logs, locale, t],
  );

  const suggestions = [t('suggest.now'), t('suggest.next'), t('suggest.missed'), t('suggest.recovery'), t('suggest.breastfeeding')];
  const data: ChatRow[] = streaming !== null ? [...messages, { id: 'streaming', role: 'assistant', content: streaming || '…', at: 0 }] : messages;

  return (
    <KeyboardAvoidingView style={[styles.fill, { backgroundColor: colors.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <PageHeader
          title={t('title')}
          caption={t('caption')}
          right={
            messages.length > 0 ? (
              <PressableScale onPress={() => setConfirmClear(true)} accessibilityRole="button" accessibilityLabel={t('clear')} style={styles.iconBtn}>
                <Ionicons name="trash-outline" size={22} color={colors.foreground} />
              </PressableScale>
            ) : undefined
          }
        />
      </View>

      {!aiReady ? (
        <View style={styles.pad}>
          <EmptyState icon="sparkles-outline" title={t('setup.title')} description={t('setup.body')} action={{ label: t('setup.action'), onPress: () => router.push('/settings/ai'), icon: 'key-outline' }} />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={data}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <View style={styles.empty}>
              <AppText muted>{t('empty')}</AppText>
            </View>
          }
          renderItem={({ item }) => {
            const mine = item.role === 'user';
            return (
              <View style={[styles.bubble, { borderRadius: radius.card, alignSelf: mine ? 'flex-end' : 'flex-start', backgroundColor: mine ? colors.primary : colors.card }]}>
                <AppText selectable color={mine ? colors.primaryForeground : colors.foreground}>
                  {item.content}
                </AppText>
              </View>
            );
          }}
        />
      )}

      {aiReady ? (
        <View style={[styles.composer, { paddingBottom: spacing.sm, borderTopColor: colors.hairline, backgroundColor: colors.background }]}>
          {messages.length === 0 && streaming === null ? (
            <View style={styles.suggestions}>
              {suggestions.map((s) => (
                <Chip key={s} label={s} selected={false} onPress={() => void send(s)} />
              ))}
            </View>
          ) : null}
          <View style={[styles.inputRow, { backgroundColor: colors.card, borderRadius: radius.input }]}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={t('placeholder')}
              placeholderTextColor={colors.mutedForeground}
              multiline
              style={[styles.input, { color: colors.foreground, fontFamily: fonts.regular }]}
            />
            <PressableScale
              onPress={() => (streaming !== null ? abort.current?.abort() : void send(draft))}
              accessibilityRole="button"
              accessibilityLabel={streaming !== null ? t('stop') : t('send')}
              style={[styles.send, { backgroundColor: colors.primary }]}>
              <Ionicons name={streaming !== null ? 'stop' : 'arrow-up'} size={20} color={colors.primaryForeground} />
            </PressableScale>
          </View>
          <AppText variant="caption" muted style={styles.note}>
            {t('note')}
          </AppText>
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirmClear}
        title={t('clearTitle')}
        message={t('clearBody')}
        confirmLabel={t('clear')}
        destructive
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false);
          void clearChat(db).then(() => setMessages([]));
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  pad: { paddingHorizontal: spacing.lg },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm, flexGrow: 1 },
  empty: { paddingVertical: spacing.xl },
  bubble: { maxWidth: '88%', paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  composer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, padding: spacing.xs, paddingLeft: spacing.md },
  input: { flex: 1, minHeight: 40, maxHeight: 140, fontSize: fontSize.base, paddingVertical: spacing.sm },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  note: { textAlign: 'center' },
});
