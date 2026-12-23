// Charts & Metrics -- real trend charts + inline quick-log against the
// live backend, using the dependency-free TrendLineChart (react-native-svg,
// already installed).
//
// Substantially expanded 2026-12-15 (Darren's explicit request: "charts
// and metrics, having a lot more on that page"). The earlier v1 of this
// screen only showed Glucose/Weight/A1C trend lines with no way to log
// a reading from here at all -- a real gap worth naming plainly: mobile
// had NO way whatsoever to log a glucose reading anywhere in the app
// before this, confirmed by grep across every screen. Web's own
// ChartsGraphs.tsx summary-card grid (8 cards, each with its own inline
// quick-log input) is the real parity target, now matched metric for
// metric: Glucose, A1C, Blood Pressure (links to the dedicated BP
// screen, same as web, rather than a third place to enter a reading),
// Sleep, Weight, Heart Rate, SpO2, and Stress, each with its own
// trend chart below.
//
// Sleep's quick-log mirrors web's own handleLogSleep exactly: a single
// "hours slept" number stored as `light` minutes with deep/rem/awake
// left at 0 -- a real stage breakdown still belongs on the dedicated
// Sleep Tracking screen, not here.

// Full parity audit against web's real ChartsGraphs.tsx, 2026-12-16
// (fifth page in the page-by-page series). Two real gaps closed:
// (1) web's summary cards show an explicit headline number above each
// trend chart -- today's avg glucose, latest A1C, avg sleep over the
// selected range, latest weight + change since the prior entry,
// latest heart rate, today's SpO2, today's stress -- mobile's cards
// only ever showed the chart itself, with no at-a-glance current
// value anywhere except Blood Pressure. Added the same headline to
// every card, computed the same way web does (today's readings for
// glucose/SpO2/stress, the array's own last point for heart rate, a
// real /api/weight/latest call for weight+change); (2) the "Blood
// Glucose Levels" chart was structurally different from web's: web
// groups readings into daily fasting/post-meal AVERAGES with a 130
// target reference line (a real, different visualization, not just a
// style difference, since it answers "how am I trending fasting vs.
// after meals" rather than "here are my raw readings"); mobile was
// plotting every individual raw reading as one undifferentiated line,
// losing the fasting/post-meal distinction entirely. Rebuilt as a
// grouped bar chart (GlucoseBarChart, react-native-svg Rects) showing
// up to the last 14 days with data, fasting + post-meal bars per day,
// dashed 130 target line -- same cap-at-14/fixed-width/no-nested-scroll
// approach Blood Pressure's own trend chart already established
// (deliberately NOT a per-chart horizontal ScrollView: nesting one
// inside this screen's single outer vertical ScrollView is the exact
// regression documented in trend-line-chart.tsx's own 2026-12-15
// comment above -- do not reintroduce it here either).

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Droplet, Activity, Heart, Moon, Scale, Wind, Brain, ChevronRight } from 'lucide-react-native';
import Svg, { Rect, Line as SvgLine, Text as SvgText } from 'react-native-svg';
import { apiGet, apiPost } from '../api/client';
import { Spacing, CardShadow, type ThemePalette } from '../constants/theme';
import { useAppTheme } from '../context/ThemeContext';
import { Text } from './scaled-text';
import TrendLineChart from './trend-line-chart';
import { useTranslation, localeForLanguage } from '../context/LanguageContext';

interface GlucoseReading { value: number; date: string; time: string; type?: 'fasting' | 'postMeal' }
interface LatestWeight { weight: number; change: number | null }
interface DaySummary { avg: number | null; latest: number | null; hasReadings: boolean }

