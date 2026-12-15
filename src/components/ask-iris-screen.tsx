// Ask Iris -- real chat against the live backend's /api/chatbot/completions
// endpoint, the exact same one the web app's CoachChatPanel.tsx calls.
// The system prompt, coach-context (real logged data), and generation-
// tone calibration are all handled server-side already -- this screen
// just needs to send/receive messages and render what comes back the
// same way the web app does:
//   - {{LINK:pagekey|Label}} tokens become real teal buttons that
//     navigate to the matching drawer screen (same page-key list as
//     VALID_COACH_LINK_PAGES in CoachChatPanel.tsx), never shown as raw
//     text
//   - "- " bullet lines render as real bullets, **bold** as real bold
//   - the daily chat-usage cap ("N of 20 today") shown the same way
// Voice/TTS is deliberately NOT in this pass -- real, separate scope
// (mic permission, audio playback, the whole Voice Chat turn-taking
// state machine), flagged to Darren rather than built silently.

import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Send, ArrowRight } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import { Colors, Spacing } from '../constants/theme';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
}
interface ChatResponse {
  message: { content: string };
}
interface UsageResponse {
  used: number;
  cap: number;
}

const WELCOME: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content: "Hello, I'm Iris, your health coach. How can I help you today?",
};

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return `m${idCounter}`;
}

// Same page-key list as CoachChatPanel.tsx's VALID_COACH_LINK_PAGES,
// mapped to this app's own drawer route names (src/navigation/
// MatildaDrawer.tsx) instead of the web app's page-switch keys.
const LINK_PAGE_TO_ROUTE: Record<string, string> = {
  dashboard: 'Dashboard',
  progress: 'Progress',
  documents: 'Documents',
  charts: 'Charts',
  bloodpressure: 'BloodPressure',
  activitylog: 'ActivityLog',
  sleep: 'Sleep',
  foodlog: 'FoodLog',
  insights: 'Insights',
  settings: 'Settings',
  account: 'Account',
};

const LINK_PATTERN = /\{\{LINK:([a-zA-Z]+)\|([^{}]+)\}\}/g;

interface ParsedReply {
  text: string;
  link: { route: string; label: string } | null;
}

function parseCoachReply(raw: string): ParsedReply {
  let link: ParsedReply['link'] = null;
  const text = raw
    .replace(LINK_PATTERN, (_match, page: string, label: string) => {
      const key = page.trim().toLowerCase();
      const route = LINK_PAGE_TO_ROUTE[key];
      if (!link && route) {
        link = { route, label: label.trim() };
      }
      return '';
    })
    .trim();
  return { text, link };
}

// Renders one line as a Text with **bold** spans turned into real bold,
// matching CoachChatPanel.tsx's renderBoldSpans -- RN nests <Text> for
// inline styling rather than using <strong>.
function BoldLine({ line, style }: { line: string; style: any }) {
  const parts = line.split(/\*\*(.+?)\*\*/g);
  return (
    <Text style={style}>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={styles.bold}>{part}</Text>
        ) : (
          part.replace(/\*\*/g, '')
        ),
      )}
    </Text>
  );
}

// Same "- "/"•"/"*" bullet-line detection as renderFormattedText, just
// rendered as View rows instead of a real <ul>/<li>.
function FormattedReply({ text, textColor, mutedColor }: { text: string; textColor: string; mutedColor: string }) {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  const nodes: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (key: string) => {
    if (bulletBuffer.length === 0) return;
    const items = bulletBuffer;
    nodes.push(
      <View key={key} style={styles.bulletList}>
        {items.map((item, i) => (
          <View key={i} style={styles.bulletRow}>
            <Text style={[styles.bulletMark, { color: mutedColor }]}>{'•'}</Text>
            <BoldLine line={item} style={[styles.bubbleText, { color: textColor, flex: 1 }]} />
          </View>
        ))}
      </View>,
    );
    bulletBuffer = [];
  };

  lines.forEach((line, idx) => {
    const bulletMatch = line.match(/^\s*[-•*]\s+(.*)$/);
    if (bulletMatch) {
      bulletBuffer.push(bulletMatch[1]);
    } else {
      flushBullets(`ul-${idx}`);
      nodes.push(<BoldLine key={`p-${idx}`} line={line} style={[styles.bubbleText, { color: textColor }]} />);
    }
  });
  flushBullets('ul-end');

  return <>{nodes}</>;
}

