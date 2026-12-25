// [Layer: Components/UI]
// Top tactical header bar with title, subtitle, offline outbox badge, and action slot.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WifiOff } from 'lucide-react-native';
import { useSession } from '@/Hooks/useSession';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import { StatusPill } from '@/Shared/StatusPill';

export interface TacticalHeaderProps {
  title: string;
  subtitle?: string;
  rightElement?: React.ReactNode;
  showOfflineBadge?: boolean;
}

export const TacticalHeader: React.FC<TacticalHeaderProps> = ({
  title,
  subtitle,
  rightElement,
  showOfflineBadge = true,
}) => {
  const { pendingOutboxCount } = useSession();
  const layout = useResponsiveLayout();

  return (
    <View
      style={[
        styles.container,
        {
          paddingHorizontal: layout.fluidPad,
          paddingVertical: layout.isCompactPhone ? SPACING.sm : SPACING.sm + 4,
          gap: layout.isCompactPhone ? SPACING.xs : SPACING.sm,
        },
      ]}
    >
      <View style={styles.leftColumn}>
        <Text style={[styles.title, { fontSize: layout.fluidTitle }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { fontSize: layout.fluidXs }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View
        style={[
          styles.rightColumn,
          { gap: layout.isCompactPhone ? SPACING.xs : SPACING.sm },
        ]}
      >
        {showOfflineBadge && pendingOutboxCount > 0 ? (
          <View style={styles.outboxWrap}>
            <WifiOff size={13} color={COLORS.warning} />
            <StatusPill label={`OUTBOX ${pendingOutboxCount}`} tone="warning" />
          </View>
        ) : null}
        {rightElement}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
    backgroundColor: COLORS.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: WEB_LAYOUT_COLORS.resqGlassBorder,
  },
  leftColumn: {
    flex: 1,
    flexShrink: 1,
    minWidth: 110,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textOnDark,
    letterSpacing: 0.3,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMutedOnDark,
  },
  rightColumn: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 1,
    minWidth: 0,
    gap: SPACING.sm,
  },
  outboxWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
    borderRadius: RADII.full,
    paddingLeft: 6,
  },
});