// Same AHA thresholds as blood-pressure-screen.tsx's own classify() --
// duplicated here rather than shared, same as that screen's own
// "ported verbatim" convention, so the BP card's category text
// matches web's classifyBloodPressure exactly.
function classifyBp(systolic: number, diastolic: number, t: (key: string) => string) {
  if (systolic > 180 || diastolic > 120) return { label: t('bpCrisis'), color: '#f44336' };
  if (systolic >= 140 || diastolic >= 90) return { label: t('bpHighStage2'), color: '#f44336' };
  if (systolic >= 130 || diastolic >= 80) return { label: t('bpHighStage1'), color: '#ff9800' };
  if (systolic >= 120) return { label: t('bpElevated'), color: '#ff9800' };
  return { label: t('bpNormal'), color: '#4caf50' };
}
interface WeightLog { id: number; date: string; weight: number }
interface A1cLog { id: number; date: string; value: number }
interface SleepLog { id: number; date: string; deep: number; light: number; rem: number; awake: number }
interface BpLog { id: number; measured_at: string; systolic: number; diastolic: number }
interface DayAvg { date: string; avg: number; min: number; max: number }
interface Envelope<T> { success: boolean; data: T }

const RANGES: { id: 7 | 30 | 90; labelKey: string }[] = [
  { id: 7, labelKey: 'chartsWeek' },
  { id: 30, labelKey: 'chartsMonth' },
  { id: 90, labelKey: 'chartsQuarter' },
];

function shortDate(dateStr: string, locale: string): string {
  // FIXED 2026-12-16 (Darren's live report: "Invalid Date" under the
  // Sleep and Weight trend charts, same screen this function backs for
  // ALL 7 metrics -- glucose/weight/A1C/sleep/heart-rate/SpO2/stress all
  // share this one helper). Root cause, same as the identical bug just
  // fixed in Sleep Tracking: this used to unconditionally append
  // 'T00:00:00' onto dateStr, assuming it was always a bare
  // "YYYY-MM-DD" -- but confirmed live, at least the weight and sleep
  // endpoints already return a complete ISO timestamp
  // ("2026-12-15T00:00:00.000Z"), and appending another time component
  // onto an already-complete one produces an unparseable string, which
  // is exactly what rendered as the literal text "Invalid Date". Now
  // handles both shapes: only appends the time component for a genuine
  // bare date, parses an already-complete ISO string directly.
  const d = dateStr.includes('T') ? new Date(dateStr) : new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}
function todayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function ChartsScreen() {
  const { colors } = useAppTheme();
  const navigation = useNavigation<any>();
  const { t, language } = useTranslation();
  const locale = localeForLanguage(language);

  const [days, setDays] = useState<7 | 30 | 90>(7);
  const [glucose, setGlucose] = useState<GlucoseReading[]>([]);
  const [weight, setWeight] = useState<WeightLog[]>([]);
  const [a1c, setA1c] = useState<A1cLog[]>([]);
  const [sleep, setSleep] = useState<SleepLog[]>([]);
  const [bp, setBp] = useState<BpLog[]>([]);
  const [heartRate, setHeartRate] = useState<DayAvg[]>([]);
  const [spo2, setSpo2] = useState<DayAvg[]>([]);
  const [stress, setStress] = useState<DayAvg[]>([]);
  const [latestWeightData, setLatestWeightData] = useState<LatestWeight | null>(null);
  const [spo2Today, setSpo2Today] = useState<DaySummary | null>(null);
  const [stressToday, setStressToday] = useState<DaySummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Quick-log form state, one per metric, same pattern web's own
  // ChartsGraphs.tsx uses (a plain input + Save button per card).
  const [glucoseInput, setGlucoseInput] = useState('');
  const [glucoseType, setGlucoseType] = useState<'fasting' | 'postMeal'>('fasting');
  const [a1cInput, setA1cInput] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [sleepInput, setSleepInput] = useState('');
  const [hrInput, setHrInput] = useState('');
  const [spo2Input, setSpo2Input] = useState('');
  const [stressInput, setStressInput] = useState('');
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback((rangeDays: number) => {
    setIsLoading(true);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - rangeDays);

    return Promise.allSettled([
      apiGet<Envelope<GlucoseReading[]>>(`/api/blood-glucose?days=${rangeDays}`),
      apiGet<Envelope<WeightLog[]>>('/api/weight'),
      apiGet<Envelope<A1cLog[]>>('/api/a1c'),
      apiGet<Envelope<SleepLog[]>>('/api/sleep/log'),
      apiGet<Envelope<BpLog[]>>('/api/blood-pressure/log'),
      apiGet<Envelope<DayAvg[]>>(`/api/devices/heart-rate/trend?days=${rangeDays}`),
      apiGet<Envelope<DayAvg[]>>(`/api/spo2/trend?days=${rangeDays}`),
      apiGet<Envelope<DayAvg[]>>(`/api/stress/trend?days=${rangeDays}`),
      apiGet<Envelope<LatestWeight>>('/api/weight/latest'),
      apiGet<Envelope<DaySummary>>('/api/spo2'),
      apiGet<Envelope<DaySummary>>('/api/stress'),
    ]).then(([glucoseRes, weightRes, a1cRes, sleepRes, bpRes, hrRes, spo2Res, stressRes, latestWeightRes, spo2TodayRes, stressTodayRes]) => {
      if (glucoseRes.status === 'fulfilled') setGlucose(glucoseRes.value?.data ?? []);
      if (weightRes.status === 'fulfilled') {
        // GET /api/weight returns rows ORDER BY date DESC -- reverse for
        // a left-to-right chart, and only keep the selected range.
        const rows = (weightRes.value?.data ?? []).filter((w) => new Date(w.date) >= cutoff).slice().reverse();
        setWeight(rows);
      }
      if (a1cRes.status === 'fulfilled') {
        // Also DESC -- not cutoff-filtered (A1c is quarterly, a short
        // window would almost always be empty), capped at 12 most recent.
        setA1c((a1cRes.value?.data ?? []).slice(0, 12).slice().reverse());
      }
      if (sleepRes.status === 'fulfilled') {
        const rows = (sleepRes.value?.data ?? [])
          .filter((s) => new Date(s.date) >= cutoff)
          .sort((a, b) => (a.date < b.date ? -1 : 1));
        setSleep(rows);
      }
      if (bpRes.status === 'fulfilled') {
        setBp((bpRes.value?.data ?? []).sort((a, b) => (a.measured_at < b.measured_at ? 1 : -1)));
      }
      if (hrRes.status === 'fulfilled') setHeartRate(hrRes.value?.data ?? []);
      if (spo2Res.status === 'fulfilled') setSpo2(spo2Res.value?.data ?? []);
      if (stressRes.status === 'fulfilled') setStress(stressRes.value?.data ?? []);
      if (latestWeightRes.status === 'fulfilled') setLatestWeightData(latestWeightRes.value?.data ?? null);
      if (spo2TodayRes.status === 'fulfilled') setSpo2Today(spo2TodayRes.value?.data ?? null);
      if (stressTodayRes.status === 'fulfilled') setStressToday(stressTodayRes.value?.data ?? null);
    }).finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    load(days);
  }, [days, load]);

  const logGlucose = async () => {
    const value = Number(glucoseInput);
    if (!value) return;
    setSaving('glucose');
    try {
      await apiPost('/api/blood-glucose', { value, type: glucoseType });
      setGlucoseInput('');
      load(days);
    } catch {
      // Fail soft -- input stays filled so nothing's lost.
    } finally {
      setSaving(null);
    }
  };

  const logA1c = async () => {
    const value = Number(a1cInput);
    if (!value) return;
    setSaving('a1c');
    try {
      await apiPost('/api/a1c', { date: todayDateString(), value });
      setA1cInput('');
      load(days);
    } catch {
      // ignore
    } finally {
      setSaving(null);
    }
  };

  const logWeight = async () => {
    const value = Number(weightInput);
    if (!value) return;
    setSaving('weight');
    try {
      await apiPost('/api/weight', { date: todayDateString(), weight: value });
      setWeightInput('');
      load(days);
    } catch {
      // ignore
    } finally {
      setSaving(null);
    }
  };

  const logSleep = async () => {
    const hours = Number(sleepInput);
    if (!hours) return;
    setSaving('sleep');
    try {
      await apiPost('/api/sleep/log', { date: todayDateString(), light: Math.round(hours * 60) });
      setSleepInput('');
      load(days);
    } catch {
      // ignore
    } finally {
      setSaving(null);
    }
  };

  const logHeartRate = async () => {
    const value = Number(hrInput);
    if (!value) return;
    setSaving('hr');
    try {
      await apiPost('/api/devices/heart-rate', { value });
      setHrInput('');
      load(days);
    } catch {
      // ignore
    } finally {
      setSaving(null);
    }
  };

  const logSpo2 = async () => {
    const value = Number(spo2Input);
    if (!value) return;
    setSaving('spo2');
    try {
      await apiPost('/api/spo2', { value });
      setSpo2Input('');
      load(days);
    } catch {
      // ignore
    } finally {
      setSaving(null);
    }
  };

  const logStress = async () => {
    const value = Number(stressInput);
    if (!value) return;
    setSaving('stress');
    try {
      await apiPost('/api/stress', { value });
      setStressInput('');
      load(days);
    } catch {
      // ignore
    } finally {
      setSaving(null);
    }
  };

  const glucosePoints = useMemo(() => glucose.map((r) => ({ label: shortDate(r.date, locale), value: r.value })), [glucose, locale]);
  const weightPoints = useMemo(() => weight.map((w) => ({ label: shortDate(w.date, locale), value: w.weight })), [weight, locale]);
  const a1cPoints = useMemo(() => a1c.map((r) => ({ label: shortDate(r.date, locale), value: r.value })), [a1c, locale]);
  const sleepPoints = useMemo(
    () => sleep.map((s) => ({ label: shortDate(s.date, locale), value: Number(((s.deep + s.light + s.rem) / 60).toFixed(1)) })),
    [sleep, locale],
  );
  const hrPoints = useMemo(() => heartRate.map((r) => ({ label: shortDate(r.date, locale), value: r.avg })), [heartRate, locale]);
  const spo2Points = useMemo(() => spo2.map((r) => ({ label: shortDate(r.date, locale), value: r.avg })), [spo2, locale]);
  const stressPoints = useMemo(() => stress.map((r) => ({ label: shortDate(r.date, locale), value: r.avg })), [stress, locale]);

  const latestBp = bp[0];

  // Real headline numbers above each trend chart, same values web's
  // own summary cards compute -- see top-of-file comment.
  const today = todayDateString();
  const todaysGlucoseReadings = useMemo(
    () => glucose.filter((r) => (r.date.includes('T') ? r.date.split('T')[0] : r.date) === today),
    [glucose, today],
  );
  const avgGlucoseToday = todaysGlucoseReadings.length > 0
    ? Math.round(todaysGlucoseReadings.reduce((s, r) => s + r.value, 0) / todaysGlucoseReadings.length)
    : null;
  const latestA1c = a1c.length > 0 ? a1c[a1c.length - 1].value : null;
  const loggedSleepHours = sleepPoints.filter((p) => p.value > 0);
  const avgSleepHours = loggedSleepHours.length > 0
    ? loggedSleepHours.reduce((s, p) => s + p.value, 0) / loggedSleepHours.length
    : null;
  const latestHeartRate = heartRate.length > 0 ? heartRate[heartRate.length - 1].avg : null;
  const bpCategory = latestBp ? classifyBp(latestBp.systolic, latestBp.diastolic, t) : null;

  // Daily fasting/post-meal averages + a 130 target, backing the real
  // grouped-bar Blood Glucose chart below -- same shape as web's own
  // getGlucoseData(), grouped from the already-fetched raw readings
  // rather than a second API call.
  const glucoseDaily = useMemo(() => {
    const byDate = new Map<string, { fasting: number[]; postMeal: number[] }>();
    glucose.forEach((r) => {
      const d = r.date.includes('T') ? r.date.split('T')[0] : r.date;
      if (!byDate.has(d)) byDate.set(d, { fasting: [], postMeal: [] });
      const bucket = byDate.get(d)!;
      // Matches web's own getGlucoseData exactly: only an explicit
      // type counts toward either bucket -- a reading with no type
      // (or some other value) is excluded from both, not defaulted
      // into fasting, same as web's filter(r => r.type === 'fasting').
      if (r.type === 'postMeal') bucket.postMeal.push(r.value);
      else if (r.type === 'fasting') bucket.fasting.push(r.value);
    });
    const avg = (vals: number[]) => (vals.length > 0 ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : 0);
    return Array.from(byDate.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-14)
      .map(([date, v]) => ({ label: shortDate(date, locale), fasting: avg(v.fasting), postMeal: avg(v.postMeal) }));
  }, [glucose, locale]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.rangeRow}>
          {RANGES.map((r) => (
            <Pressable
              key={r.id}
              style={[styles.rangeChip, { backgroundColor: days === r.id ? colors.accent : colors.backgroundElement }]}
              onPress={() => setDays(r.id)}
            >
              <Text style={{ color: days === r.id ? '#06161d' : colors.text, fontSize: 13, fontWeight: '600' }}>{t(r.labelKey)}</Text>
            </Pressable>
          ))}
        </View>

        {isLoading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: Spacing.four }} />
        ) : (
          <>
            <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.cardIconBadge, { backgroundColor: 'rgba(244,67,54,0.12)' }]}><Droplet size={20} color="#f44336" /></View>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{t('chartsBloodGlucose')}</Text>
              </View>
              <Text style={[styles.headlineValue, { color: colors.text }]}>
                {avgGlucoseToday != null ? `${avgGlucoseToday} mg/dL` : '--'}
                <Text style={[styles.headlineSub, { color: colors.textSecondary }]}> {avgGlucoseToday != null ? t('chartsTodaysAvg') : t('chartsNoReadingsToday')}</Text>
              </Text>
              <View style={styles.quickLogRow}>
                <TextInput
                  style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                  placeholder="mg/dL"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="numeric"
                  value={glucoseInput}
                  onChangeText={setGlucoseInput}
                />
                <Pressable
                  style={[styles.typeToggle, { backgroundColor: colors.backgroundElement, borderColor: colors.backgroundSelected }]}
                  onPress={() => setGlucoseType((gt) => (gt === 'fasting' ? 'postMeal' : 'fasting'))}
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{glucoseType === 'fasting' ? t('chartsFasting') : t('chartsPostMeal')}</Text>
                </Pressable>
                <SaveButton colors={colors} saving={saving === 'glucose'} disabled={!glucoseInput} onPress={logGlucose} />
              </View>
              {glucoseDaily.length > 0 ? (
                <GlucoseBarChart data={glucoseDaily} colors={colors} />
              ) : (
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('chartsNoGlucoseRange')}</Text>
              )}
            </View>

            <MetricBlock
              colors={colors}
              icon={<Activity size={20} color="#9c27b0" />}
              title={t('chartsA1C')}
              color="#9c27b0"
              points={a1cPoints}
              unit="%"
              emptyText={t('chartsNoA1cLogged')}
              headline={
                <Text style={[styles.headlineValue, { color: colors.text }]}>
                  {latestA1c != null ? `${latestA1c.toFixed(1)}%` : '--'}
                  <Text style={[styles.headlineSub, { color: colors.textSecondary }]}> {latestA1c != null ? t('chartsLatest') : t('chartsNoA1cLogged')}</Text>
                </Text>
              }
              quickLog={
                <View style={styles.quickLogRow}>
                  <TextInput
                    style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                    placeholder="A1C %"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    value={a1cInput}
                    onChangeText={setA1cInput}
                  />
                  <SaveButton colors={colors} saving={saving === 'a1c'} disabled={!a1cInput} onPress={logA1c} />
                </View>
              }
            />

            <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.cardIconBadge, { backgroundColor: 'rgba(233, 30, 99, 0.12)' }]}>
                  <Heart size={20} color="#e91e63" />
                </View>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{t('chartsBloodPressure')}</Text>
              </View>
              {latestBp && bpCategory ? (
                <>
                  <Text style={[styles.bpValue, { color: colors.text }]}>
                    {latestBp.systolic}/{latestBp.diastolic} <Text style={styles.bpUnit}>mmHg</Text>
                  </Text>
                  <Text style={[styles.headlineSub, { color: bpCategory.color }]}>{bpCategory.label}</Text>
                </>
              ) : (
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('chartsNoBpLogged')}</Text>
              )}
              <Pressable style={styles.bpLink} onPress={() => navigation.navigate('BloodPressure')}>
                <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>{t('chartsViewFullHistory')}</Text>
                <ChevronRight size={17} color={colors.accent} />
              </Pressable>
            </View>

            <MetricBlock
              colors={colors}
              icon={<Moon size={20} color="#00bcd4" />}
              title={t('chartsSleep')}
              color="#00bcd4"
              points={sleepPoints}
              unit="h"
              emptyText={t('chartsNoSleepRange')}
              headline={
                <Text style={[styles.headlineValue, { color: colors.text }]}>
                  {avgSleepHours != null ? `${Math.floor(avgSleepHours)}h ${Math.round((avgSleepHours % 1) * 60)}m` : '--'}
                  <Text style={[styles.headlineSub, { color: colors.textSecondary }]}> {avgSleepHours != null ? t('chartsAvgOverRange') : t('chartsNoSleepLogged')}</Text>
                </Text>
              }
              quickLog={
                <View style={styles.quickLogRow}>
                  <TextInput
                    style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                    placeholder={t('chartsHoursSlept')}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    value={sleepInput}
                    onChangeText={setSleepInput}
                  />
                  <SaveButton colors={colors} saving={saving === 'sleep'} disabled={!sleepInput} onPress={logSleep} />
                </View>
              }
            />

            <MetricBlock
              colors={colors}
              icon={<Scale size={20} color="#ff9800" />}
              title={t('chartsWeight')}
              color="#ff9800"
              points={weightPoints}
              unit="lbs"
              emptyText={t('chartsNoWeightRange')}
              headline={
                <Text style={[styles.headlineValue, { color: colors.text }]}>
                  {latestWeightData ? `${latestWeightData.weight} lbs` : '--'}
                  <Text style={[styles.headlineSub, { color: colors.textSecondary }]}>
                    {' '}
                    {latestWeightData?.change != null
                      ? t('chartsLbsSinceLast', { change: `${latestWeightData.change > 0 ? '+' : ''}${latestWeightData.change}` })
                      : latestWeightData ? t('chartsFirstEntryLogged') : t('chartsNoWeightLogged')}
                  </Text>
                </Text>
              }
              quickLog={
                <View style={styles.quickLogRow}>
                  <TextInput
                    style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                    placeholder="lbs"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    value={weightInput}
                    onChangeText={setWeightInput}
                  />
                  <SaveButton colors={colors} saving={saving === 'weight'} disabled={!weightInput} onPress={logWeight} />
                </View>
              }
            />

            <MetricBlock
              colors={colors}
              icon={<Heart size={20} color="#e91e63" />}
              title={t('chartsHeartRate')}
              color="#e91e63"
              points={hrPoints}
              unit="bpm"
              emptyText={t('chartsNoHrRange')}
              headline={
                <Text style={[styles.headlineValue, { color: colors.text }]}>
                  {latestHeartRate != null ? `${latestHeartRate} bpm` : '--'}
                  <Text style={[styles.headlineSub, { color: colors.textSecondary }]}> {latestHeartRate != null ? t('chartsAvgOverRange') : t('chartsNoHrLogged')}</Text>
                </Text>
              }
              quickLog={
                <View style={styles.quickLogRow}>
                  <TextInput
                    style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                    placeholder="bpm"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    value={hrInput}
                    onChangeText={setHrInput}
                  />
                  <SaveButton colors={colors} saving={saving === 'hr'} disabled={!hrInput} onPress={logHeartRate} />
                </View>
              }
            />

            <MetricBlock
              colors={colors}
              icon={<Wind size={20} color="#00bcd4" />}
              title={t('chartsSpo2')}
              color="#00bcd4"
              points={spo2Points}
              unit="%"
              emptyText={t('chartsNoSpo2Range')}
              headline={
                <Text style={[styles.headlineValue, { color: colors.text }]}>
                  {spo2Today?.hasReadings ? `${spo2Today.latest}%` : '--'}
                  <Text style={[styles.headlineSub, { color: colors.textSecondary }]}> {spo2Today?.hasReadings ? t('chartsTodaysLatest') : t('chartsNoSpo2Logged')}</Text>
                </Text>
              }
              quickLog={
                <View style={styles.quickLogRow}>
                  <TextInput
                    style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                    placeholder="%"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    value={spo2Input}
                    onChangeText={setSpo2Input}
                  />
                  <SaveButton colors={colors} saving={saving === 'spo2'} disabled={!spo2Input} onPress={logSpo2} />
                </View>
              }
            />

            <MetricBlock
              colors={colors}
              icon={<Brain size={20} color="#795548" />}
              title={t('chartsStress')}
              color="#795548"
              points={stressPoints}
              emptyText={t('chartsNoStressRange')}
              headline={
                <Text style={[styles.headlineValue, { color: colors.text }]}>
                  {stressToday?.hasReadings ? String(stressToday.latest) : '--'}
                  <Text style={[styles.headlineSub, { color: colors.textSecondary }]}> {stressToday?.hasReadings ? t('chartsTodaysLatest') : t('chartsNoStressLogged')}</Text>
                </Text>
              }
              quickLog={
                <View style={styles.quickLogRow}>
                  <TextInput
                    style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                    placeholder="0-100"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    value={stressInput}
                    onChangeText={setStressInput}
                  />
                  <SaveButton colors={colors} saving={saving === 'stress'} disabled={!stressInput} onPress={logStress} />
                </View>
              }
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function SaveButton({ colors, saving, disabled, onPress }: { colors: ThemePalette; saving: boolean; disabled: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable style={[styles.saveChip, { backgroundColor: colors.accent }, disabled && styles.saveChipDisabled]} onPress={onPress} disabled={disabled || saving}>
      {saving ? <ActivityIndicator size="small" color="#06161d" /> : <Text style={styles.saveChipText}>{t('chartsSave')}</Text>}
    </Pressable>
  );
}

