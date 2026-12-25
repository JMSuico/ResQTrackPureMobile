// [Layer: Mobile/Components/Vision]
// Responsibility: Responsive React Native SVG bounding-box overlay & telemetry chip for shared Roboflow + Claude Haiku detections.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. Self-contained (no web imports).

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';
import { Cpu, Database, Zap } from 'lucide-react-native';
import { COLORS, RADII, SPACING } from '@/LayoutStyles/tokens';

export interface RoboflowPredictionBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly className: string;
  readonly confidence: number;
  readonly imageWidth?: number | null;
  readonly imageHeight?: number | null;
}

export interface RoboflowDetectionOverlayProps {
  readonly predictions: readonly RoboflowPredictionBox[];
  readonly fallbackWidth?: number;
  readonly fallbackHeight?: number;
  readonly resizeMode?: 'cover' | 'contain';
  readonly cacheHit?: boolean;
  readonly datasetLabel?: string | null;
  readonly claudeModelLabel?: string | null;
  readonly accentHex?: string;
}

export const RoboflowDetectionOverlay: React.FC<RoboflowDetectionOverlayProps> = ({
  predictions,
  fallbackWidth = 640,
  fallbackHeight = 480,
  resizeMode = 'cover',
  cacheHit = false,
  datasetLabel,
  claudeModelLabel,
  accentHex = COLORS.success,
}) => {
  const cleanDataset = datasetLabel?.trim() || '';
  const cleanClaude = claudeModelLabel?.trim() || '';
  const hasBoxes = Array.isArray(predictions) && predictions.length > 0;
  const hasTelemetry = Boolean(cleanDataset || cacheHit || cleanClaude);

  if (!hasBoxes && !hasTelemetry) {
    return null;
  }

  const sized = predictions.find(
    (p) =>
      typeof p.imageWidth === 'number' &&
      p.imageWidth > 0 &&
      typeof p.imageHeight === 'number' &&
      p.imageHeight > 0
  );
  const viewW = sized?.imageWidth ?? (fallbackWidth > 0 ? fallbackWidth : 640);
  const viewH = sized?.imageHeight ?? (fallbackHeight > 0 ? fallbackHeight : 480);
  const unit = Math.max(0.75, viewW / 640);

  return (
    <View style={styles.overlayRoot} pointerEvents="none">
      {hasBoxes ? (
        <Svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          preserveAspectRatio={resizeMode === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice'}
          style={StyleSheet.absoluteFill}
        >
          {predictions.map((pred, idx) => {
            const boxX = Math.max(1, Math.min(viewW - 6, pred.x - pred.width / 2));
            const boxY = Math.max(1, Math.min(viewH - 6, pred.y - pred.height / 2));
            const boxW = Math.max(4, Math.min(viewW - boxX - 1, pred.width));
            const boxH = Math.max(4, Math.min(viewH - boxY - 1, pred.height));
            const pct = Math.round(Math.max(0, Math.min(1, pred.confidence)) * 100);
            const labelText = `${pred.className} ${pct}%`;
            const pillH = Math.round(22 * unit);
            const fontSize = Math.round(12 * unit);
            const pillW = Math.min(
              viewW - boxX - 2,
              Math.max(
                Math.round(64 * unit),
                Math.round(labelText.length * 7.2 * unit + 16 * unit)
              )
            );
            const pillY = boxY >= pillH + 4 ? boxY - pillH - 2 : boxY + 2;

            return (
              <G key={`${pred.className}-${idx}`}>
                <Rect
                  x={boxX}
                  y={boxY}
                  width={boxW}
                  height={boxH}
                  rx={Math.round(8 * unit)}
                  ry={Math.round(8 * unit)}
                  fill={accentHex}
                  fillOpacity={0.12}
                  stroke={accentHex}
                  strokeWidth={Math.max(2, 2.5 * unit)}
                />
                <Rect
                  x={boxX}
                  y={pillY}
                  width={pillW}
                  height={pillH}
                  rx={Math.round(5 * unit)}
                  ry={Math.round(5 * unit)}
                  fill={accentHex}
                />
                <SvgText
                  x={boxX + Math.round(7 * unit)}
                  y={pillY + Math.round(15 * unit)}
                  fill={COLORS.background}
                  fontSize={fontSize}
                  fontWeight="700"
                >
                  {labelText}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      ) : null}

      {hasTelemetry ? (
        <View style={styles.telemetryRow}>
          {cleanDataset ? (
            <View style={styles.telemetryBadge}>
              <Database size={11} color={COLORS.success} />
              <Text style={styles.telemetryText} numberOfLines={1}>
                {cleanDataset}
              </Text>
            </View>
          ) : null}
          {cacheHit ? (
            <View style={styles.telemetryBadge}>
              <Zap size={11} color={COLORS.warning} />
              <Text style={styles.telemetryText} numberOfLines={1}>
                ROBOFLOW CACHED
              </Text>
            </View>
          ) : null}
          {cleanClaude ? (
            <View style={styles.telemetryBadge}>
              <Cpu size={11} color={COLORS.ivoryCard} />
              <Text style={styles.telemetryText} numberOfLines={1}>
                {cleanClaude}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  telemetryRow: {
    position: 'absolute',
    top: SPACING.xs,
    right: SPACING.xs,
    left: SPACING.xs,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 4,
  },
  telemetryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(17, 1, 6, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  telemetryText: {
    color: COLORS.ivoryCard,
    fontSize: 10,
    fontWeight: '800',
  },
});

export default RoboflowDetectionOverlay;
