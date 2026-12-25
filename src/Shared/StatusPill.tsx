// [Layer: Components/UI]
// Compact status badge pill using Tactical Crimson Clay semantic tones (minimum 12px floor).

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';

export type StatusPillTone = 'danger' | 'warning' | 'success' | 'info' | 'neutral';
export type StatusPillSurface = 'dark' | 'light';

export interface StatusPillProps {
  label: string;
  tone?: StatusPillTone;
  surface?: StatusPillSurface;
}

interface PillPalette {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
  dotColor: string;
}

const TONE_MAP_DARK: Record<StatusPillTone, PillPalette> = {
  danger: {
    backgroundColor: COLORS.errorContainer,
    borderColor: COLORS.error,
    textColor: COLORS.error,
    dotColor: COLORS.error,
  },
  warning: {
    backgroundColor: COLORS.warningDark,
    borderColor: COLORS.warning,
    textColor: COLORS.warning,
    dotColor: COLORS.warning,
  },
  success: {
    backgroundColor: COLORS.successDark,
    borderColor: COLORS.success,
    textColor: COLORS.success,
    dotColor: COLORS.success,
  },
  info: {
    backgroundColor: COLORS.primaryContainer,
    borderColor: COLORS.agencyRhuLight,
    textColor: COLORS.agencyRhuLight,
    dotColor: COLORS.agencyRhuLight,
  },
  neutral: {
    backgroundColor: COLORS.primaryContainer,
    borderColor: COLORS.outlineVariant,
    textColor: COLORS.textMutedOnDark,
    dotColor: COLORS.textMutedOnDark,
  },
};

const TONE_MAP_LIGHT: Record<StatusPillTone, PillPalette> = {
  danger: {
    backgroundColor: '#FFE4E6',
    borderColor: '#FDA4AF',
    textColor: '#991B1B',
    dotColor: '#991B1B',
  },
  warning: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
    textColor: '#78350F',
    dotColor: '#78350F',
  },
  success: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
    textColor: '#065F46',
    dotColor: '#065F46',
  },
  info: {
    backgroundColor: '#E0F2FE',
    borderColor: '#7DD3FC',
    textColor: '#0C4A6E',
    dotColor: '#0C4A6E',
  },
  neutral: {
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    textColor: WEB_LAYOUT_COLORS.resqCherry,
    dotColor: WEB_LAYOUT_COLORS.resqCherry,
  },
};

export const StatusPill: React.FC<StatusPillProps> = ({
  label,
  tone = 'neutral',
  surface = 'dark',
}) => {
  const layout = useResponsiveLayout();
  const palette = surface === 'light' ? TONE_MAP_LIGHT[tone] : TONE_MAP_DARK[tone];

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: palette.backgroundColor,
          borderColor: palette.borderColor,
          paddingHorizontal: layout.isCompactPhone ? SPACING.sm : SPACING.sm + 2,
          paddingVertical: layout.isCompactPhone ? 3 : 4,
          gap: layout.isCompactPhone ? 4 : 6,
        },
      ]}
    >
      <View
        style={[
          styles.dot,
          {
            backgroundColor: palette.dotColor,
            width: layout.isCompactPhone ? 6 : 7,
            height: layout.isCompactPhone ? 6 : 7,
          },
        ]}
      />
      <Text
        style={[
          styles.label,
          {
            color: palette.textColor,
            fontSize: layout.fluidXs,
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
  },
  label: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
