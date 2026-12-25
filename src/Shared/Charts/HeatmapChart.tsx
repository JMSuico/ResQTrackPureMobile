// [Layer: Components/UI]
// 7-day x 6 4-hour PHT (UTC+8) incident density heatmap ported from Web HeatmapChart.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useId, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { X } from 'lucide-react-native';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import {
  COLORS,
  RADII,
  SPACING,
  TOUCH_MIN,
  WEB_LAYOUT_COLORS,
} from '@/LayoutStyles/tokens';

export interface HeatmapChartProps {
  timestamps: Array<string | null | undefined>;
  title?: string;
  subtitle?: string;
}

interface SelectedHeatmapCell {
  dIdx: number;
  hIdx: number;
  day: string;
  blockStart: string;
  blockEnd: string;
  count: number;
}

interface IntensityTier {
  cellBg: string;
  cellBorder: string;
  cellText: string;
  status: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  dotColor: string;
  posture: string;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const HOUR_BLOCKS = ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00'] as const;
const BLOCK_END_LABELS = ['04:00', '08:00', '12:00', '16:00', '20:00', '24:00'] as const;
const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;

const resolveIntensityTier = (val: number, maxVal: number): IntensityTier => {
  if (val <= 0) {
    return {
      cellBg: '#E9D9D0',
      cellBorder: '#D8C2B8',
      cellText: '#7A4E59',
      status: 'ALL CLEAR / ZERO CALLS',
      badgeBg: '#E9D9D0',
      badgeBorder: '#D8C2B8',
      badgeText: '#7A4E59',
      dotColor: '#7A4E59',
      posture: 'Routine readiness posture',
    };
  }

  const ratio = maxVal > 0 ? val / maxVal : 0;

  if (ratio <= 0.2) {
    return {
      cellBg: '#D1FAE5',
      cellBorder: '#6EE7B7',
      cellText: '#065F46',
      status: 'LOW EMERALD MIST',
      badgeBg: '#DCFCE7',
      badgeBorder: '#86EFAC',
      badgeText: '#065F46',
      dotColor: '#10B981',
      posture: 'Routine readiness posture',
    };
  }

  if (ratio <= 0.4) {
    return {
      cellBg: '#FDE68A',
      cellBorder: '#FBBF24',
      cellText: '#78350F',
      status: 'MODERATE AMBER',
      badgeBg: '#FEF3C7',
      badgeBorder: '#FCD34D',
      badgeText: '#78350F',
      dotColor: '#D97706',
      posture: 'Standard triage readiness',
    };
  }

  if (ratio <= 0.65) {
    return {
      cellBg: '#F97316',
      cellBorder: '#EA580C',
      cellText: '#FFFFFF',
      status: 'ELEVATED BURNT ORANGE',
      badgeBg: '#FFEDD5',
      badgeBorder: '#FDBA74',
      badgeText: '#9A3412',
      dotColor: '#EA580C',
      posture: 'Increase mobile patrol density',
    };
  }

  if (ratio <= 0.85) {
    return {
      cellBg: '#E11D48',
      cellBorder: '#BE123C',
      cellText: '#FFFFFF',
      status: 'HIGH ROSE CRIMSON',
      badgeBg: '#FFE4E6',
      badgeBorder: '#FDA4AF',
      badgeText: '#991B1B',
      dotColor: '#E11D48',
      posture: 'Priority apparatus pre-staging advised',
    };
  }

  return {
    cellBg: '#670626',
    cellBorder: '#4A041A',
    cellText: '#F7F1EA',
    status: 'PEAK INTENSITY MAROON',
    badgeBg: '#FFE4E6',
    badgeBorder: '#FDA4AF',
    badgeText: '#991B1B',
    dotColor: '#670626',
    posture: 'Priority apparatus pre-staging required',
  };
};

const buildPhtMatrix = (
  timestamps: Array<string | null | undefined>
): { matrix: number[][]; validCount: number; rawMax: number } => {
  const matrix = DAYS.map(() => HOUR_BLOCKS.map(() => 0));
  let validCount = 0;

  timestamps.forEach((raw) => {
    if (!raw) {
      return;
    }
    const parsed = new Date(raw);
    const epochMs = parsed.getTime();
    if (Number.isNaN(epochMs)) {
      return;
    }
    const phtDate = new Date(epochMs + PHT_OFFSET_MS);
    const utcDay = phtDate.getUTCDay();
    const dayIndex = utcDay === 0 ? 6 : utcDay - 1;
    const blockIndex = Math.min(5, Math.max(0, Math.floor(phtDate.getUTCHours() / 4)));
    matrix[dayIndex][blockIndex] += 1;
    validCount += 1;
  });

  let rawMax = 0;
  matrix.forEach((row) => {
    row.forEach((val) => {
      if (val > rawMax) {
        rawMax = val;
      }
    });
  });

  return { matrix, validCount, rawMax };
};

export const HeatmapChart: React.FC<HeatmapChartProps> = ({
  timestamps,
  title = 'Weekly Incident Density Heatmap',
  subtitle,
}) => {
  const layout = useResponsiveLayout();
  const rawGradientId = useId();
  const gradientId = useMemo(
    () => `heatmapScaleGrad-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [rawGradientId]
  );
  const [selectedCell, setSelectedCell] = useState<SelectedHeatmapCell | null>(
    null
  );

  const { matrix, validCount, rawMax } = useMemo(
    () => buildPhtMatrix(timestamps),
    [timestamps]
  );

  const normalizationMax = Math.max(1, rawMax);
  const resolvedSubtitle = subtitle ?? `7D x 24H PHT GRID (${validCount} EVENTS)`;

  const selectedTier = selectedCell
    ? resolveIntensityTier(selectedCell.count, normalizationMax)
    : null;

  const handleCellPress = (dIdx: number, hIdx: number, count: number): void => {
    setSelectedCell((prev) => {
      if (prev && prev.dIdx === dIdx && prev.hIdx === hIdx) {
        return null;
      }
      return {
        dIdx,
        hIdx,
        day: DAYS[dIdx],
        blockStart: HOUR_BLOCKS[hIdx],
        blockEnd: BLOCK_END_LABELS[hIdx],
        count,
      };
    });
  };

  return (
    <View style={[styles.card, { padding: layout.fluidPad }]}>
      <View style={styles.headerRow}>
        <Text
          style={[styles.titleText, { fontSize: layout.fluidSm }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        <View style={styles.subtitlePill}>
          <View style={styles.pulseDot} />
          <Text
            style={[styles.subtitleText, { fontSize: layout.fluidXs }]}
            numberOfLines={1}
          >
            {resolvedSubtitle}
          </Text>
        </View>
      </View>

      {validCount === 0 ? (
        <View style={styles.emptyNoticeBanner}>
          <Text style={[styles.emptyNoticeText, { fontSize: layout.fluidXs }]}>
            No timestamped activity yet
          </Text>
        </View>
      ) : null}

      <View style={styles.gridWrap}>
        <View style={styles.axisRow}>
          <Text style={styles.cornerDayLabel}>DAY</Text>
          <View style={styles.cellsRow}>
            {HOUR_BLOCKS.map((blockLabel, hIdx) => {
              const isColSelected = selectedCell?.hIdx === hIdx;
              return (
                <View key={blockLabel} style={styles.hourHeaderCell}>
                  <Text
                    style={[
                      styles.hourHeaderText,
                      isColSelected && styles.axisLabelSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {blockLabel.slice(0, 2)}h
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {DAYS.map((day, dIdx) => {
          const isRowSelected = selectedCell?.dIdx === dIdx;
          return (
            <View key={day} style={styles.matrixRow}>
              <Text
                style={[
                  styles.dayLabel,
                  isRowSelected && styles.axisLabelSelected,
                ]}
              >
                {day}
              </Text>
              <View style={styles.cellsRow}>
                {matrix[dIdx].map((val, hIdx) => {
                  const tier = resolveIntensityTier(val, normalizationMax);
                  const isCellSelected =
                    selectedCell?.dIdx === dIdx && selectedCell?.hIdx === hIdx;

                  return (
                    <Pressable
                      key={`${day}-${HOUR_BLOCKS[hIdx]}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${day} ${HOUR_BLOCKS[hIdx]} to ${BLOCK_END_LABELS[hIdx]} PHT: ${val} incidents`}
                      accessibilityState={{ selected: isCellSelected }}
                      hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
                      onPress={() => handleCellPress(dIdx, hIdx, val)}
                      style={({ pressed }) => [
                        styles.cell,
                        {
                          backgroundColor: tier.cellBg,
                          borderColor: isCellSelected
                            ? WEB_LAYOUT_COLORS.resqCherry
                            : tier.cellBorder,
                          borderWidth: isCellSelected ? 2 : 1,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.cellValueText,
                          {
                            color: tier.cellText,
                            fontWeight: val > 0 ? '800' : '600',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {val > 0 ? val : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>

      {selectedCell && selectedTier ? (
        <View style={styles.readoutCard}>
          <View style={styles.readoutHeader}>
            <View style={styles.readoutTitleRow}>
              <View
                style={[
                  styles.readoutDot,
                  { backgroundColor: selectedTier.dotColor },
                ]}
              />
              <Text style={styles.readoutWindowText}>
                {selectedCell.day} {selectedCell.blockStart} - {selectedCell.blockEnd} PHT
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss heatmap cell details"
              onPress={() => setSelectedCell(null)}
              style={({ pressed }) => [
                styles.dismissBtn,
                pressed && styles.dismissBtnPressed,
              ]}
            >
              <X size={14} color={WEB_LAYOUT_COLORS.resqCherry} />
            </Pressable>
          </View>

          <View style={styles.readoutRow}>
            <Text style={styles.readoutLabel}>Incident Count:</Text>
            <Text style={styles.readoutCountText}>
              {selectedCell.count}{' '}
              {selectedCell.count === 1 ? 'Recorded Incident' : 'Recorded Incidents'}
            </Text>
          </View>

          <View style={styles.readoutRow}>
            <Text style={styles.readoutLabel}>Intensity Tier:</Text>
            <View
              style={[
                styles.tierBadge,
                {
                  backgroundColor: selectedTier.badgeBg,
                  borderColor: selectedTier.badgeBorder,
                },
              ]}
            >
              <Text style={[styles.tierBadgeText, { color: selectedTier.badgeText }]}>
                {selectedTier.status}
              </Text>
            </View>
          </View>

          <View style={styles.postureDivider}>
            <Text style={styles.postureHeading}>DISPATCH POSTURE</Text>
            <Text style={[styles.postureValue, { color: selectedTier.badgeText }]}>
              {selectedTier.posture}
            </Text>
          </View>
        </View>
      ) : (
        <Text style={[styles.tapHint, { fontSize: layout.fluidXs }]}>
          Tap any 4-hour PHT cell to inspect incident density
        </Text>
      )}

      <View style={styles.legendSection}>
        <Text style={styles.legendHeading}>COLOR INTENSITY SCALE</Text>
        <View style={styles.legendBarRow}>
          <View style={styles.legendEmptyGroup}>
            <View style={styles.legendEmptySwatch} />
            <Text style={styles.legendLabel}>None (0)</Text>
          </View>

          <View style={styles.gradientWrap}>
            <Svg width="100%" height={12}>
              <Defs>
                <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <Stop offset="0%" stopColor="#D1FAE5" />
                  <Stop offset="25%" stopColor="#FDE68A" />
                  <Stop offset="55%" stopColor="#F97316" />
                  <Stop offset="80%" stopColor="#E11D48" />
                  <Stop offset="100%" stopColor="#670626" />
                </LinearGradient>
              </Defs>
              <Rect
                x={0}
                y={0}
                width="100%"
                height={12}
                rx={6}
                ry={6}
                fill={`url(#${gradientId})`}
                stroke={WEB_LAYOUT_COLORS.tacticalCardBorder}
                strokeWidth={1}
              />
            </Svg>
          </View>

          <Text style={styles.legendPeakText}>Peak ({rawMax})</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: WEB_LAYOUT_COLORS.resqIvory,
    borderRadius: RADII.xl,
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.resqBeige,
    gap: SPACING.sm,
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 4,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs + 2,
  },
  titleText: {
    fontWeight: '800',
    color: WEB_LAYOUT_COLORS.resqCherry,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  subtitlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: WEB_LAYOUT_COLORS.resqCherry,
  },
  subtitleText: {
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  emptyNoticeBanner: {
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyNoticeText: {
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    fontWeight: '700',
    textAlign: 'center',
  },
  gridWrap: {
    gap: 5,
    marginTop: 2,
  },
  axisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  cornerDayLabel: {
    width: 34,
    textAlign: 'right',
    fontSize: 10,
    fontWeight: '700',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    letterSpacing: 0.4,
  },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  dayLabel: {
    width: 34,
    textAlign: 'right',
    fontSize: 11.5,
    fontWeight: '600',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
  },
  axisLabelSelected: {
    color: WEB_LAYOUT_COLORS.resqCherry,
    fontWeight: '800',
  },
  cellsRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
  },
  hourHeaderCell: {
    flex: 1,
    alignItems: 'center',
  },
  hourHeaderText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
  },
  cell: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellValueText: {
    fontSize: 12,
  },
  readoutCard: {
    backgroundColor: WEB_LAYOUT_COLORS.resqIvory,
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.resqBeige,
    borderRadius: RADII.lg,
    padding: SPACING.sm + 4,
    gap: SPACING.xs + 2,
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  readoutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: WEB_LAYOUT_COLORS.resqBeige,
    paddingBottom: SPACING.xs,
  },
  readoutTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flexShrink: 1,
  },
  readoutDot: {
    width: 8,
    height: 8,
    borderRadius: RADII.full,
  },
  readoutWindowText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: WEB_LAYOUT_COLORS.resqCherry,
  },
  dismissBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -SPACING.sm,
    marginVertical: -SPACING.xs,
    borderRadius: RADII.full,
  },
  dismissBtnPressed: {
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  readoutLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
  },
  readoutCountText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: WEB_LAYOUT_COLORS.resqInkOnIvory,
  },
  tierBadge: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.xs + 3,
    paddingVertical: 2,
  },
  tierBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  postureDivider: {
    borderTopWidth: 1,
    borderTopColor: WEB_LAYOUT_COLORS.resqBeige,
    paddingTop: SPACING.xs + 2,
    gap: 2,
  },
  postureHeading: {
    fontSize: 10.5,
    fontWeight: '700',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    letterSpacing: 0.5,
  },
  postureValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  tapHint: {
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    fontWeight: '600',
    textAlign: 'center',
  },
  legendSection: {
    borderTopWidth: 1,
    borderTopColor: WEB_LAYOUT_COLORS.resqBeige,
    paddingTop: SPACING.sm,
    gap: SPACING.xs + 2,
  },
  legendHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: WEB_LAYOUT_COLORS.resqCherry,
    letterSpacing: 0.5,
  },
  legendBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  legendEmptyGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendEmptySwatch: {
    width: 12,
    height: 12,
    borderRadius: 3,
    backgroundColor: '#E9D9D0',
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
  },
  legendLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
  },
  gradientWrap: {
    flex: 1,
    height: 12,
    justifyContent: 'center',
  },
  legendPeakText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: WEB_LAYOUT_COLORS.resqCherry,
  },
});

export default HeatmapChart;
