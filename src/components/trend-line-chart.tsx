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
// fill under the curve (SVG LinearGradient -- a genuine enhancement
// over web's own plainer hand-rolled chart, in the spirit of "more
// sophisticated" rather than a literal line-for-line port), every
// x-axis label shown on a horizontal scroll for more than a handful of
// points (web's own ChartsGraphs.tsx does show every label, just via a
// synced-scroll row -- mobile previously only showed the first/last),
// a thicker line, and bigger point markers.

import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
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
const POINT_GAP = 44; // px of horizontal room per data point, for the scrollable variant

export default function TrendLineChart({ points, color, mutedColor, unit, height = 170 }: TrendLineChartProps) {
  if (points.length === 0) return null;

  const padding = 28;
  const padRight = 14;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  // Wide enough to give every point real breathing room once there are
  // more than ~7 of them (a month/quarter range) -- the chart scrolls
  // horizontally rather than cramming everything into one fixed width.
  const contentWidth = Math.max(280, points.length * POINT_GAP);
  const width = contentWidth + padding + padRight;

  const toX = (i: number) => padding + (points.length > 1 ? (i / (points.length - 1)) * contentWidth : contentWidth / 2);
  const toY = (v: number) => height - padding - ((v - min) / range) * (height - padding * 2);

  const coords = points.map((p, i) => `${toX(i)},${toY(p.value)}`).join(' ');
  const areaPath = `M${toX(0)},${height - padding} L${coords.split(' ').join(' L')} L${toX(points.length - 1)},${height - padding} Z`;

  const gridValues = Array.from({ length: GRID_LINES }, (_, i) => min + (range * (GRID_LINES - 1 - i)) / (GRID_LINES - 1));
  const gradId = `trendFill-${color.replace('#', '')}`;

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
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
              <Circle key={i} cx={toX(i)} cy={toY(p.value)} r={3.5} fill={color} />
            ))}
          </Svg>
          <View style={[styles.axisRow, { width }]}>
            {points.map((p, i) => (
              <Text key={i} style={[styles.axisLabel, { color: mutedColor, width: POINT_GAP }]} numberOfLines={1}>
                {p.label}
              </Text>
            ))}
          </View>
        </View>
      </ScrollView>
      {!!unit && <Text style={[styles.unitLabel, { color: mutedColor }]}>{unit}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  axisRow: { flexDirection: 'row', marginTop: 2, paddingLeft: 14 },
  axisLabel: { fontSize: 9.5, textAlign: 'center' },
  unitLabel: { fontSize: 10, marginTop: 4, textAlign: 'right' },
});
