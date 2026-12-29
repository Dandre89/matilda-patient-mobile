// Insights -- real list from the live backend, same categories/severity
// colors/icons as the web app's Insights.tsx. Tapping an unread insight
// marks it read for real (POST /api/insights/:id/read); there is no
// backend "mark unread" endpoint (same constraint the web app documents
// in InsightsContext.tsx), so toggling back to unread here is local-
// display-only too, matching that behavior exactly rather than silently
// diverging from it.
//
// Detailed-insight modal added 2026-12-15 (parity backlog item): same
// "Physiological Analysis & Recommendations" section + category tip
// cards (diet/activity/sleep, 3 bullets each) as web's own modal in
// Insights.tsx, tip text ported verbatim from translations.ts's English
// strings. target_page/action_label/detailed_message are real columns
// this backend already writes (insights.service.js#createInsight) --
// confirmed via grep which real target_page values exist
// (activitylog/charts/foodlog/metrics/sleeptracking) before mapping
// them to drawer routes.
//
// Full parity audit against web's real Insights.tsx, 2026-12-16
// (tenth page in the page-by-page series). This screen was already
// close to feature-complete -- tabs, severity colors/icons, read/
// unread fading, mark-all, the detail modal with its tip cards, all
// already matched. Three real gaps closed: (1) no page header at all
// -- web shows "Health Insights" + an "N New" unread badge; mobile
// jumped straight into the tab row with no title or count anywhere;
// (2) each card showed only a category ICON, never the category as
// readable text, and never when the insight was logged -- web's own
// card has a top-meta row (CATEGORY label, uppercase + a relative
// timestamp) that mobile had nothing equivalent to, even though
// `created_at` was already in the Insight interface, just never
// rendered; (3) web's "Click card for physiological analysis and full
// details" hint line under the message, which doubles as a discovery
// cue for the detail modal, was missing.

import React, { useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, Pressable, FlatList, ActivityIndicator, Modal, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Apple, Footprints, Moon, Lightbulb, AlertCircle, AlertTriangle, CheckCircle, Info, X, ChevronRight } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import AnimatedPressable from './animated-pressable';
import { Spacing } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { useInsightsUnread } from '../context/InsightsUnreadContext';
import { useTranslation } from '../context/LanguageContext';
import { Text } from './scaled-text';

type InsightCategory = 'diet' | 'activity' | 'sleep' | 'general';
type InsightSeverity = 'alert' | 'warning' | 'success' | 'info';

interface Insight {
  id: number;
  category: InsightCategory;
  severity: InsightSeverity;
  title: string;
  message: string;
  detailed_message?: string | null;
  target_page?: string | null;
  action_label?: string | null;
  read: boolean;
  created_at?: string;
}
interface Envelope<T> { success: boolean; data: T }

// Same real target_page values this backend's createInsight() calls
// actually use (confirmed via grep across every call site) mapped to
// their matching drawer routes.
const INSIGHT_TARGET_TO_ROUTE: Record<string, string> = {
  activitylog: 'ActivityLog',
  charts: 'Charts',
  metrics: 'Charts',
  foodlog: 'FoodLog',
  sleeptracking: 'Sleep',
};

// Ported verbatim from the web app's translations.ts English strings
// (dietTip1-3 / activityTip1-3 / sleepTip1-3) -- same category-specific
// practical-tip cards shown in web's own detailed-insight modal.
const CATEGORY_TIP_KEYS: Partial<Record<InsightCategory, { titleKey: string; tipKeys: string[] }>> = {
  diet: { titleKey: 'tipDietTitle', tipKeys: ['tipDiet1', 'tipDiet2', 'tipDiet3'] },
  activity: { titleKey: 'tipActivityTitle', tipKeys: ['tipActivity1', 'tipActivity2', 'tipActivity3'] },
  sleep: { titleKey: 'tipSleepTitle', tipKeys: ['tipSleep1', 'tipSleep2', 'tipSleep3'] },
};


const TABS: { id: InsightCategory | 'all'; labelKey: string }[] = [
  { id: 'all', labelKey: 'insTabAll' },
  { id: 'diet', labelKey: 'insTabDiet' },
  { id: 'activity', labelKey: 'insTabActivity' },
  { id: 'sleep', labelKey: 'insTabSleep' },
  { id: 'general', labelKey: 'insTabAlerts' },
];

// Same colors as Insights.css's getSeverityColor.
const SEVERITY_COLOR: Record<InsightSeverity, string> = {
  alert: '#ff5252',
  warning: '#ffa726',
  success: '#66bb6a',
  info: '#00bcd4',
};

