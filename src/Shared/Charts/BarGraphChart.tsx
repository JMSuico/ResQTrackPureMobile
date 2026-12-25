// [Layer: Components/UI]
// Vertical SVG severity breakdown bar chart ported from Web BarGraphChart with tap-on-bar Clay Tooltip.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { BarChart2, X } from 'lucide-react-native';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import {
  COLORS,
  RADII,
  SPACING,
  TOUCH_MIN,
  WEB_LAYOUT_COLORS,
} from '@/LayoutStyles/tokens';

export interface BarGraphSeverityData {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface BarGraphChartProps {
  data: BarGraphSeverityData;
  title?: string;
  subtitle?: string;
}

type PriorityBadgeText =
  | 'LOW IMPACT'
  | 'MEDIUM PRIORITY'
  | 'HIGH PRIORITY'
  | 'CRITICAL CODE RED';

interface BarItemSpec {
  key: keyof BarGraphSeverityData;
  label: string;
  value: number;
  color: string;
  priorityText: PriorityBadgeText;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  dotColor: string;
}

const CHART_HEIGHT = 188;
const LEFT_PADDING = 34;
const RIGHT_PADDING = 14;
const TOP_PADDING = 24;
const BOTTOM_PADDING = 28;
const BAR_ELEVATION_OFFSET = 5;

const sanitizeCount = (raw: number): number =>
  Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;

export const BarGraphChart: React.FC<BarGraphChartProps> = ({
  data,
  title = 'Severity Classification Breakdown',
  subtitle,
}) => {
  const layout = useResponsiveLayout();
  const [plotWidth, setPlotWidth] = useState<number>(320);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const items = useMemo<BarItemSpec[]>(
    () => [
      {
        key: 'low',
        label: 'Low',
        value: sanitizeCount(data.low),
        color: '#10B981',
        priorityText: 'LOW IMPACT',
        badgeBg: '#DCFCE7',
        badgeBorder: '#86EFAC',
        badgeText: '#065F46',
        dotColor: '#10B981',
      },
      {
        key: 'medium',
        label: 'Medium',
        value: sanitizeCount(data.medium),
        color: '#F59E0B',
        priorityText: 'MEDIUM PRIORITY',
        badgeBg: '#FEF3C7',
        badgeBorder: '#FCD34D',
        badgeText: '#78350F',
        dotColor: '#D97706',
      },
      {
        key: 'high',
        label: 'High',
        value: sanitizeCount(data.high),
        color: '#EA580C',
        priorityText: 'HIGH PRIORITY',
        badgeBg: '#FFEDD5',
        badgeBorder: '#FDBA74',
        badgeText: '#9A3412',
        dotColor: '#EA580C',
      },
      {
        key: 'critical',
        label: 'Critical',
        value: sanitizeCount(data.critical),
        color: '#DC2626',
        priorityText: 'CRITICAL CODE RED',
        badgeBg: '#FFE4E6',
        badgeBorder: '#FDA4AF',
        badgeText: '#991B1B',
        dotColor: '#991B1B',
      },
    ],
    [data.critical, data.high, data.low, data.medium]
  );

  const totalCount = useMemo(
    () => items.reduce((sum, item) => sum + item.value, 0),
    [items]
  );

  const { yTicks, maxScale } = useMemo(() => {
    const rawPeak = Math.max(...items.map((item) => item.value), 0);
    const step =
      rawPeak <= 4 ? 1 : rawPeak <= 8 ? 2 : Math.ceil((rawPeak * 1.2) / 4);
    const scale = step * 4;
    return {
      yTicks: [0, step, step * 2, step * 3, scale],
      maxScale: scale,
    };
  }, [items]);

  const hasDrawableWidth = plotWidth > 64;
  const innerWidth = hasDrawableWidth
    ? Math.max(1, plotWidth - LEFT_PADDING - RIGHT_PADDING)
    : 1;
  const innerHeight = CHART_HEIGHT - TOP_PADDING - BOTTOM_PADDING;
  const baselineY = CHART_HEIGHT - BOTTOM_PADDING;

  const slotWidth = innerWidth / items.length;
  const maxBarWidthPerSlot = Math.max(2, Math.floor(slotWidth * 0.72));
  const barWidth = Math.min(48, maxBarWidthPerSlot, Math.max(2, Math.floor(slotWidth * 0.56)));
  const gap = Math.max(0, (innerWidth - items.length * barWidth) / (items.length + 1));

  const selectedBar = selectedIndex !== null ? items[selectedIndex] ?? null : null;
  const selectedSharePct =
    selectedBar && totalCount > 0
      ? ((selectedBar.value / totalCount) * 100).toFixed(1)
      : '0.0';

  const handleContainerLayout = (event: LayoutChangeEvent): void => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== plotWidth) {
      setPlotWidth(nextWidth);
    }
  };

  const handleBarPress = (index: number): void => {
    setSelectedIndex((prev) => (prev === index ? null : index));
  };

  return (
    <View style={[styles.card, { padding: layout.fluidPad }]}>
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <BarChart2 size={16} color={WEB_LAYOUT_COLORS.resqCherry} />
          <View style={styles.titleTextWrap}>
            <Text style={[styles.titleText, { fontSize: layout.fluidSm }]} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={[styles.subtitleText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {selectedBar ? (
          <View style={styles.liveSummaryBadge}>
            <Text style={[styles.liveSummaryLabel, { fontSize: layout.fluidXs }]}>
              {selectedBar.label}:{' '}
            </Text>
            <Text
              style={[
                styles.liveSummaryValue,
                { color: selectedBar.badgeText, fontSize: layout.fluidXs },
              ]}
            >
              {selectedBar.value} ({selectedSharePct}%)
            </Text>
          </View>
        ) : (
          <Text style={[styles.totalHint, { fontSize: layout.fluidXs }]}>
            TOTAL {totalCount}
          </Text>
        )}
      </View>

      <View onLayout={handleContainerLayout} style={styles.svgWrap}>
        {hasDrawableWidth ? (
          <Svg width={plotWidth} height={CHART_HEIGHT}>
            {yTicks.map((tickVal) => {
              const tickY = baselineY - (tickVal / maxScale) * innerHeight;
              const isBaseline = tickVal === 0;
              return (
                <G key={`y-tick-${tickVal}`}>
                  <Line
                    x1={LEFT_PADDING}
                    y1={tickY}
                    x2={Math.max(LEFT_PADDING, plotWidth - RIGHT_PADDING)}
                    y2={tickY}
                    stroke={isBaseline ? COLORS.mutedCherry : WEB_LAYOUT_COLORS.resqBeige}
                    strokeOpacity={isBaseline ? 0.65 : 1}
                    strokeDasharray={isBaseline ? undefined : '4,4'}
                    strokeWidth={isBaseline ? 1.2 : 1}
                  />
                  <SvgText
                    x={LEFT_PADDING - 6}
                    y={tickY + 3.5}
                    textAnchor="end"
                    fill={WEB_LAYOUT_COLORS.ivorySubtleInk}
                    fontSize={10}
                    fontWeight="600"
                  >
                    {tickVal}
                  </SvgText>
                </G>
              );
            })}

            {items.map((item, idx) => {
              const rawBarHeight =
                item.value > 0 ? (item.value / maxScale) * innerHeight : 0;
              const barHeight = item.value > 0 ? Math.max(4, rawBarHeight) : 0;
              const x = LEFT_PADDING + gap + idx * (barWidth + gap);
              const isSelected = selectedIndex === idx;
              const isDimmed = selectedIndex !== null && !isSelected;
              const yOffset = isSelected && barHeight > 0 ? BAR_ELEVATION_OFFSET : 0;
              const y = baselineY - barHeight - yOffset;
              const cornerRadius = barHeight > 0 ? Math.min(6, barHeight / 2) : 0;

              return (
                <G key={item.key} opacity={isDimmed ? 0.45 : 1}>
                  {barHeight > 0 ? (
                    <Rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx={cornerRadius}
                      ry={cornerRadius}
                      fill={item.color}
                      stroke={isSelected ? WEB_LAYOUT_COLORS.resqCherry : item.color}
                      strokeWidth={isSelected ? 1.8 : 0}
                    />
                  ) : (
                    <Rect
                      x={x}
                      y={baselineY - 2}
                      width={barWidth}
                      height={2}
                      rx={1}
                      fill={WEB_LAYOUT_COLORS.resqBeige}
                    />
                  )}

                  <SvgText
                    x={x + barWidth / 2}
                    y={Math.max(12, y - 6)}
                    textAnchor="middle"
                    fill={
                      isSelected
                        ? WEB_LAYOUT_COLORS.resqCherry
                        : WEB_LAYOUT_COLORS.resqInkOnIvory
                    }
                    fontSize={isSelected ? 13 : 11.5}
                    fontWeight="700"
                  >
                    {item.value}
                  </SvgText>

                  <SvgText
                    x={x + barWidth / 2}
                    y={CHART_HEIGHT - 8}
                    textAnchor="middle"
                    fill={
                      isSelected
                        ? WEB_LAYOUT_COLORS.resqCherry
                        : WEB_LAYOUT_COLORS.ivorySubtleInk
                    }
                    fontSize={11}
                    fontWeight={isSelected ? '700' : '600'}
                  >
                    {item.label}
                  </SvgText>
                </G>
              );
            })}
          </Svg>
        ) : null}

        {totalCount === 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.emptyBanner,
              {
                left: hasDrawableWidth ? LEFT_PADDING + 8 : 4,
                right: hasDrawableWidth ? RIGHT_PADDING : 4,
                top: TOP_PADDING + Math.round(innerHeight * 0.28),
              },
            ]}
          >
            <Text style={[styles.emptyBannerText, { fontSize: layout.fluidXs }]}>
              No severity data recorded yet
            </Text>
          </View>
        ) : null}

        {hasDrawableWidth ? (
          <View pointerEvents="box-none" style={styles.hitLayer}>
            {items.map((item, idx) => {
              const slotLeft = LEFT_PADDING + gap / 2 + idx * (barWidth + gap);
              const hitWidth = Math.min(plotWidth, Math.max(TOUCH_MIN, barWidth + gap));
              const maxLeft = Math.max(0, plotWidth - hitWidth);
              const adjustedLeft = Math.min(
                maxLeft,
                Math.max(
                  0,
                  slotLeft - Math.max(0, (hitWidth - (barWidth + gap)) / 2)
                )
              );
              const isSelected = selectedIndex === idx;

              return (
                <Pressable
                  key={`hit-${item.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.label} severity: ${item.value} incidents`}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => handleBarPress(idx)}
                  style={[
                    styles.barHitTarget,
                    {
                      left: adjustedLeft,
                      width: hitWidth,
                      height: CHART_HEIGHT,
                    },
                  ]}
                />
              );
            })}
          </View>
        ) : null}
      </View>

      {selectedBar ? (
        <View style={styles.tooltipCard}>
          <View style={styles.tooltipTopRow}>
            <View style={styles.tooltipCategoryRow}>
              <Text style={styles.tooltipKey}>CATEGORY</Text>
              <Text style={styles.tooltipCategoryVal}>{selectedBar.label}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss bar tooltip"
              onPress={() => setSelectedIndex(null)}
              style={({ pressed }) => [
                styles.dismissBtn,
                pressed && styles.dismissBtnPressed,
              ]}
            >
              <X size={14} color={WEB_LAYOUT_COLORS.resqCherry} />
            </Pressable>
          </View>

          <View style={styles.tooltipMetricRow}>
            <Text style={styles.tooltipMetricLabel}>Total Count:</Text>
            <Text style={styles.tooltipMetricVal}>
              <Text style={{ color: selectedBar.badgeText }}>{selectedBar.value}</Text>{' '}
              <Text style={styles.tooltipUnitText}>
                {selectedBar.value === 1 ? 'incident' : 'incidents'}
              </Text>
            </Text>
          </View>

          <View style={styles.tooltipMetricRow}>
            <Text style={styles.tooltipMetricLabel}>Share of Total:</Text>
            <Text style={styles.tooltipMetricVal}>{selectedSharePct}%</Text>
          </View>

          <View
            style={[
              styles.priorityBadge,
              {
                backgroundColor: selectedBar.badgeBg,
                borderColor: selectedBar.badgeBorder,
              },
            ]}
          >
            <View
              style={[
                styles.priorityDot,
                { backgroundColor: selectedBar.dotColor },
              ]}
            />
            <Text
              style={[styles.priorityText, { color: selectedBar.badgeText }]}
              numberOfLines={1}
            >
              {selectedBar.priorityText}
            </Text>
          </View>
        </View>
      ) : (
        <Text style={[styles.tapPrompt, { fontSize: layout.fluidXs }]}>
          Tap a severity bar for count, share, and priority posture
        </Text>
      )}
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    flexShrink: 1,
  },
  titleTextWrap: {
    flexShrink: 1,
  },
  titleText: {
    fontWeight: '800',
    color: WEB_LAYOUT_COLORS.resqCherry,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  subtitleText: {
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    fontWeight: '600',
    marginTop: 1,
  },
  totalHint: {
    fontWeight: '700',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    letterSpacing: 0.5,
  },
  liveSummaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  liveSummaryLabel: {
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    fontWeight: '600',
  },
  liveSummaryValue: {
    fontWeight: '800',
  },
  svgWrap: {
    position: 'relative',
    width: '100%',
    height: CHART_HEIGHT,
    overflow: 'hidden',
  },
  emptyBanner: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
  },
  emptyBannerText: {
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    fontWeight: '700',
    textAlign: 'center',
  },
  hitLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  barHitTarget: {
    position: 'absolute',
    top: 0,
    backgroundColor: 'transparent',
  },
  tooltipCard: {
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
  tooltipTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: WEB_LAYOUT_COLORS.resqBeige,
    paddingBottom: SPACING.xs,
  },
  tooltipCategoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  tooltipKey: {
    fontSize: 11,
    fontWeight: '700',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    letterSpacing: 0.5,
  },
  tooltipCategoryVal: {
    fontSize: 14,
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
  tooltipMetricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  tooltipMetricLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
  },
  tooltipMetricVal: {
    fontSize: 13,
    fontWeight: '800',
    color: WEB_LAYOUT_COLORS.resqInkOnIvory,
  },
  tooltipUnitText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
  },
  priorityBadge: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: 5,
  },
  priorityDot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
  },
  priorityText: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  tapPrompt: {
    color: WEB_LAYOUT_COLORS.ivorySubtleInk,
    fontWeight: '600',
    textAlign: 'center',
    paddingTop: 2,
  },
});

export default BarGraphChart;
