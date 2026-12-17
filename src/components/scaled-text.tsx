// Drop-in replacement for React Native's own `Text`, scaled by the
// app's own text-size preference (Settings -> Display Settings ->
// Small/Medium/Large) -- parity with web's text-size control, which on
// web scales the WHOLE page via one CSS custom property (`--text-zoom`)
// with no per-element change needed.
//
// React Native has no equivalent global mechanism, and this app's ~16
// screens each declare dozens of literal `fontSize` numbers in their
// own StyleSheet.create() calls -- threading a scale multiplier through
// every single one of those individually would be an enormous,
// high-risk mechanical rewrite. Instead, every screen's own `import {
// Text } from 'react-native'` was swapped for `import { Text } from
// '../components/scaled-text'` (a one-line, JSX-untouched change per
// file) -- this component reads the active scale from ThemeContext and
// multiplies whatever fontSize that Text element already had (falling
// back to RN's own 14 if none was set), so every existing screen's
// `<Text style={styles.whatever}>` scales correctly with zero other
// changes.
//
// Named `Text` (not `ScaledText`) specifically so the import swap is
// the only change needed -- every call site keeps writing `<Text ...>`
// exactly as it already did.

import React from 'react';
import { Text as RNText, StyleSheet, type TextProps } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';

export function Text(props: TextProps) {
  const { fontScale } = useAppTheme();
  if (fontScale === 1) return <RNText {...props} />;
  const flat = (StyleSheet.flatten(props.style) || {}) as { fontSize?: number };
  const baseFontSize = typeof flat.fontSize === 'number' ? flat.fontSize : 14;
  return <RNText {...props} style={[props.style, { fontSize: baseFontSize * fontScale }]} />;
}