function MetricBlock({
  colors,
  icon,
  title,
  color,
  points,
  unit,
  emptyText,
  quickLog,
  headline,
}: {
  colors: ThemePalette;
  icon: React.ReactNode;
  title: string;
  color: string;
  points: { label: string; value: number }[];
  unit?: string;
  emptyText: string;
  quickLog: React.ReactNode;
  // Real current/average value shown above the chart -- same role as
  // web's summary-card headline (today's avg glucose, latest A1C,
  // etc.), added in the 2026-12-16 parity pass so mobile's cards show
  // an at-a-glance number, not just a chart.
  headline?: React.ReactNode;
}) {
  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
      <View style={styles.cardHeaderRow}>
        {/* Colored icon badge, matching the same treatment Dashboard's
            metric cards already got (2026-12-15 richness pass) -- these
            cards previously showed a bare icon with no background,
            inconsistent with the rest of tonight's graphics work. */}
        <View style={[styles.cardIconBadge, { backgroundColor: `${color}20` }]}>{icon}</View>
        <Text style={[styles.cardTitle, { color: colors.text }]}>{title}</Text>
      </View>
      {headline}
      {quickLog}
      {points.length > 0 ? (
        <TrendLineChart points={points} color={color} mutedColor={colors.textSecondary} unit={unit} />
      ) : (
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{emptyText}</Text>
      )}
    </View>
  );
}

