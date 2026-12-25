// [Layer: Components/UI]
// Tactical Crimson Clay card primitive supporting dark surface, high-contrast ivory, and recessed well variants.

import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';

export type ClayCardVariant = 'dark' | 'ivory' | 'well';

export interface ClayCardProps {
  variant?: ClayCardVariant;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const ClayCard: React.FC<ClayCardProps> = ({
  variant = 'dark',
  style,
  children,
}) => {
  const layout = useResponsiveLayout();

  return (
    <View
      style={[
        styles.base,
        { padding: layout.fluidPad },
        variant === 'dark' && styles.dark,
        variant === 'ivory' && styles.ivory,
        variant === 'well' && styles.well,
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    borderRadius: RADII.xl,
    padding: SPACING.md,
  },
  dark: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalGlassBorder,
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  ivory: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
  },
  well: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.lg,
  },
});
