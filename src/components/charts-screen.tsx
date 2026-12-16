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

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  useColorScheme,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Droplet, Activity, Heart, Moon, Scale, Wind, Brain, ChevronRight } from 'lucide-react-native';
import { apiGet, apiPost } from '../api/client';
import { Colors, Spacing, CardShadow } from '../constants/theme';
import TrendLineChart from './trend-line-chart';

interface GlucoseReading { value: number; date: string; time: string }
interface WeightLog { id: number; date: string; weight: number }
interface A1cLog { id: number; date: string; value: number }
interface SleepLog { id: number; date: string; deep: number; light: number; rem: number; awake: number }
interface BpLog { id: number; measured_at: string; systolic: number; diastolic: number }
interface DayAvg { date: string; avg: number; min: number; max: number }
interface Envelope<T> { success: boolean; data: T }

const RANGES: { id: 7 | 30 | 90; label: string }[] = [
  { id: 7, label: 'Week' },
  { id: 30, label: 'Month' },
  { id: 90, label: 'Quarter' },
];

function shortDate(dateStr: string): string {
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
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
function todayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function ChartsScreen() {
  const scheme = useColorScheme() ?? 'dark';
  const colors = Colors[scheme];
  const navigation = useNavigation<any>();

  const [days, setDays] = useState<7 | 30 | 90>(7);
  const [glucose, setGlucose] = useState<GlucoseReading[]>([]);
  const [weight, setWeight] = useState<WeightLog[]>([]);
  const [a1c, setA1c] = useState<A1cLog[]>([]);
  const [sleep, setSleep] = useState<SleepLog[]>([]);
  const [bp, setBp] = useState<BpLog[]>([]);
  const [heartRate, setHeartRate] = useState<DayAvg[]>([]);
  const [spo2, setSpo2] = useState<DayAvg[]>([]);
  const [stress, setStress] = useState<DayAvg[]>([]);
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
    ]).then(([glucoseRes, weightRes, a1cRes, sleepRes, bpRes, hrRes, spo2Res, stressRes]) => {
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

  const glucosePoints = useMemo(() => glucose.map((r) => ({ label: shortDate(r.date), value: r.value })), [glucose]);
  const weightPoints = useMemo(() => weight.map((w) => ({ label: shortDate(w.date), value: w.weight })), [weight]);
  const a1cPoints = useMemo(() => a1c.map((r) => ({ label: shortDate(r.date), value: r.value })), [a1c]);
  const sleepPoints = useMemo(
    () => sleep.map((s) => ({ label: shortDate(s.date), value: Number(((s.deep + s.light + s.rem) / 60).toFixed(1)) })),
    [sleep],
  );
  const hrPoints = useMemo(() => heartRate.map((r) => ({ label: shortDate(r.date), value: r.avg })), [heartRate]);
  const spo2Points = useMemo(() => spo2.map((r) => ({ label: shortDate(r.date), value: r.avg })), [spo2]);
  const stressPoints = useMemo(() => stress.map((r) => ({ label: shortDate(r.date), value: r.avg })), [stress]);

  const latestBp = bp[0];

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
              <Text style={{ color: days === r.id ? '#06161d' : colors.text, fontSize: 13, fontWeight: '600' }}>{r.label}</Text>
            </Pressable>
          ))}
        </View>

        {isLoading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: Spacing.four }} />
        ) : (
          <>
            <MetricBlock
              colors={colors}
              icon={<Droplet size={20} color="#f44336" />}
              title="Blood Glucose"
              color="#f44336"
              points={glucosePoints}
              emptyText="No glucose readings in this range."
              quickLog={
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
                    onPress={() => setGlucoseType((t) => (t === 'fasting' ? 'postMeal' : 'fasting'))}
                  >
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{glucoseType === 'fasting' ? 'Fasting' : 'Post-Meal'}</Text>
                  </Pressable>
                  <SaveButton colors={colors} saving={saving === 'glucose'} disabled={!glucoseInput} onPress={logGlucose} />
                </View>
              }
            />

            <MetricBlock
              colors={colors}
              icon={<Activity size={20} color="#9c27b0" />}
              title="A1C"
              color="#9c27b0"
              points={a1cPoints}
              unit="%"
              emptyText="No A1C logged yet."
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
                <Text style={[styles.cardTitle, { color: colors.text }]}>Blood Pressure</Text>
              </View>
              {latestBp ? (
                <Text style={[styles.bpValue, { color: colors.text }]}>
                  {latestBp.systolic}/{latestBp.diastolic} <Text style={styles.bpUnit}>mmHg</Text>
                </Text>
              ) : (
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No blood pressure logged yet.</Text>
              )}
              <Pressable style={styles.bpLink} onPress={() => navigation.navigate('BloodPressure')}>
                <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>View full history & log a reading</Text>
                <ChevronRight size={17} color={colors.accent} />
              </Pressable>
            </View>

            <MetricBlock
              colors={colors}
              icon={<Moon size={20} color="#00bcd4" />}
              title="Sleep"
              color="#00bcd4"
              points={sleepPoints}
              unit="h"
              emptyText="No sleep logged in this range."
              quickLog={
                <View style={styles.quickLogRow}>
                  <TextInput
                    style={[styles.quickLogInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.backgroundSelected }]}
                    placeholder="Hours slept"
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
              title="Weight"
              color="#ff9800"
              points={weightPoints}
              unit="lbs"
              emptyText="No weight logged in this range."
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
              title="Heart Rate"
              color="#e91e63"
              points={hrPoints}
              unit="bpm"
              emptyText="No heart rate data in this range."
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
              title="SpO2 (Blood Oxygen)"
              color="#00bcd4"
              points={spo2Points}
              unit="%"
              emptyText="No SpO2 data in this range."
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
              title="Stress"
              color="#795548"
              points={stressPoints}
              emptyText="No stress data in this range."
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

function SaveButton({ colors, saving, disabled, onPress }: { colors: typeof Colors.dark | typeof Colors.light; saving: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.saveChip, { backgroundColor: colors.accent }, disabled && styles.saveChipDisabled]} onPress={onPress} disabled={disabled || saving}>
      {saving ? <ActivityIndicator size="small" color="#06161d" /> : <Text style={styles.saveChipText}>Save</Text>}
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
}: {
  colors: typeof Colors.dark | typeof Colors.light;
  icon: React.ReactNode;
  title: string;
  color: string;
  points: { label: string; value: number }[];
  unit?: string;
  emptyText: string;
  quickLog: React.ReactNode;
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
      {quickLog}
      {points.length > 0 ? (
        <TrendLineChart points={points} color={color} mutedColor={colors.textSecondary} unit={unit} />
      ) : (
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{emptyText}</Text>
      )}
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
});
