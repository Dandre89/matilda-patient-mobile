// Trend line chart using react-native-svg (already installed as a
// lucide-react-native peer dep -- no new native module, no rebuild
// needed). Not a full charting library -- just enough to draw a real
// line through real points, matching the "no estimates" ethos: every
// point plotted is a real logged value, nothing interpolated or
// synthesized for days with no reading.
//
// Richer graphics pass, 2026-12-15 (Darren, live: "in charts and
// metrics, there should definitely be more of a chart to it where
// we're seeing something graphically richer and more sophisticated").
// This one shared component backs all 6 trend charts on the Charts &
// Metrics screen (Glucose/A1C/Weight/Heart Rate/SpO2/Stress), so a
// single upgrade here cascades across the whole screen. Added: real
// horizontal gridlines (not just a single baseline), a gradient area
// fill under the curve (SVG LinearGradient).
//
// CORRECTED, same day: the first version of this upgrade wrapped each
// chart in its own horizontal ScrollView (to show every x-axis label
// for month/quarter ranges). Darren immediately reported the Charts
// screen's main vertical scrollbar rendering wrong (cut off on the
// left). Root cause: nesting several horizontal ScrollViews (one per
// chart, 6-8 of them) inside the page's outer vertical ScrollView is a
// known source of exactly this kind of scroll-indicator/gesture
// confusion on iOS. Fixed by removing the nested ScrollView entirely --
// back to a single fixed-width SVG, with x-axis labels intelligently
// SAMPLED (at most ~5, evenly spaced, always including the first/last)
// instead of either "only first/last" (the pre-richer-pass version) or
// "literally every one, requiring a nested scroll" (this morning's
// regression).

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from './scaled-text';
import Svg, { Polyline, Circle, Line, Text as SvgText, Defs, LinearGradient, Stop, Path } from 'react-native-svg';
import { Spacing } from '../constants/theme';

interface Point {
  label: string;
  value: number;
}

interface TrendLineChartProps {
  points: Point[];
  color: string;
  mutedColor: string;
  unit?: string;
  height?: number;
}

const GRID_LINES = 3; // horizontal reference lines, evenly spaced between min and max
const MAX_LABELS = 5; // x-axis labels shown, evenly sampled, always including first/last

export default function TrendLineChart({ points, color, mutedColor, unit, height = 170 }: TrendLineChartProps) {
  if (points.length === 0) return null;

  const width = 320;
  const padding = 28;
  const padRight = 14;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const toX = (i: number) => padding + (points.length > 1 ? (i / (points.length - 1)) * (width - padding - padRight) : (width - padding - padRight) / 2);
  const toY = (v: number) => height - padding - ((v - min) / range) * (height - padding * 2);

  const coords = points.map((p, i) => `${toX(i)},${toY(p.value)}`).join(' ');
  const areaPath = `M${toX(0)},${height - padding} L${coords.split(' ').join(' L')} L${toX(points.length - 1)},${height - padding} Z`;

  const gridValues = Array.from({ length: GRID_LINES }, (_, i) => min + (range * (GRID_LINES - 1 - i)) / (GRID_LINES - 1));
  const gradId = `trendFill-${color.replace('#', '')}`;

  // Evenly-sampled label indices -- always the first and last point,
  // plus up to MAX_LABELS-2 more spread between them. For a short
  // range (<= MAX_LABELS points) this just shows every label, same as
  // web's own ChartsGraphs.tsx does for its typical week-length view.
  const labelIndices: number[] = (() => {
    if (points.length <= MAX_LABELS) return points.map((_, i) => i);
    const idxs = new Set<number>();
    for (let i = 0; i < MAX_LABELS; i++) {
      idxs.add(Math.round((i / (MAX_LABELS - 1)) * (points.length - 1)));
    }
    return Array.from(idxs).sort((a, b) => a - b);
  })();

  return (
    <View>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.3} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>

        {/* Horizontal gridlines, evenly spaced between the real min and max --
            a genuine reference grid, not just a single bottom baseline. */}
        {gridValues.map((v, i) => {
          const y = toY(v);
          return (
            <React.Fragment key={i}>
              <Line x1={padding} y1={y} x2={width - padRight} y2={y} stroke={mutedColor} strokeOpacity={0.15} strokeWidth={1} strokeDasharray={i === 0 || i === GRID_LINES - 1 ? undefined : '4,4'} />
              <SvgText x={2} y={y + 3} fontSize={9} fill={mutedColor}>
                {Math.round(v * 10) / 10}
              </SvgText>
            </React.Fragment>
          );
        })}

        {/* Gradient area fill under the curve. */}
        <Path d={areaPath} fill={`url(#${gradId})`} stroke="none" />

        <Polyline points={coords} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <Circle key={i} cx={toX(i)} cy={toY(p.value)} r={3} fill={color} />
        ))}
      </Svg>
      <View style={styles.axisRow}>
        {labelIndices.map((i) => (
          <Text key={i} style={[styles.axisLabel, { color: mutedColor }]} numberOfLines={1}>
            {points[i]?.label}
          </Text>
        ))}
      </View>
      {!!unit && <Text style={[styles.unitLabel, { color: mutedColor }]}>{unit}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2, paddingHorizontal: Spacing.one },
  axisLabel: { fontSize: 10 },
  unitLabel: { fontSize: 10, marginTop: 4, textAlign: 'right' },
});