export default function AskIrisScreen({ navigation }: any) {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [usage, setUsage] = useState<UsageResponse | null>(null);

  useEffect(() => {
    apiGet<UsageResponse>('/api/chatbot/usage-today')
      .then(setUsage)
      .catch(() => {});
  }, []);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }, []);

  const handleSend = useCallback(async () => {
    const text = inputValue.trim();
    if (!text || isSending) return;

    const userMessage: ChatMessage = { id: nextId(), role: 'user', content: text };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInputValue('');
    setIsSending(true);
    scrollToEnd();

    try {
      const payload = nextMessages
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));

      const response = await apiPost<ChatResponse>('/api/chatbot/completions', {
        messages: payload,
        language: 'en',
      });

      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: 'assistant', content: response?.message?.content || "I didn't get a response. Please try again." },
      ]);
      apiGet<UsageResponse>('/api/chatbot/usage-today').then(setUsage).catch(() => {});
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: 'assistant', content: err?.message || "I'm having trouble connecting right now.", isError: true },
      ]);
    } finally {
      setIsSending(false);
      scrollToEnd();
    }
  }, [inputValue, isSending, messages, scrollToEnd]);

  const renderItem = ({ item }: { item: ChatMessage }) => {
    const isUser = item.role === 'user';
    const parsed = !isUser ? parseCoachReply(item.content) : null;
    const bubbleTextColor = isUser ? '#06161d' : colors.text;

    return (
      <View style={[styles.bubbleRow, isUser && styles.bubbleRowUser]}>
        <View
          style={[
            styles.bubble,
            isUser
              ? { backgroundColor: colors.accent }
              : { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected, borderWidth: 1 },
            item.isError && styles.bubbleError,
          ]}
        >
          {isUser ? (
            <Text style={[styles.bubbleText, { color: bubbleTextColor }]}>{item.content}</Text>
          ) : (
            <FormattedReply text={parsed!.text} textColor={bubbleTextColor} mutedColor={colors.textSecondary} />
          )}
          {parsed?.link && (
            <Pressable
              style={[styles.linkButton, { backgroundColor: colors.accent }]}
              onPress={() => navigation?.navigate(parsed.link!.route)}
            >
              <Text style={styles.linkButtonText}>{parsed.link.label}</Text>
              <ArrowRight size={14} color="#06161d" />
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onContentSizeChange={scrollToEnd}
          ListHeaderComponent={
            usage ? (
              <Text style={[styles.usageText, { color: colors.textSecondary }]}>
                {usage.used} of {usage.cap} messages today
              </Text>
            ) : undefined
          }
        />

        {isSending && (
          <View style={styles.typingRow}>
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={[styles.typingText, { color: colors.textSecondary }]}>Iris is thinking...</Text>
          </View>
        )}

        <View style={[styles.inputRow, { borderTopColor: colors.backgroundSelected, backgroundColor: colors.background }]}>
          <TextInput
            style={[styles.input, { backgroundColor: colors.backgroundElement, color: colors.text }]}
            placeholder="Ask Iris anything..."
            placeholderTextColor={colors.textSecondary}
            value={inputValue}
            onChangeText={setInputValue}
            multiline
            editable={!isSending}
            onSubmitEditing={handleSend}
          />
          <Pressable
            style={[styles.sendButton, { backgroundColor: colors.accent }, (isSending || !inputValue.trim()) && styles.sendButtonDisabled]}
            onPress={handleSend}
            disabled={isSending || !inputValue.trim()}
          >
            <Send size={18} color="#06161d" />
          </Pressable>
        </View>

        <Text style={[styles.disclaimer, { color: colors.textSecondary }]}>
          Iris is an AI coach, not a medical professional. Always confirm with your doctor before making health decisions.
        </Text>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  listContent: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.three, gap: Spacing.two },
  usageText: { fontSize: 11.5, textAlign: 'center', marginBottom: Spacing.two },
  bubbleRow: { flexDirection: 'row', justifyContent: 'flex-start', marginBottom: Spacing.one },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '82%', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  bubbleError: { borderColor: '#ef5a5a', borderWidth: 1 },
  bubbleText: { fontSize: 15, lineHeight: 20 },
  bold: { fontWeight: '700' },
  bulletList: { gap: 4 },
  bulletRow: { flexDirection: 'row', gap: 6 },
  bulletMark: { fontSize: 15, lineHeight: 20 },
  linkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 4,
  },
  linkButtonText: { color: '#06161d', fontSize: 13, fontWeight: '700' },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.three,
    paddingBottom: 4,
  },
  typingText: { fontSize: 13 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 120,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: { opacity: 0.5 },
  disclaimer: {
    fontSize: 10.5,
    textAlign: 'center',
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.one,
    opacity: 0.7,
  },
});
