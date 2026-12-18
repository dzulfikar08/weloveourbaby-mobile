import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ChipRow } from '@/components/ChipRow';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Input } from '@/components/Input';
import { PressableScale } from '@/components/PressableScale';
import { PageHeader, Screen } from '@/components/Screen';
import { EmptyState } from '@/components/States';
import { callModel } from '@/features/ai/call';
import { useAiSettings } from '@/features/ai/settings';
import { AiError, type NeutralMessage } from '@/features/ai/types';
import { chatSystemPrompt, describePlan } from '@/features/meds/chatContext';
import { useMeds } from '@/features/meds/MedsProvider';
import { addChat, clearChat, loadChat, type ChatRow } from '@/features/meds/repo';
import { useLocale } from '@/i18n';
import { fontSize, spacing, useColors, useTheme } from '@/theme';

/** Turns kept in the request: enough for a follow-up, short enough to stay cheap. */
const HISTORY = 16;
/** The box grows to about five lines and then scrolls. */
const MAX_FIELD_HEIGHT = 22 * 5 + 26;

export default function ChatScreen() {
  const { t } = useTranslation('chat');
  const locale = useLocale();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const { colors, radius } = useTheme();
  const ai = useAiSettings();
  const { people, meds, logs } = useMeds();
  const [messages, setMessages] = useState<ChatRow[]>([]);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const listRef = useRef<FlatList<ChatRow>>(null);
  const abort = useRef<AbortController | null>(null);
  const aiReady = !!ai.provider && ai.consent && !!ai.keySaved[ai.provider];

  useEffect(() => {
    void loadChat(db).then((rows) => {
      setMessages(rows);
      setLoaded(true);
    });
  }, [db]);

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || streaming !== null) return;
      setDraft('');
      const mine = await addChat(db, 'user', question);
      const history = [...messages, mine].slice(-HISTORY);
      setMessages((m) => [...m, mine]);
      // Sending always shows the newest message, even when the list was scrolled up.
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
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
  // Newest first: the list is inverted, so the newest message sits at the bottom and a growing answer never moves what is above it.
  const data: ChatRow[] = (streaming !== null ? [...messages, { id: 'streaming', role: 'assistant' as const, content: streaming || '…', at: 0 }] : messages).toReversed();

  if (!aiReady) {
    return (
      <Screen title={t('title')} caption={t('caption')}>
        <EmptyState icon="sparkles-outline" title={t('setup.title')} description={t('setup.body')} action={{ label: t('setup.action'), onPress: () => router.push('/settings/ai'), icon: 'key-outline' }} />
      </Screen>
    );
  }

  const composer = (
    <Composer
      draft={draft}
      onChangeDraft={setDraft}
      suggestions={messages.length === 0 && streaming === null && draft.length === 0 ? suggestions : []}
      onSend={(text) => void send(text)}
      onStop={() => abort.current?.abort()}
      streaming={streaming !== null}
    />
  );

  const renderList = (padding: { paddingHorizontal: number; paddingTop: number; paddingBottom: number }) =>
    loaded && data.length === 0 ? (
      <View style={[styles.emptyWrap, { paddingHorizontal: padding.paddingHorizontal }]}>
        <EmptyState icon="chatbubbles-outline" title={t('emptyTitle')} description={t('empty')} />
      </View>
    ) : (
      <FlatList
        ref={listRef}
        data={data}
        inverted
        keyExtractor={(m) => m.id}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.list, { paddingHorizontal: padding.paddingHorizontal, paddingBottom: spacing.sm }]}
        ItemSeparatorComponent={Gap}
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
    );

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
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

      {/* The screen lifts the composer above the keyboard and, without it, above the floating tab bar. */}
      <Screen footer={composer} list={renderList}>
        {null}
      </Screen>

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
    </View>
  );
}

interface ComposerProps {
  draft: string;
  onChangeDraft: (text: string) => void;
  /** Suggestion chips: only on an empty chat with an empty box. */
  suggestions: string[];
  onSend: (text: string) => void;
  onStop: () => void;
  streaming: boolean;
}

/** Suggestions, the multiline box with send (Stop while answering) and the standing line under it. The screen's footer already clears the keyboard and the tab bar. */
function Composer({ draft, onChangeDraft, suggestions, onSend, onStop, streaming }: ComposerProps) {
  const { t } = useTranslation('chat');
  const colors = useColors();
  return (
    <View style={styles.composer}>
      {suggestions.length > 0 ? (
        <ChipRow items={suggestions.map((text) => ({ key: text, label: text, selected: false, onPress: () => onSend(text) }))} fadeColor={colors.background} />
      ) : null}
      <View style={styles.inputRow}>
        <View style={styles.grow}>
          <Input value={draft} onChangeText={onChangeDraft} placeholder={t('placeholder')} accessibilityLabel={t('placeholder')} multiline style={styles.field} />
        </View>
        {streaming ? (
          <Button label={t('stop')} variant="secondary" icon="stop" iconOnly onPress={onStop} />
        ) : (
          <Button label={t('send')} variant="primary" icon="arrow-up" iconOnly disabled={draft.trim().length === 0} onPress={() => onSend(draft)} />
        )}
      </View>
      <AppText variant="caption" muted style={styles.note}>
        {t('note')}
      </AppText>
    </View>
  );
}

const Gap = () => <View style={styles.gap} />;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  list: { paddingTop: spacing.sm },
  gap: { height: spacing.sm },
  emptyWrap: { flex: 1, justifyContent: 'center' },
  bubble: { maxWidth: '88%', paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  composer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xs, gap: spacing.sm },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  grow: { flex: 1 },
  field: { maxHeight: MAX_FIELD_HEIGHT, paddingVertical: 13, textAlignVertical: 'center' },
  note: { textAlign: 'center', fontSize: fontSize.xs },
});
