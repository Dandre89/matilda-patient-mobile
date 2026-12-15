// Ask Iris -- real chat against the live backend's /api/chatbot/completions
// endpoint, the exact same one the web app's CoachChatPanel.tsx calls.
// Text-only for v1 (no voice/TTS yet -- Darren's own framing was "not
// very UI heavy," and voice adds a real chunk of its own scope: audio
// playback, mic permission, the Voice Chat turn-taking loop the web app
// has). The system prompt, coach-context (real logged data), and
// generation-tone calibration are all handled server-side already --
// this screen just needs to send/receive messages.

import React, { useState, useRef, useCallback } from 'react';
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
import { Send } from 'lucide-react-native';
import { apiPost } from '../api/client';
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

export default function AskIrisScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);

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
      // Only role/content go to the backend -- it ignores a client-sent
      // system message entirely and rebuilds its own server-side (see
      // controller.js's own comment on this), so there's no point
      // sending one.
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
          <Text style={[styles.bubbleText, { color: isUser ? '#06161d' : colors.text }]}>{item.content}</Text>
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
  bubbleRow: { flexDirection: 'row', justifyContent: 'flex-start', marginBottom: Spacing.one },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '82%', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleError: { borderColor: '#ef5a5a', borderWidth: 1 },
  bubbleText: { fontSize: 15, lineHeight: 20 },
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
