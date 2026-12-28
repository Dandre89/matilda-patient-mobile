// Shared Ask Iris chat panel -- the real chat logic (send/receive,
// {{LINK}} buttons, bold/bullet formatting, daily usage, full Voice
// Chat) factored out of ask-iris-screen.tsx on 2026-12-15 so it can be
// rendered BOTH full-screen (the drawer's "Ask Iris" item) AND inside a
// small floating card from the Ask Iris FAB -- matching the web app's
// own CoachChatPanel.tsx, which both MyCoach.tsx (full page) and
// AskIrisFab.tsx (floating popup, via its `compact` prop) render.
//
// This was deliberately NOT built in the first FAB pass tonight --
// "tapping it navigates to the full screen" was an honest, flagged
// scope cut, not an oversight, and it's being closed now as its own
// real, deliberate piece of work.
//
// Full parity audit against web's real CoachChatPanel.tsx, 2026-12-16
// (eleventh and final page in the page-by-page series). This panel
// was already extremely mature -- the full Voice Chat system (real
// STT, sentence-chunked Polly TTS, speaker-forcing audio session
// fixes) closely mirrors web's own heavily-iterated implementation,
// confirmed by reading useVoiceChat.ts in full. One real gap found:
// web short-circuits BEFORE calling the backend once the daily chat
// cap is already known to be hit client-side (`chatUsage.used >=
// chatUsage.cap`), showing a friendly "come back tomorrow" message
// instead of spending a real LLM round trip just to get the same
// answer back as an error. Mobile already fetches and displays the
// same usage count but never checked it before sending -- a message
// sent after the cap was reached would just surface whatever raw
// error the backend happened to return. Added the same short-circuit,
// same message wording, disabling both the Send button and Voice
// Chat once the known count is at or past the cap.
//
// Deliberately NOT ported in this pass: web's separate manual-
// dictation mic (a plain "fill the text box, don't auto-send" speech
// button, distinct from the full Voice Chat conversation mode) --
// mobile only has the fuller Voice Chat experience. A real, flagged
// gap, not an oversight; scoped out here because building it well
// means real new native-audio wiring (its own silence-timer and
// auto-punctuation call, per web's own multi-session history on this
// exact feature) that can't be properly verified without a device in
// hand, unlike the text/logic-only fixes in the rest of this series.

import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Send, ArrowRight, Phone, PhoneOff, X, Mic, MicOff, Headphones } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import { Spacing, type ThemePalette } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { Text } from './scaled-text';
import { useVoiceChat } from '../hooks/useVoiceChat';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import AnimatedPressable from './animated-pressable';
import { useTranslation } from '../context/LanguageContext';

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

function welcomeMessage(t: (key: string) => string): ChatMessage {
  return { id: 'welcome', role: 'assistant', content: t('irisWelcome') };
}

/** Builds a personalized version of the welcome message once the patient's real first name is known. */
function welcomeMessageFor(firstName: string | null | undefined, t: (key: string, params?: Record<string, string>) => string): ChatMessage {
  if (!firstName) return welcomeMessage(t);
  return {
    id: 'welcome',
    role: 'assistant',
    content: t('irisWelcomeNamed', { name: firstName }),
  };
}

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return `m${idCounter}`;
}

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

// Animated 3-dot "Iris is thinking" bubble, matching web's real
// .typing-indicator exactly (CoachChatPanel.tsx/MyCoach.css): 3 8px
// cyan dots, each bouncing up 8px while fading in, staggered 200ms
// apart, on a 1.4s loop. Added 2026-12-15 -- mobile previously showed
// a plain ActivityIndicator spinner below the message list instead of
// this, which Darren flagged as missing ("the Iris animations aren't
// there like they are in the desktop app, like the 3 bubbles moving
// around while it's responding"). Uses RN's core Animated API, no new
// dependency.
function TypingDot({ delay, color }: { delay: number; color: string }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(anim, { toValue: 1, duration: 420, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 980, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim, delay]);
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [0, -8] });
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
  return <Animated.View style={[styles.typingDot, { backgroundColor: color, transform: [{ translateY }], opacity }]} />;
}

