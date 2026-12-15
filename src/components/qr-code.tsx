// Dependency-free(ish) QR code renderer for React Native -- no RN-specific
// QR library needed. Reuses the `qrcode` npm package (the exact same
// package the web app's TwoFactorSettings.tsx already uses) purely for
// its environment-agnostic matrix-encoding step (`QRCode.create()`,
// plain JS, no canvas/DOM dependency), then draws the result as a single
// SVG <Path> via react-native-svg (already installed/linked -- no new
// native module, no EAS rebuild). This is a one-time `npm install` only
// (the `qrcode` package itself has no native code), not a dev-client
// rebuild, same category as the Food Log picker's data file.

import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import Svg, { Path, Rect } from 'react-native-svg';

interface Props {
  value: string;
  size?: number;
  foreground?: string;
  background?: string;
}

export default function QrCodeView({ value, size = 180, foreground = '#000000', background = '#ffffff' }: Props) {
  const { pathData, moduleCount } = useMemo(() => {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const { size: count, data } = qr.modules;
      const parts: string[] = [];
      for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
          if (data[row * count + col]) {
            parts.push(`M${col},${row}h1v1h-1z`);
          }
        }
      }
      return { pathData: parts.join(''), moduleCount: count };
    } catch {
      return { pathData: '', moduleCount: 0 };
    }
  }, [value]);

  if (!moduleCount) return null;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${moduleCount} ${moduleCount}`}>
      <Rect x={0} y={0} width={moduleCount} height={moduleCount} fill={background} />
      <Path d={pathData} fill={foreground} />
    </Svg>
  );
}