// Real daily fasting/post-meal averages + a 130 target line, matching
// web's actual Blood Glucose Levels chart shape -- a per-day grouped
// bar pair, not a line through raw individual readings. Fixed width
// (same convention as TrendLineChart, deliberately not a per-chart
// horizontal ScrollView -- see top-of-file comment), capped at the
// last 14 days with data.
function GlucoseBarChart({
  data,
  colors,
}: {
  data: { label: string; fasting: number; postMeal: number }[];
  colors: ThemePalette;
}) {
  const { t } = useTranslation();
  if (data.length === 0) return null;
  const width = 320;
  const height = 150;
  const padBottom = 24;
  const padTop = 10;
  const target = 130;
  const maxValue = Math.max(180, target, ...data.flatMap((d) => [d.fasting, d.postMeal]));
  const plotH = height - padTop - padBottom;
  const colWidth = width / data.length;
  const barWidth = Math.min(10, colWidth * 0.3);
  const yFor = (v: number) => padTop + plotH - (v / maxValue) * plotH;
  const targetY = yFor(target);
  const labelStep = Math.max(1, Math.ceil(data.length / 6));

  return (
    <View>
      <Svg width="100%" height={height + 16} viewBox={`0 0 ${width} ${height + 16}`}>
        <SvgLine x1={0} y1={targetY} x2={width} y2={targetY} stroke="#10b981" strokeWidth={1} strokeDasharray="4,3" />
        <SvgText x={width - 2} y={targetY - 4} fontSize="8" fill="#10b981" textAnchor="end">{t('chartsTarget130')}</SvgText>
        {data.map((d, i) => {
          const cx = i * colWidth + colWidth / 2;
          return (
            <React.Fragment key={i}>
              {d.fasting > 0 && (
                <Rect x={cx - barWidth - 1} y={yFor(d.fasting)} width={barWidth} height={Math.max(1, padTop + plotH - yFor(d.fasting))} fill="#f44336" rx={2} />
              )}
              {d.postMeal > 0 && (
                <Rect x={cx + 1} y={yFor(d.postMeal)} width={barWidth} height={Math.max(1, padTop + plotH - yFor(d.postMeal))} fill="#00bcd4" rx={2} />
              )}
              {i % labelStep === 0 && (
                <SvgText x={cx} y={height + 12} fontSize="8" fill={colors.textSecondary} textAnchor="middle">{d.label}</SvgText>
              )}
            </React.Fragment>
          );
        })}
      </Svg>
      <View style={styles.glucoseLegend}>
        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#f44336' }]} /><Text style={[styles.legendText, { color: colors.textSecondary }]}>{t('chartsFasting')}</Text></View>
        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#00bcd4' }]} /><Text style={[styles.legendText, { color: colors.textSecondary }]}>{t('chartsPostMeal')}</Text></View>
        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#10b981' }]} /><Text style={[styles.legendText, { color: colors.textSecondary }]}>{t('chartsTarget')}</Text></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  rangeRow: { flexDirection: 'row', gap: 8 },
  rangeChip: { flex: 1, borderRadius: 999, paddingVertical: 9, alignItems: 'center' },
  card: { ...CardShadow, borderRadius: 14, borderWidth: 1.5, padding: Spacing.three, gap: Spacing.two },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardIconBadge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  emptyText: { fontSize: 13, fontStyle: 'italic' },
  quickLogRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  quickLogInput: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  typeToggle: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9 },
  saveChip: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9, minWidth: 54, alignItems: 'center' },
  saveChipDisabled: { opacity: 0.5 },
  saveChipText: { color: '#06161d', fontSize: 13, fontWeight: '700' },
  bpValue: { fontSize: 22, fontWeight: '700' },
  bpUnit: { fontSize: 13, fontWeight: '500' },
  bpLink: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
  headlineValue: { fontSize: 22, fontWeight: '700' },
  headlineSub: { fontSize: 12.5, fontWeight: '500' },
  glucoseLegend: { flexDirection: 'row', gap: 14, marginTop: 4, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11 },
});
