// [Layer: Mobile/UI]
// Responsibility: Global reusable Claymorphism pagination bar with selectable page sizes (10, 20, 30, 60, 100).
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { PAGE_SIZE_OPTIONS } from '@/Libs/Domain/pagination';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';

export interface PaginationBarProps {
  readonly currentPage: number;
  readonly pageSize: number;
  readonly totalPages: number;
  readonly totalItems: number;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly canPrevPage: boolean;
  readonly canNextPage: boolean;
  readonly pageSizeOptions?: readonly number[];
  readonly onPrevPage: () => void;
  readonly onNextPage: () => void;
  readonly onChangePageSize: (size: number) => void;
  readonly surface?: 'light' | 'dark';
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  currentPage,
  pageSize,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  canPrevPage,
  canNextPage,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  onPrevPage,
  onNextPage,
  onChangePageSize,
  surface = 'light',
}) => {
  const layout = useResponsiveLayout();
  const isDark = surface === 'dark';

  const rangeStart = totalItems === 0 ? 0 : startIndex + 1;
  const rangeEnd = totalItems === 0 ? 0 : endIndex;

  return (
    <View
      style={[
        styles.container,
        isDark ? styles.containerDark : styles.containerLight,
        { padding: layout.fluidGap, gap: layout.fluidGap * 0.75 },
      ]}
    >
      <View style={styles.topRow}>
        <Text
          style={[
            styles.rangeText,
            isDark ? styles.textOnDark : styles.textOnLight,
            { fontSize: layout.fluidXs },
          ]}
        >
          {`${rangeStart}-${rangeEnd} of ${totalItems} | Page ${currentPage}/${totalPages}`}
        </Text>

        <View style={styles.navBtnsRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous page"
            disabled={!canPrevPage}
            onPress={onPrevPage}
            style={({ pressed }) => [
              styles.navBtn,
              isDark ? styles.navBtnDark : styles.navBtnLight,
              !canPrevPage && styles.btnDisabled,
              pressed && styles.pressed,
            ]}
          >
            <ChevronLeft
              size={16}
              color={isDark ? COLORS.textOnDark : COLORS.ivoryInk}
            />
            <Text
              style={[
                styles.navBtnText,
                isDark ? styles.textOnDark : styles.textOnLight,
                { fontSize: layout.fluidXs },
              ]}
            >
              Prev
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next page"
            disabled={!canNextPage}
            onPress={onNextPage}
            style={({ pressed }) => [
              styles.navBtn,
              isDark ? styles.navBtnDark : styles.navBtnLight,
              !canNextPage && styles.btnDisabled,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.navBtnText,
                isDark ? styles.textOnDark : styles.textOnLight,
                { fontSize: layout.fluidXs },
              ]}
            >
              Next
            </Text>
            <ChevronRight
              size={16}
              color={isDark ? COLORS.textOnDark : COLORS.ivoryInk}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.sizeRow}>
        <Text
          style={[
            styles.sizeLabel,
            isDark ? styles.mutedOnDark : styles.mutedOnLight,
            { fontSize: layout.fluidXs },
          ]}
        >
          Rows:
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sizeChipsRow}
        >
          {pageSizeOptions.map((sizeOpt) => {
            const active = pageSize === sizeOpt;
            return (
              <Pressable
                key={sizeOpt}
                accessibilityRole="button"
                accessibilityLabel={`Show ${sizeOpt} items per page`}
                accessibilityState={{ selected: active }}
                onPress={() => onChangePageSize(sizeOpt)}
                style={({ pressed }) => [
                  styles.sizeChip,
                  isDark ? styles.sizeChipDark : styles.sizeChipLight,
                  active && styles.sizeChipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.sizeChipText,
                    isDark ? styles.textOnDark : styles.textOnLight,
                    active && styles.sizeChipTextActive,
                    { fontSize: layout.fluidXs },
                  ]}
                >
                  {String(sizeOpt)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  containerLight: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.ivoryBeige,
  },
  containerDark: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  rangeText: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  navBtnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  navBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  navBtnLight: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryBeige,
  },
  navBtnDark: {
    backgroundColor: COLORS.surfaceHighest,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  navBtnText: {
    fontWeight: '800',
  },
  sizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  sizeLabel: {
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sizeChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  sizeChip: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeChipLight: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryBeige,
  },
  sizeChipDark: {
    backgroundColor: COLORS.surfaceHighest,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  sizeChipActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherry,
  },
  sizeChipText: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  sizeChipTextActive: {
    color: COLORS.textOnDark,
  },
  textOnLight: {
    color: COLORS.ivoryInk,
  },
  textOnDark: {
    color: COLORS.textOnDark,
  },
  mutedOnLight: {
    color: COLORS.ivorySubtleInk,
  },
  mutedOnDark: {
    color: COLORS.textMutedOnDark,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.85,
  },
});

export default PaginationBar;
