// Minimal, dependency-free trend line chart using react-native-svg
// (already installed as a lucide-react-native peer dep -- no new
// native module, no rebuild needed). Not a full charting library --
// just enough to draw a real line through real points, matching the
// "no estimates" ethos: every point plotted is a real logged value,
// nothing interpolated or synthesized for days with no reading.

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Polyline, Circle, Line, Text as SvgText } from 'react-native-svg';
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

export default function TrendLineChart({ points, color, mutedColor, unit, height = 160 }: TrendLineChartProps) {
  if (points.length === 0) return null;

  const width = 320;
  const padding = 28;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const toX = (i: number) => padding + (i / Math.max(1, points.length - 1)) * (width - padding * 2);
  const toY = (v: number) => height - padding - ((v - min) / range) * (height - padding * 2);

  const coords = points.map((p, i) => `${toX(i)},${toY(p.value)}`).join(' ');

  return (
    <View>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke={mutedColor} strokeOpacity={0.3} strokeWidth={1} />
        <SvgText x={2} y={padding} fontSize={9} fill={mutedColor}>
          {Math.round(max)}
        </SvgText>
        <SvgText x={2} y={height - padding + 3} fontSize={9} fill={mutedColor}>
          {Math.round(min)}
        </SvgText>
        <Polyline points={coords} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <Circle key={i} cx={toX(i)} cy={toY(p.value)} r={2.5} fill={color} />
        ))}
      </Svg>
      <View style={styles.axisRow}>
        <Text style={[styles.axisLabel, { color: mutedColor }]}>{points[0]?.label}</Text>
        <Text style={[styles.axisLabel, { color: mutedColor }]}>{points[points.length - 1]?.label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2, paddingHorizontal: Spacing.one },
  axisLabel: { fontSize: 10.5 },
});
