// [Layer: Components/UI]
// Tactical Crimson Clay button primitive with >= 44dp touch target and loading state.

import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';

export type ClayButtonVariant = 'cherry' | 'ivory' | 'danger' | 'outline' | 'success';

export interface ClayButtonProps {
  title: string;
  variant?: ClayButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

const VARIANT_STYLES: Record<
  ClayButtonVariant,
  { backgroundColor: string; borderColor: string; textColor: string }
> = {
  cherry: {
    backgroundColor: WEB_LAYOUT_COLORS.resqCherry,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
    textColor: WEB_LAYOUT_COLORS.resqIvory,
  },
  ivory: {
    backgroundColor: WEB_LAYOUT_COLORS.resqIvory,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    textColor: WEB_LAYOUT_COLORS.resqCherry,
  },
  danger: {
    backgroundColor: COLORS.errorContainer,
    borderColor: COLORS.error,
    textColor: COLORS.textOnDark,
  },
  outline: {
    backgroundColor: 'transparent',
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
    textColor: WEB_LAYOUT_COLORS.resqIvory,
  },
  success: {
    backgroundColor: COLORS.successDark,
    borderColor: COLORS.success,
    textColor: COLORS.textOnDark,
  },
};

export const ClayButton: React.FC<ClayButtonProps> = ({
  title,
  variant = 'cherry',
  disabled = false,
  loading = false,
  icon,
  onPress,
  style,
}) => {
  const layout = useResponsiveLayout();
  const palette = VARIANT_STYLES[variant];
  const isInactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isInactive, busy: loading }}
      disabled={isInactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: Math.max(TOUCH_MIN, layout.touchMin + 2),
          paddingHorizontal: layout.fluidPad,
          paddingVertical: layout.isCompactPhone ? 10 : 12,
          backgroundColor: palette.backgroundColor,
          borderColor: palette.borderColor,
          opacity: isInactive ? 0.55 : pressed ? 0.84 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.textColor} />
      ) : icon ? (
        <View style={styles.iconSlot}>{icon}</View>
      ) : null}
      <Text
        style={[
          styles.label,
          { color: palette.textColor, fontSize: layout.fluidBase, flexShrink: 1 },
        ]}
        numberOfLines={1}
      >
        {title}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 4,
  },
  iconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
