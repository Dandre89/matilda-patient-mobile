// Insights -- real list from the live backend, same categories/severity
// colors/icons as the web app's Insights.tsx. Tapping an unread insight
// marks it read for real (POST /api/insights/:id/read); there is no
// backend "mark unread" endpoint (same constraint the web app documents
// in InsightsContext.tsx), so toggling back to unread here is local-
// display-only too, matching that behavior exactly rather than silently
// diverging from it.

import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Apple, Footprints, Moon, Lightbulb, AlertCircle, AlertTriangle, CheckCircle, Info } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import { Colors, Spacing } from '../constants/theme';

type InsightCategory = 'diet' | 'activity' | 'sleep' | 'general';
type InsightSeverity = 'alert' | 'warning' | 'success' | 'info';

interface Insight {
  id: number;
  category: InsightCategory;
  severity: InsightSeverity;
  title: string;
  message: string;
  read: boolean;
  created_at?: string;
}
interface Envelope<T> { success: boolean; data: T }

const TABS: { id: InsightCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'diet', label: 'Diet' },
  { id: 'activity', label: 'Activity' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'general', label: 'Alerts' },
];

// Same colors as Insights.css's getSeverityColor.
const SEVERITY_COLOR: Record<InsightSeverity, string> = {
  alert: '#ff5252',
  warning: '#ffa726',
  success: '#66bb6a',
  info: '#00bcd4',
};

function CategoryIcon({ category, size, color }: { category: InsightCategory; size: number; color: string }) {
  switch (category) {
    case 'diet':
      return <Apple size={size} color={color} />;
    case 'activity':
      return <Footprints size={size} color={color} />;
    case 'sleep':
      return <Moon size={size} color={color} />;
    default:
      return <Lightbulb size={size} color={color} />;
  }
}

function SeverityIcon({ severity, size, color }: { severity: InsightSeverity; size: number; color: string }) {
  switch (severity) {
    case 'alert':
      return <AlertCircle size={size} color={color} />;
    case 'warning':
      return <AlertTriangle size={size} color={color} />;
    case 'success':
      return <CheckCircle size={size} color={color} />;
    default:
      return <Info size={size} color={color} />;
  }
}

export default function InsightsScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];

  const [insights, setInsights] = useState<Insight[]>([]);
  const [activeTab, setActiveTab] = useState<InsightCategory | 'all'>('all');
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(() => {
    return apiGet<Envelope<Insight[]>>('/api/insights')
      .then((res) => setInsights(res?.data ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  const markRead = useCallback((id: number) => {
    setInsights((prev) => prev.map((ins) => (ins.id === id ? { ...ins, read: true } : ins)));
    apiPost(`/api/insights/${id}/read`).catch(() => {});
  }, []);

  const markAllFilteredRead = useCallback(() => {
    const toMark = insights.filter((ins) => !ins.read && (activeTab === 'all' || ins.category === activeTab));
    setInsights((prev) =>
      prev.map((ins) => (toMark.some((t) => t.id === ins.id) ? { ...ins, read: true } : ins)),
    );
    toMark.forEach((ins) => apiPost(`/api/insights/${ins.id}/read`).catch(() => {}));
  }, [insights, activeTab]);

  const filtered = activeTab === 'all' ? insights : insights.filter((ins) => ins.category === activeTab);
  const hasUnreadInFilter = filtered.some((ins) => !ins.read);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <View style={[styles.tabRow, { borderBottomColor: colors.backgroundSelected }]}>
          <FlatList
            horizontal
            data={TABS}
            keyExtractor={(t) => t.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabList}
            renderItem={({ item }) => {
              const active = activeTab === item.id;
              return (
                <Pressable
                  style={[styles.tab, active ? { backgroundColor: colors.accent } : { backgroundColor: colors.backgroundElement }]}
                  onPress={() => setActiveTab(item.id)}
                >
                  <Text style={[styles.tabLabel, { color: active ? '#06161d' : colors.text }]}>{item.label}</Text>
                </Pressable>
              );
            }}
          />
        </View>

        {hasUnreadInFilter && (
          <Pressable style={styles.markAllRow} onPress={markAllFilteredRead}>
            <Text style={[styles.markAllText, { color: colors.accent }]}>Mark all as read</Text>
          </Pressable>
        )}

        {isLoading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.centered}>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No insights here yet.</Text>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(ins) => String(ins.id)}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const severityColor = SEVERITY_COLOR[item.severity];
              return (
                <Pressable
                  style={[
                    styles.card,
                    { backgroundColor: colors.backgroundElement, borderLeftColor: severityColor },
                    !item.read && styles.cardUnread,
                  ]}
                  onPress={() => !item.read && markRead(item.id)}
                >
                  <View style={styles.cardHeader}>
                    <View style={[styles.categoryBadge, { backgroundColor: `${severityColor}1f` }]}>
                      <CategoryIcon category={item.category} size={16} color={severityColor} />
                    </View>
                    <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {!item.read && <View style={[styles.unreadDot, { backgroundColor: colors.accent }]} />}
                  </View>
                  <Text style={[styles.cardMessage, { color: colors.textSecondary }]} numberOfLines={3}>
                    {item.message}
                  </Text>
                  <View style={styles.severityRow}>
                    <SeverityIcon severity={item.severity} size={12} color={severityColor} />
                    <Text style={[styles.severityLabel, { color: severityColor }]}>{item.severity}</Text>
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  tabRow: { borderBottomWidth: 1 },
  tabList: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 8 },
  tab: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  tabLabel: { fontSize: 13, fontWeight: '600' },
  markAllRow: { alignItems: 'flex-end', paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  markAllText: { fontSize: 13, fontWeight: '600' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 14 },
  listContent: { padding: Spacing.three, gap: Spacing.two },
  card: {
    borderRadius: 12,
    borderLeftWidth: 3,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: 6,
    marginBottom: Spacing.two,
  },
  cardUnread: { opacity: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  categoryBadge: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { flex: 1, fontSize: 14.5, fontWeight: '700' },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  cardMessage: { fontSize: 13, lineHeight: 18 },
  severityRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  severityLabel: { fontSize: 10.5, fontWeight: '700', textTransform: 'uppercase' },
});