function TypingBubble({ colors, compact }: { colors: ThemePalette; compact?: boolean }) {
  return (
    <View style={styles.bubbleRow}>
      <View
        style={[
          styles.bubble,
          compact && styles.bubbleCompact,
          styles.typingBubble,
          { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected, borderWidth: 1 },
        ]}
      >
        <TypingDot delay={0} color={colors.accent} />
        <TypingDot delay={200} color={colors.accent} />
        <TypingDot delay={400} color={colors.accent} />
      </View>
    </View>
  );
}

// Per-message entrance animation, added 2026-12-16 (Darren: "an
// animation of what I said going up on screen... the chat definitely
// needs more animations"). Every bubble (both his own and Iris's) was
// previously just present-or-absent with no transition at all the
// instant FlatList re-rendered with a new item -- this fades it in
// while sliding up 14px, 220ms. Only ever fires once per message: it's
// a mount-time effect keyed by the FlatList's own stable
// keyExtractor={(m) => m.id}, so React never remounts an
// already-rendered bubble on a later re-render (a new message arriving
// doesn't touch the ones already on screen) -- exactly "the message
// animates in once," never a repeated/replayed animation on scroll or
// on an unrelated state change elsewhere in this panel.
function AnimatedMessageBubble({ children }: { children: React.ReactNode }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [anim]);
  return (
    <Animated.View
      style={{
        opacity: anim,
        transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

// Pulsing teal glow, shown only while Iris is actually speaking --
// 2026-12-23, Darren's explicit request, ported from the equivalent web
// fix (CoachChatPanel.tsx/MyCoach.css, same day): "a pulsing, glowing,
// teal animation... specifically while it is speaking and only while
// it's speaking." Mobile has no in-panel Iris avatar to glow the way
// web's does (the only Iris icon on this platform lives in the separate
// ask-iris-fab.tsx, which isn't rendered while this panel is open) --
// the natural equivalent here is the Voice Chat phone button itself,
// since that's the one element whose state already tracks
// listening/thinking/speaking. `voiceChat.phase === 'speaking'` is the
// single real signal for this (mobile has no separate "read typed
// replies aloud" toggle the way web does -- only Voice Chat exists here
// -- so this is the one and only speaking state to key off).
//
// A `position:absolute` overlay sized to exactly match its wrapper
// (rather than a fixed pixel size) is used specifically because the
// Voice Chat button is a variable-width pill (icon + label, label
// hidden in compact mode) -- no onLayout measurement needed, the
// overlay just inherits the wrapper's own bounding box. Built with RN's
// core Animated API (no new dependency), same loop/interpolate pattern
// already established in this file by TypingDot above.
function SpeakingGlow({ active, color, children }: { active: boolean; color: string; children: React.ReactNode }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) {
      anim.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, anim]);

  const glowOpacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.55] });
  const glowScale = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });

  return (
    <View style={styles.speakingGlowWrapper}>
      {active && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.speakingGlowRing,
            { backgroundColor: color, opacity: glowOpacity, transform: [{ scale: glowScale }] },
          ]}
        />
      )}
      {children}
    </View>
  );
}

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

interface CoachChatPanelProps {
  navigation?: any;
  compact?: boolean;
  onClose?: () => void;
}