// Raw backend enum values -> translation keys, same pattern as
// Dashboard's own CATEGORY_KEY/SEVERITY_KEY (src/app/index.tsx).
const CATEGORY_KEY: Record<InsightCategory, string> = {
  diet: 'catDiet',
  activity: 'catActivity',
  sleep: 'catSleep',
  general: 'catGeneral',
};
const SEVERITY_KEY: Record<InsightSeverity, string> = {
  info: 'sevInfo',
  warning: 'sevWarning',
  alert: 'sevAlert',
  success: 'sevSuccess',
};

// Same relative-time format Dashboard's own Recent Insights card uses
// (src/app/index.tsx#timeAgo) -- ported here rather than shared across
// files for five lines, same call this codebase already makes
// elsewhere for small single-purpose helpers.
function timeAgo(iso: string | undefined, t: (key: string, params?: Record<string, string>) => string): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return t('timeJustNow');
  if (mins < 60) return t('timeMinutesAgo', { n: String(mins) });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t('timeHoursAgo', { n: String(hours) });
  const days = Math.floor(hours / 24);
  return t('timeDaysAgo', { n: String(days) });
}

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

export default function InsightsScreen({ navigation }: any) {
  const { colors } = useAppTheme();
  const { t } = useTranslation();

  const [insights, setInsights] = useState<Insight[]>([]);
  const [activeTab, setActiveTab] = useState<InsightCategory | 'all'>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedInsight, setSelectedInsight] = useState<Insight | null>(null);
  // Real backend-sourced count (GET /api/insights/unread-count, no
  // LIMIT) -- NEVER a local recompute off `insights` below, which the
  // backend caps at 100 most-recent rows (insights.service.js#listInsights).
  // Web's own Insights.tsx documents fixing exactly this drift once
  // already (its header badge silently undercounting once an account
  // passed 100 total insights) -- using the real endpoint from the
  // start avoids reintroducing that same bug here.
  //
  // 2026-12-29: this used to be its own private useState here, which is
  // exactly why Darren saw the drawer's separate badge never update --
  // this screen's markRead() was decrementing ITS OWN count only, with
  // no way to reach the drawer's copy. Now a single value shared via
  // InsightsUnreadContext (mounted once at the app root) -- see that
  // file's header comment for the full writeup.
  const { unreadCount, refresh: refreshUnreadCount, decrement: decrementUnreadCount } = useInsightsUnread();

  const load = useCallback(() => {
    return apiGet<Envelope<Insight[]>>('/api/insights')
      .then((res) => setInsights(res?.data ?? []))
      .finally(() => refreshUnreadCount());
  }, [refreshUnreadCount]);

  useEffect(() => {
    load().finally(() => setIsLoading(false));
  }, [load]);

  const markRead = useCallback((id: number) => {
    // 2026-12-29: decrementUnreadCount (InsightsUnreadProvider's own
    // setState) used to be called from INSIDE the updater function passed
    // to setInsights above -- React calls that updater during its own
    // render/reconciliation pass for this component, so updating a
    // different component's state from inside it is exactly React's
    // "Cannot update a component while rendering a different component"
    // case (confirmed live, Darren's device). wasUnread is computed from
    // the already-rendered `insights` closure instead (accurate here since
    // markRead only ever fires from a tap handler, after this screen has
    // rendered with the latest list), and decrementUnreadCount is called
    // as a plain, separate statement -- same pattern markAllFilteredRead
    // below already uses correctly.
    const wasUnread = insights.find((ins) => ins.id === id)?.read === false;
    if (wasUnread) decrementUnreadCount(1);
    setInsights((prev) => prev.map((ins) => (ins.id === id ? { ...ins, read: true } : ins)));
    apiPost(`/api/insights/${id}/read`).catch(() => {});
  }, [insights, decrementUnreadCount]);

  const openDetail = useCallback((insight: Insight) => {
    setSelectedInsight(insight);
    if (!insight.read) markRead(insight.id);
  }, [markRead]);

  const markAllFilteredRead = useCallback(() => {
    const toMark = insights.filter((ins) => !ins.read && (activeTab === 'all' || ins.category === activeTab));
    setInsights((prev) =>
      prev.map((ins) => (toMark.some((t) => t.id === ins.id) ? { ...ins, read: true } : ins)),
    );
    decrementUnreadCount(toMark.length);
    toMark.forEach((ins) => apiPost(`/api/insights/${ins.id}/read`).catch(() => {}));
  }, [insights, activeTab, decrementUnreadCount]);

  const filtered = activeTab === 'all' ? insights : insights.filter((ins) => ins.category === activeTab);
  const hasUnreadInFilter = filtered.some((ins) => !ins.read);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <View style={styles.pageHeader}>
          <Lightbulb size={22} color={colors.accent} />
          <Text style={[styles.pageTitle, { color: colors.text }]}>{t('insHealthInsights')}</Text>
          {unreadCount > 0 && (
            <View style={[styles.unreadBadge, { backgroundColor: colors.accent }]}>
              <Text style={styles.unreadBadgeText}>{t('insNewCount', { count: String(unreadCount) })}</Text>
            </View>
          )}
        </View>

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
                  <Text style={[styles.tabLabel, { color: active ? '#06161d' : colors.text }]}>{t(item.labelKey)}</Text>
                </Pressable>
              );
            }}
          />
        </View>

        {hasUnreadInFilter && (
          <Pressable style={styles.markAllRow} onPress={markAllFilteredRead}>
            <Text style={[styles.markAllText, { color: colors.accent }]}>{t('insMarkAllRead')}</Text>
          </Pressable>
        )}

        {isLoading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.centered}>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('insNoneYet')}</Text>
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
                    // Matches web's real .insight-card.read { opacity: 0.65 }
                    // exactly -- fixed 2026-12-15, Darren's live report: the
                    // card previously only ever removed the unread dot when
                    // checked off, leaving the colored left border at full
                    // strength forever. Fading the WHOLE card (not just the
                    // dot) is what makes the border fade too, same as web --
                    // opacity cascades to every child uniformly.
                    item.read && styles.cardRead,
                  ]}
                  onPress={() => openDetail(item)}
                >
                  <View style={styles.topMetaRow}>
                    <Text style={[styles.categoryLabel, { color: severityColor }]}>{t(CATEGORY_KEY[item.category]).toUpperCase()}</Text>
                    <Text style={[styles.timeStamp, { color: colors.textSecondary }]}>{timeAgo(item.created_at, t)}</Text>
                  </View>
                  <View style={styles.cardHeader}>
                    <View style={[styles.categoryBadge, { backgroundColor: `${severityColor}1f` }]}>
                      <CategoryIcon category={item.category} size={18} color={severityColor} />
                    </View>
                    <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {!item.read && <View style={[styles.unreadDot, { backgroundColor: colors.accent }]} />}
                  </View>
                  <Text style={[styles.cardMessage, { color: colors.textSecondary }]} numberOfLines={3}>
                    {item.message}
                  </Text>
                  <Text style={[styles.readMoreHint, { color: colors.textSecondary }]}>{t('insTapForDetails')}</Text>
                  <View style={styles.severityRow}>
                    <SeverityIcon severity={item.severity} size={14} color={severityColor} />
                    <Text style={[styles.severityLabel, { color: severityColor }]}>{t(SEVERITY_KEY[item.severity])}</Text>
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </SafeAreaView>

      <Modal visible={!!selectedInsight} transparent animationType="fade" onRequestClose={() => setSelectedInsight(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.detailCard, { backgroundColor: colors.background, borderColor: colors.cardBorder }]}>
            {selectedInsight && (() => {
              const severityColor = SEVERITY_COLOR[selectedInsight.severity];
              const tip = CATEGORY_TIP_KEYS[selectedInsight.category];
              const route = selectedInsight.target_page ? INSIGHT_TARGET_TO_ROUTE[selectedInsight.target_page] : undefined;
              return (
                <>
                  <View style={styles.detailHeader}>
                    <View style={styles.detailHeaderText}>
                      <View style={[styles.catTag, { backgroundColor: `${severityColor}26` }]}>
                        <CategoryIcon category={selectedInsight.category} size={15} color={severityColor} />
                        <Text style={[styles.catTagText, { color: severityColor }]}>{t(CATEGORY_KEY[selectedInsight.category])}</Text>
                      </View>
                      <Text style={[styles.detailTitle, { color: colors.text }]}>{selectedInsight.title}</Text>
                    </View>
                    <AnimatedPressable onPress={() => setSelectedInsight(null)} hitSlop={2} scaleTo={0.92} style={[styles.closeButton, { backgroundColor: `${colors.textSecondary}20` }]}>
                      <X size={22} color={colors.text} strokeWidth={2.5} />
                    </AnimatedPressable>
                  </View>

                  <ScrollView showsVerticalScrollIndicator={false} style={styles.detailScroll} contentContainerStyle={styles.detailScrollContent}>
                    <View style={[styles.summaryBox, { backgroundColor: colors.backgroundElement }]}>
                      <View style={styles.severityStatusRow}>
                        <SeverityIcon severity={selectedInsight.severity} size={15} color={severityColor} />
                        <Text style={[styles.statusLabel, { color: severityColor }]}>{t('insSeverityLabel', { severity: t(SEVERITY_KEY[selectedInsight.severity]).toUpperCase() })}</Text>
                      </View>
                      <Text style={[styles.summaryText, { color: colors.text }]}>&ldquo;{selectedInsight.message}&rdquo;</Text>
                    </View>

                    <Text style={[styles.sectionHeading, { color: colors.text }]}>{t('insAnalysisHeading')}</Text>
                    <Text style={[styles.sectionBody, { color: colors.textSecondary }]}>
                      {selectedInsight.detailed_message || selectedInsight.message}
                    </Text>

                    {tip && (
                      <View style={[styles.tipCard, { backgroundColor: colors.backgroundElement, borderColor: severityColor }]}>
                        <Text style={[styles.tipTitle, { color: colors.text }]}>{t(tip.titleKey)}</Text>
                        {tip.tipKeys.map((tipKey, i) => (
                          <View key={i} style={styles.tipRow}>
                            <Text style={[styles.tipBullet, { color: severityColor }]}>{'•'}</Text>
                            <Text style={[styles.tipText, { color: colors.textSecondary }]}>{t(tipKey)}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </ScrollView>

                  <View style={[styles.detailFooter, { borderTopColor: colors.backgroundSelected }]}>
                    <Pressable style={[styles.footerCloseBtn, { backgroundColor: colors.backgroundElement }]} onPress={() => setSelectedInsight(null)}>
                      <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '600' }}>{t('insCloseDetails')}</Text>
                    </Pressable>
                    {!!route && (
                      <Pressable
                        style={[styles.footerActionBtn, { backgroundColor: colors.accent }]}
                        onPress={() => {
                          navigation?.navigate?.(route);
                          setSelectedInsight(null);
                        }}
                      >
                        <Text style={styles.footerActionText}>{selectedInsight.action_label || t('insTryThisNow')}</Text>
                        <ChevronRight size={16} color="#06161d" />
                      </Pressable>
                    )}
                  </View>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  pageHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.two },
  pageTitle: { fontSize: 19, fontWeight: '700', flex: 1 },
  unreadBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  unreadBadgeText: { color: '#06161d', fontSize: 11.5, fontWeight: '700' },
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
  cardRead: { opacity: 0.65 },
  topMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  categoryLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  timeStamp: { fontSize: 10.5 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  categoryBadge: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { flex: 1, fontSize: 14.5, fontWeight: '700' },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  cardMessage: { fontSize: 13, lineHeight: 18 },
  readMoreHint: { fontSize: 10.5, fontStyle: 'italic' },
  severityRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  severityLabel: { fontSize: 10.5, fontWeight: '700', textTransform: 'uppercase' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: Spacing.three },
  detailCard: { borderRadius: 18, borderWidth: 1.5, maxHeight: '82%', overflow: 'hidden' },
  detailHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', padding: Spacing.three, gap: Spacing.two },
  detailHeaderText: { flex: 1, gap: 6 },
  catTag: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  catTagText: { fontSize: 10.5, fontWeight: '700', textTransform: 'uppercase' },
  detailTitle: { fontSize: 17, fontWeight: '700' },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  detailScroll: { paddingHorizontal: Spacing.three },
  detailScrollContent: { paddingBottom: Spacing.three, gap: Spacing.three },
  summaryBox: { borderRadius: 12, padding: Spacing.three, gap: 8 },
  severityStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  summaryText: { fontSize: 14, lineHeight: 20, fontStyle: 'italic' },
  sectionHeading: { fontSize: 14, fontWeight: '700' },
  sectionBody: { fontSize: 13.5, lineHeight: 20, marginTop: 4 },
  tipCard: { borderRadius: 12, borderLeftWidth: 3, padding: Spacing.three, gap: 6 },
  tipTitle: { fontSize: 13.5, fontWeight: '700', marginBottom: 2 },
  tipRow: { flexDirection: 'row', gap: 6 },
  tipBullet: { fontSize: 13, lineHeight: 19 },
  tipText: { flex: 1, fontSize: 13, lineHeight: 19 },
  detailFooter: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three, borderTopWidth: 1 },
  footerCloseBtn: { flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  footerActionBtn: { flex: 1, flexDirection: 'row', gap: 6, borderRadius: 10, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  footerActionText: { color: '#06161d', fontSize: 13.5, fontWeight: '700' },
});