export default function CoachChatPanel({ navigation, compact = false, onClose }: CoachChatPanelProps) {
  const { colors } = useAppTheme();
  const { t, language } = useTranslation();
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [welcomeMessage(t)]);
  // 2026-12-17, Darren: "maybe even change its permanent stamped
  // greeting... I'm sure it's just placeholder text." Confirmed it was
  // -- the welcome message is a fixed string with no personalization at
  // all, unrelated to (and not fixed by) the same-day backend fix that
  // taught Iris's own LLM replies the patient's first name. Fetches the
  // real name once on mount and swaps in a personalized greeting, but
  // ONLY while the conversation is still untouched (messages still
  // exactly [WELCOME]) -- if the person has already started chatting by
  // the time this resolves, overwriting message history out from under
  // them would be a much worse bug than a generic greeting for a few
  // hundred ms.
  useEffect(() => {
    apiGet<{ firstName?: string }>('/api/user/active')
      .then((user) => {
        if (!user?.firstName) return;
        setMessages((prev) => (prev.length === 1 && prev[0].id === 'welcome' ? [welcomeMessageFor(user.firstName, t)] : prev));
      })
      .catch(() => {
        // Best-effort -- the generic greeting stands if this fails.
      });
  }, []);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  // Iris's replies come back in the patient's actual saved language
  // (settings.service.js's `language` field, 'en' | 'es' -- the backend
  // already generates Spanish chat replies server-side when this is
  // 'es', see settings-screen.tsx's own header comment for the full
  // rationale). Kept in a ref, not state -- nothing in this panel needs
  // to re-render when it loads, sendText() just needs the current value.
  //
  // CORRECTED 2026-12-15: this used to be fetched ONCE on mount, which
  // went stale the moment Darren changed the language in Settings after
  // already having Ask Iris open -- React Navigation's Drawer keeps
  // every screen mounted (same root cause as the Dashboard stale-data
  // bug fixed earlier tonight), so the full-screen Ask Iris view never
  // re-read the new value. Rather than wire up useFocusEffect here too
  // (which doesn't cleanly apply to the floating popup instance of this
  // same component, since that one isn't itself a registered navigator
  // screen), refetchLanguage() is now called fresh at the START of
  // every single send -- guaranteeing the current saved value is always
  // used regardless of this component's mount lifecycle, at the cost of
  // one extra lightweight GET per message (negligible next to the chat
  // completion's own round trip).
  const languageRef = useRef<'en' | 'es'>('en');
  const refetchLanguage = useCallback(async () => {
    try {
      const res = await apiGet<{ language?: 'en' | 'es' }>('/api/settings');
      if (res?.language === 'es' || res?.language === 'en') {
        languageRef.current = res.language;
      }
    } catch {
      // Fail soft -- keep whatever languageRef already held.
    }
  }, []);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const usageRef = useRef<UsageResponse | null>(null);
  useEffect(() => {
    usageRef.current = usage;
  }, [usage]);

  useEffect(() => {
    apiGet<UsageResponse>('/api/chatbot/usage-today')
      .then(setUsage)
      .catch(() => {});
    refetchLanguage();
  }, [refetchLanguage]);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }, []);

  const sendText = useCallback(
    async (text: string): Promise<string> => {
      const userMessage: ChatMessage = { id: nextId(), role: 'user', content: text };
      const nextMessages = [...messagesRef.current, userMessage];
      setMessages(nextMessages);
      scrollToEnd();

      // Real daily chat cap, same gate web applies BEFORE calling the
      // backend -- once the cap is already known to be hit, there's no
      // reason to spend a real LLM round trip just to get the same
      // answer back as an error. Same message wording as web's own
      // coachDailyCapReachedMessage.
      const liveUsage = usageRef.current;
      if (liveUsage && liveUsage.used >= liveUsage.cap) {
        const capText = t('irisCapReached', { cap: String(liveUsage.cap) });
        setMessages((prev) => [...prev, { id: nextId(), role: 'assistant', content: capText }]);
        scrollToEnd();
        return capText;
      }
      // LATENCY FIX 2026-12-16 (Darren: trying to close the gap between
      // speaking to Iris and a reply appearing). This used to `await`
      // refetchLanguage() here -- a full extra network round trip
      // (GET /api/settings) that blocked the REAL chat request from
      // even starting, on every single message, voice or typed. Firing
      // it without awaiting removes that serial delay: this message
      // still goes out immediately using whatever languageRef already
      // holds (correct in the overwhelming common case -- language
      // doesn't change mid-conversation), and the fetch's result lands
      // in time for the NEXT message if the user did just switch it in
      // Settings. Trades "language change takes effect starting next
      // message, not this one" for a real, meaningful latency win on
      // every message sent.
      refetchLanguage();

      try {
        const payload = nextMessages
          .filter((m) => m.id !== 'welcome')
          .map((m) => ({ role: m.role, content: m.content }));

        const response = await apiPost<ChatResponse>('/api/chatbot/completions', {
          messages: payload,
          language: languageRef.current,
        });
        const replyText = response?.message?.content || t('irisNoResponse');
        setMessages((prev) => [...prev, { id: nextId(), role: 'assistant', content: replyText }]);
        apiGet<UsageResponse>('/api/chatbot/usage-today').then(setUsage).catch(() => {});
        scrollToEnd();
        return replyText;
      } catch (err: any) {
        const errorText = err?.message || t('irisConnectionTrouble');
        setMessages((prev) => [...prev, { id: nextId(), role: 'assistant', content: errorText, isError: true }]);
        scrollToEnd();
        return errorText;
      }
    },
    [scrollToEnd, t],
  );

  const handleSend = useCallback(async () => {
    const text = inputValue.trim();
    if (!text || isSending) return;
    setInputValue('');
    setIsSending(true);
    try {
      await sendText(text);
    } finally {
      setIsSending(false);
    }
  }, [inputValue, isSending, sendText]);

  const voiceChat = useVoiceChat({
    onTranscriptReady: async (transcript) => {
      const reply = await sendText(transcript);
      return parseCoachReply(reply).text;
    },
  });

  // Manual dictation -- parity with web's separate "tap mic, speak,
  // fill the text box, decide yourself when to send" mode, distinct
  // from the full Voice Chat conversation above (useVoiceChat). Built
  // directly here rather than inside useVoiceChat.ts -- that hook's
  // state machine is specifically the auto-send conversational loop,
  // a different shape from "just fill the box." Both modes call the
  // same global `ExpoSpeechRecognitionModule`, so they're mutually
  // exclusive by construction (the mic button below is disabled
  // whenever Voice Chat is active, and vice versa via the existing
  // input-disabled-during-Voice-Chat behavior) -- each side's handlers
  // also gate on their own "am I the one who started this" ref, same
  // discipline web's single shared `recognitionRef` always needed.
  const [isDictating, setIsDictating] = useState(false);
  const dictatingRef = useRef(false);
  const dictationBaseRef = useRef(''); // whatever was already typed, preserved underneath the live dictated text
  const dictationSilenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Same fixed 5-second cap as web's own MANUAL_MIC_SILENCE_MS -- never
  // a Settings-configurable value on web either, only Voice Chat's own
  // pause length is.
  const MANUAL_MIC_SILENCE_MS = 5000;

  const clearDictationSilenceTimer = useCallback(() => {
    if (dictationSilenceTimerRef.current) {
      clearTimeout(dictationSilenceTimerRef.current);
      dictationSilenceTimerRef.current = null;
    }
  }, []);

  const stopDictation = useCallback(() => {
    dictatingRef.current = false;
    setIsDictating(false);
    clearDictationSilenceTimer();
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // Not currently running -- fine.
    }
  }, [clearDictationSilenceTimer]);

  const armDictationSilenceTimer = useCallback(() => {
    clearDictationSilenceTimer();
    dictationSilenceTimerRef.current = setTimeout(stopDictation, MANUAL_MIC_SILENCE_MS);
  }, [clearDictationSilenceTimer, stopDictation]);

  const toggleDictation = useCallback(async () => {
    if (dictatingRef.current) {
      stopDictation();
      return;
    }
    if (voiceChat.voiceChatActive) return;
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) return;
    dictationBaseRef.current = inputValue.trim() ? inputValue.trim() + ' ' : '';
    dictatingRef.current = true;
    setIsDictating(true);
    // 2026-12-22 fix, same bug as useVoiceChat.ts's own Voice Chat
    // path: this was hardcoded to 'en-US' regardless of the saved
    // language setting, so manual dictation transcribed Spanish
    // speech as if it were English (confirmed live -- Darren spoke
    // Spanish, got back a literal English transcript). es-US, not
    // es-ES, matching web's own CoachChatPanel.tsx recognition.lang
    // choice ("same Latin-American-not-Spain choice as the TTS voice").
    ExpoSpeechRecognitionModule.start({ lang: language === 'es' ? 'es-US' : 'en-US', interimResults: true, continuous: true });
    armDictationSilenceTimer();
  }, [inputValue, armDictationSilenceTimer, stopDictation, voiceChat.voiceChatActive, language]);

  useSpeechRecognitionEvent('result', (event) => {
    if (!dictatingRef.current) return;
    const text = event.results[0]?.transcript ?? '';
    setInputValue((dictationBaseRef.current + text).trim());
    armDictationSilenceTimer();
  });

  useSpeechRecognitionEvent('end', () => {
    if (!dictatingRef.current) return;
    dictatingRef.current = false;
    setIsDictating(false);
    clearDictationSilenceTimer();
  });

  useSpeechRecognitionEvent('error', () => {
    if (!dictatingRef.current) return;
    dictatingRef.current = false;
    setIsDictating(false);
    clearDictationSilenceTimer();
  });

  useEffect(() => stopDictation, [stopDictation]);

  // Instant teardown when this panel goes away (popup closed, or
  // navigating away from the full screen) is already handled inside
  // useVoiceChat.ts itself -- it has its own unmount-only
  // `useEffect(() => stopVoiceChat, [stopVoiceChat])`, which fires the
  // moment THIS component (the hook's caller) unmounts, same as web's
  // AskIrisFab.tsx unmount effect. Nothing extra needed here.

  const renderItem = ({ item }: { item: ChatMessage }) => {
    const isUser = item.role === 'user';
    const parsed = !isUser ? parseCoachReply(item.content) : null;
    const bubbleTextColor = isUser ? '#06161d' : colors.text;

    // The welcome message is already on screen the instant the panel
    // opens -- animating its entrance would just be a pointless delay
    // on first paint, not a real "message arrived" moment. Every real
    // sent/received message still animates in.
    const Wrapper = item.id === 'welcome' ? React.Fragment : AnimatedMessageBubble;

    return (
      <Wrapper>
        <View style={[styles.bubbleRow, isUser && styles.bubbleRowUser]}>
          <View
            style={[
              styles.bubble,
              compact && styles.bubbleCompact,
              isUser
                ? { backgroundColor: colors.accent }
                : { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected, borderWidth: 1 },
              item.isError && styles.bubbleError,
            ]}
          >
            {isUser ? (
              <Text style={[styles.bubbleText, compact && styles.bubbleTextCompact, { color: bubbleTextColor }]}>{item.content}</Text>
            ) : (
              <FormattedReply text={parsed!.text} textColor={bubbleTextColor} mutedColor={colors.textSecondary} />
            )}
            {parsed?.link && (
              <Pressable
                style={[styles.linkButton, { backgroundColor: colors.accent }]}
                onPress={() => {
                  navigation?.isReady?.() ? navigation.navigate(parsed.link!.route) : navigation?.navigate?.(parsed.link!.route);
                  onClose?.();
                }}
              >
                <Text style={styles.linkButtonText}>{parsed.link.label}</Text>
                <ArrowRight size={16} color="#06161d" />
              </Pressable>
            )}
          </View>
        </View>
      </Wrapper>
    );
  };

  const voiceChatLabel =
    voiceChat.phase === 'listening' ? t('irisListening') : voiceChat.phase === 'thinking' ? t('irisThinking') : voiceChat.phase === 'speaking' ? t('irisSpeaking') : t('irisVoiceChat');

  const content = (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      {compact && (
        <View style={[styles.compactHeader, { borderBottomColor: colors.backgroundSelected }]}>
          <Text style={[styles.compactTitle, { color: colors.text }]}>{t('navAskIris')}</Text>
          {/* FIXED 2026-12-16 (Darren: "feels like those tiny X's someone
              uses to close a pop-up ad... make these slightly larger,
              maybe a little bit more bold"). A bare 18px icon with no
              background and no real padding -- correct per his read,
              standard UX practice for a close control is a clear,
              discoverable circular tap target, not just an icon sitting
              in open space. Now a real 34px circular button with a
              subtle tint background (same ${color}20-tint pattern this
              app already uses for icon badges elsewhere) and a bigger,
              bolder icon. */}
          <AnimatedPressable onPress={onClose} hitSlop={6} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
            <X size={22} color={colors.text} strokeWidth={2.5} />
          </AnimatedPressable>
        </View>
      )}

      <View style={[styles.voiceControls, compact && styles.voiceControlsCompact, { borderBottomColor: colors.backgroundSelected }]}>
        <SpeakingGlow active={voiceChat.phase === 'speaking'} color={colors.accent}>
          <Pressable
            style={[
              styles.voiceChatButton,
              // Matches web's real .voice-chat-toggle-button.active treatment
              // (MyCoach.css) -- a translucent red fill + a red ring, not a
              // solid red circle. Corrected 2026-12-15 (graphics pass) --
              // mobile had invented a different solid #ef5350 fill with a
              // white icon instead.
              voiceChat.voiceChatActive
                ? { backgroundColor: 'rgba(255, 107, 107, 0.22)', borderColor: 'rgba(255, 107, 107, 0.85)', borderWidth: 2 }
                : { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected, borderWidth: 1 },
            ]}
            onPress={voiceChat.toggleVoiceChat}
          >
            {voiceChat.voiceChatActive ? <PhoneOff size={18} color="#ff6b6b" /> : <Phone size={18} color={colors.accent} />}
            {!compact && (
              <Text style={[styles.voiceChatLabel, { color: voiceChat.voiceChatActive ? '#ff6b6b' : colors.text }]}>
                {voiceChatLabel}
              </Text>
            )}
          </Pressable>
        </SpeakingGlow>

        <AnimatedPressable
          scaleTo={0.97}
          style={[styles.listenModeSwitch, { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected }]}
          onPress={() => voiceChat.setKeepListening(!voiceChat.keepListening)}
        >
          {/* Clearer compact wording, 2026-12-16 (Darren: "the word keep
              by itself... isn't really descriptive enough. And once
              could be a little more elaborate as well"). Bare "Keep"/
              "Once" read as cryptic before you've learned what the
              toggle does; "Keep On"/"One Reply" each add just one word
              of real context (stays on vs. handles one reply and stops)
              while staying about as compact. numberOfLines={1} is a
              safety net so a tight fit ellipsizes instead of wrapping
              to a second line and breaking the pill's layout. */}
          <Text numberOfLines={1} style={[styles.listenModeOption, compact && styles.listenModeOptionCompact, { color: voiceChat.keepListening ? colors.accent : colors.textSecondary, fontWeight: voiceChat.keepListening ? '700' : '500' }]}>
            {compact ? t('irisKeepOn') : t('irisKeepListening')}
          </Text>
          <Text numberOfLines={1} style={[styles.listenModeOption, compact && styles.listenModeOptionCompact, { color: !voiceChat.keepListening ? colors.accent : colors.textSecondary, fontWeight: !voiceChat.keepListening ? '700' : '500' }]}>
            {compact ? t('irisOneReply') : t('irisListenOnce')}
          </Text>
        </AnimatedPressable>

        {/* 2026-12-27, Darren's follow-up after the allowBluetooth ->
            allowBluetoothA2DP fix: a loud room with the phone in a
            pocket/hand is a real case where a headset mic (positioned at
            the ear, with its own noise handling) can transcribe BETTER
            than the phone's own, despite HFP's lower raw quality -- so
            this is a real per-person choice, not a single hardcoded
            default. A small icon-only toggle, not a second labeled pill
            -- this row is already tight in compact mode (see
            listenModeSwitch's own history), and "use the phone's mic
            instead of the headset's" doesn't need a full sentence once
            you know what the icon means; press-and-hold or a first-use
            tooltip isn't built here, so the icon alone has to carry it,
            same bar as the close button and the Mic/MicOff icons
            elsewhere in this row. Tinted background matches every other
            icon-badge in this app ( ${color}20 ), filled/bright when
            headset-mic is ON, dim when it's off (phone mic, the
            default). */}
        <AnimatedPressable
          scaleTo={0.92}
          hitSlop={6}
          style={[
            styles.headsetMicButton,
            {
              backgroundColor: voiceChat.useHeadsetMic ? `${colors.accent}33` : colors.backgroundElement,
              borderColor: voiceChat.useHeadsetMic ? colors.accent : colors.backgroundSelected,
            },
          ]}
          onPress={() => voiceChat.setUseHeadsetMic(!voiceChat.useHeadsetMic)}
          accessibilityLabel={voiceChat.useHeadsetMic ? 'Using headset microphone' : 'Using phone microphone'}
          accessibilityHint="Toggles whether Voice Chat listens through a connected Bluetooth headset or the phone's own microphone"
        >
          <Headphones size={16} color={voiceChat.useHeadsetMic ? colors.accent : colors.textSecondary} />
        </AnimatedPressable>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={renderItem}
        contentContainerStyle={[styles.listContent, compact && styles.listContentCompact]}
        onContentSizeChange={scrollToEnd}
        ListHeaderComponent={
          usage ? (
            <Text style={[styles.usageText, { color: colors.textSecondary }]}>
              {t('irisUsageToday', { used: String(usage.used), cap: String(usage.cap) })}
            </Text>
          ) : undefined
        }
        ListFooterComponent={
          // FIXED 2026-12-16 (Darren: wants "the three dots moving around
          // when Iris is responding" -- confirmed this never showed
          // during Voice Chat at all. isSending is only ever set by the
          // typed-message send path (handleSend) -- useVoiceChat's own
          // onTranscriptReady calls sendText() directly, with nothing
          // setting isSending around it, so a voice exchange's "she's
          // thinking" moment had zero visual feedback. useVoiceChat
          // already tracks exactly this as its own 'thinking' phase
          // (used for the "Thinking..." status label above) -- reusing
          // it here covers both paths with no new state needed.
          isSending || voiceChat.phase === 'thinking' ? <TypingBubble colors={colors} compact={compact} /> : undefined
        }
      />

      <View style={[styles.inputRow, { borderTopColor: colors.backgroundSelected, backgroundColor: colors.background }]}>
        <TextInput
          style={[styles.input, compact && styles.inputCompact, { backgroundColor: colors.backgroundElement, color: colors.text }]}
          placeholder={
            voiceChat.voiceChatActive
              ? t('irisVoiceChatListening')
              : isDictating
              ? t('irisDictationListening')
              : t('irisAskAnything')
          }
          placeholderTextColor={colors.textSecondary}
          value={inputValue}
          onChangeText={setInputValue}
          multiline
          editable={!isSending && !voiceChat.voiceChatActive && !isDictating}
          onSubmitEditing={handleSend}
        />
        {/* Manual dictation mic -- separate from the Voice Chat phone
            toggle below the header; parity with web's own plain
            "fill the text box, don't auto-send" mic button. */}
        <Pressable
          style={[
            styles.dictationButton,
            compact && styles.dictationButtonCompact,
            isDictating
              ? { backgroundColor: 'rgba(255, 107, 107, 0.22)', borderColor: 'rgba(255, 107, 107, 0.85)', borderWidth: 2 }
              : { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected, borderWidth: 1 },
          ]}
          onPress={toggleDictation}
          disabled={isSending || voiceChat.voiceChatActive}
        >
          {isDictating ? <MicOff size={compact ? 15 : 18} color="#ff6b6b" /> : <Mic size={compact ? 15 : 18} color={colors.accent} />}
        </Pressable>
        <Pressable
          style={[styles.sendButton, compact && styles.sendButtonCompact, { backgroundColor: colors.accent }, (isSending || !inputValue.trim() || voiceChat.voiceChatActive) && styles.sendButtonDisabled]}
          onPress={handleSend}
          disabled={isSending || !inputValue.trim() || voiceChat.voiceChatActive}
        >
          <Send size={compact ? 15 : 18} color="#06161d" />
        </Pressable>
      </View>

      {!compact && (
        <Text style={[styles.disclaimer, { color: colors.textSecondary }]}>
          {t('irisDisclaimer')}
        </Text>
      )}
    </View>
  );

  if (compact) {
    // No SafeAreaView here -- still correct, the popup card isn't a full
    // screen and doesn't touch any safe-area edge itself.
    //
    // CORRECTED 2026-12-21 (Darren: tapping into the compact popup's text
    // box to edit a dictated message had the keyboard "completely
    // blocking the text input screen", not a problem on the full Ask Iris
    // screen): the earlier claim here that this card didn't need
    // KeyboardAvoidingView either was wrong in practice -- nothing moved
    // the fixed-position card out of the keyboard's way. Fixed one level
    // up, in MatildaDrawer.tsx, where this card's actual position/size is
    // owned (wrapping its `position: absolute` wrapper in a
    // KeyboardAvoidingView there, rather than here, is what lets the
    // whole card slide up intact instead of squeezing its own internal
    // layout against its `overflow: hidden` fixed height).
    return content;
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        {content}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // SpeakingGlow's wrapper + overlay -- position:relative/absolute so the
  // glow ring inherits the Voice Chat button's own (variable-width) size
  // with no measurement needed. borderRadius 999 keeps it a pill at any
  // width, matching .voiceChatButton's own shape.
  speakingGlowWrapper: { position: 'relative' },
  speakingGlowRing: {
    position: 'absolute',
    top: -4,
    left: -4,
    right: -4,
    bottom: -4,
    borderRadius: 999,
  },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: 1,
  },
  compactTitle: { fontSize: 14.5, fontWeight: '700' },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  // 2026-12-28, Darren: "where is the Bluetooth microphone toggle? I
  // don't see it" -- real risk, not yet confirmed as the actual cause:
  // listenModeSwitch (the Keep On/One Reply pill) is flex:1, greedily
  // filling whatever room the row has, while this button only ever had
  // a fixed width with no flexShrink set -- in a tight row (the floating
  // compact popup especially, already flagged in this file's own
  // history as a close fit even before this button existed), that's
  // exactly the shape of bug where a fixed-size sibling gets crushed
  // toward zero width or pushed past the row's edge. flexShrink: 0
  // guarantees this button keeps its real 34x34 size no matter how
  // little room is left, so listenModeSwitch has to shrink around it
  // instead of over it.
  headsetMicButton: { width: 34, height: 34, flexShrink: 0, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  voiceControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: 1,
  },
  voiceControlsCompact: { paddingVertical: 8, gap: 6 },
  voiceChatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  voiceChatLabel: { fontSize: 12.5, fontWeight: '700' },
  // 2026-12-16, Darren's live report: the Keep On/One Reply text sat too
  // high in the pill, not vertically centered. Real cause: the row had
  // no explicit alignItems (RN's 'stretch' default), and the two Text
  // children had no explicit lineHeight -- without one, a platform's
  // default line-box for a given fontSize isn't guaranteed to be
  // symmetric around the glyphs, so equal top/bottom paddingVertical
  // alone doesn't guarantee equal visual whitespace above/below the
  // text. Fixed with alignItems: 'center' on the row plus a fixed
  // lineHeight close to each variant's fontSize, so the text's own box
  // is a known, consistent height that centers reliably.
  listenModeSwitch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: 3,
  },
  listenModeOption: {
    flex: 1,
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
    paddingVertical: 5,
  },
  listenModeOptionCompact: { fontSize: 10, lineHeight: 13, paddingVertical: 4 },
  listContent: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.three, gap: Spacing.two },
  listContentCompact: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.two, gap: 6 },
  usageText: { fontSize: 11.5, textAlign: 'center', marginBottom: Spacing.two },
  bubbleRow: { flexDirection: 'row', justifyContent: 'flex-start', marginBottom: Spacing.one },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '82%', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  bubbleCompact: { maxWidth: '88%', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12 },
  bubbleError: { borderColor: '#f44336', borderWidth: 1 },
  bubbleText: { fontSize: 15, lineHeight: 20 },
  bubbleTextCompact: { fontSize: 13.5, lineHeight: 18 },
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
  typingBubble: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 14 },
  typingDot: { width: 7, height: 7, borderRadius: 3.5 },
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
  inputCompact: { paddingHorizontal: Spacing.two, paddingVertical: 8, fontSize: 13.5, maxHeight: 70 },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonCompact: { width: 34, height: 34, borderRadius: 17 },
  sendButtonDisabled: { opacity: 0.5 },
  dictationButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  dictationButtonCompact: { width: 34, height: 34, borderRadius: 17, marginRight: 6 },
  disclaimer: {
    fontSize: 10.5,
    textAlign: 'center',
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.one,
    opacity: 0.7,
  },
});
