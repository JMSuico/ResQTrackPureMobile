// [Layer: Components/UI]
// Upgraded draggable/swipeable bottom dock with left/right boundary-stopping arrow buttons.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  PixelRatio,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { ChevronLeft, ChevronRight, GripHorizontal } from 'lucide-react-native';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';

const SCROLL_STEP_PX = 160;
const BOUNDARY_EPSILON_PX = 2;
const DOCK_TOP_BORDER = WEB_LAYOUT_COLORS.tacticalGlassBorder;
const DOCK_CONTROL_BORDER = WEB_LAYOUT_COLORS.resqGlassBorderStrong;
const PILL_INACTIVE_BG = WEB_LAYOUT_COLORS.resqGlassBgSoft;
const PILL_INACTIVE_BORDER = WEB_LAYOUT_COLORS.resqGlassBorder;

export interface DraggableBottomDockProps extends BottomTabBarProps {
  accentColor?: string;
  routeOrder?: readonly string[];
  hiddenRoutes?: readonly string[];
}

interface PillLayout {
  x: number;
  width: number;
}

export const DraggableBottomDock: React.FC<DraggableBottomDockProps> = ({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  accentColor = COLORS.primary,
  routeOrder,
  hiddenRoutes,
}) => {
  const layout = useResponsiveLayout();
  const translateXAnim = useRef<Animated.Value>(new Animated.Value(0)).current;

  const [scrollX, setScrollX] = useState<number>(0);
  const [contentWidth, setContentWidth] = useState<number>(0);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [isDraggingDock, setIsDraggingDock] = useState<boolean>(false);

  const scrollXRef = useRef<number>(0);
  const maxScrollXRef = useRef<number>(0);
  const dragStartScrollXRef = useRef<number>(0);
  const itemLayoutsRef = useRef<Record<string, PillLayout>>({});

  const visibleRoutes = useMemo(() => {
    const hiddenSet = new Set(hiddenRoutes ?? []);
    const filtered = state.routes.filter((route) => {
      if (hiddenSet.has(route.name)) {
        return false;
      }
      const descriptor = descriptors[route.key];
      if (!descriptor) {
        return false;
      }
      const options = descriptor.options;
      if (options.hidden) {
        return false;
      }
      const flattenedItemStyle = StyleSheet.flatten(options.tabBarItemStyle);
      if (flattenedItemStyle && flattenedItemStyle.display === 'none') {
        return false;
      }
      return true;
    });

    if (!routeOrder || routeOrder.length === 0) {
      return filtered;
    }

    const orderMap = new Map<string, number>();
    routeOrder.forEach((name, idx) => {
      orderMap.set(name, idx);
    });

    return [...filtered].sort((a, b) => {
      const idxA = orderMap.get(a.name);
      const idxB = orderMap.get(b.name);
      if (idxA !== undefined && idxB !== undefined) {
        return idxA - idxB;
      }
      if (idxA !== undefined) {
        return -1;
      }
      if (idxB !== undefined) {
        return 1;
      }
      return 0;
    });
  }, [descriptors, hiddenRoutes, routeOrder, state.routes]);

  const focusedRouteKey = state.routes[state.index]?.key ?? '';

  const maxScrollX = Math.max(0, contentWidth - containerWidth);
  maxScrollXRef.current = maxScrollX;

  const fitsWithoutScroll =
    contentWidth > 0 &&
    containerWidth > 0 &&
    contentWidth <= containerWidth + BOUNDARY_EPSILON_PX;

  const canScrollLeft =
    maxScrollX > BOUNDARY_EPSILON_PX && scrollX > BOUNDARY_EPSILON_PX;
  const canScrollRight =
    maxScrollX > BOUNDARY_EPSILON_PX && scrollX < maxScrollX - BOUNDARY_EPSILON_PX;

  const scrollToOffset = useCallback(
    (targetX: number, animated: boolean, syncState = true): void => {
      const clamped = Math.max(0, Math.min(maxScrollXRef.current, targetX));
      scrollXRef.current = clamped;
      if (syncState) {
        setScrollX(clamped);
      }
      if (animated) {
        Animated.timing(translateXAnim, {
          toValue: -clamped,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      } else {
        translateXAnim.stopAnimation();
        translateXAnim.setValue(-clamped);
      }
    },
    [translateXAnim]
  );

  const scrollRouteIntoView = useCallback(
    (routeKey: string, animated: boolean): void => {
      if (containerWidth <= 0 || maxScrollXRef.current <= BOUNDARY_EPSILON_PX) {
        return;
      }
      const pill = itemLayoutsRef.current[routeKey];
      if (!pill) {
        return;
      }
      const pad = 12;
      const currentLeft = scrollXRef.current;
      const currentRight = currentLeft + containerWidth;
      const pillLeft = pill.x;
      const pillRight = pill.x + pill.width;

      if (pillLeft < currentLeft + pad) {
        scrollToOffset(pillLeft - pad, animated);
      } else if (pillRight > currentRight - pad) {
        scrollToOffset(pillRight - containerWidth + pad, animated);
      }
    },
    [containerWidth, scrollToOffset]
  );

  useEffect(() => {
    if (!focusedRouteKey) {
      return;
    }
    scrollRouteIntoView(focusedRouteKey, true);
  }, [contentWidth, containerWidth, focusedRouteKey, scrollRouteIntoView]);

  const handlePanGrant = useCallback((): void => {
    dragStartScrollXRef.current = scrollXRef.current;
    setIsDraggingDock(true);
    void Haptics.selectionAsync();
  }, []);

  const handlePanMove = useCallback(
    (_evt: GestureResponderEvent, gs: PanResponderGestureState): void => {
      const nextX = dragStartScrollXRef.current - gs.dx;
      scrollToOffset(nextX, false, false);
    },
    [scrollToOffset]
  );

  const handlePanFinish = useCallback(
    (_evt: GestureResponderEvent, gs: PanResponderGestureState): void => {
      if (Math.abs(gs.vx) > 0.15) {
        const target = Math.max(
          0,
          Math.min(maxScrollXRef.current, scrollXRef.current - gs.vx * 110)
        );
        scrollToOffset(target, true, true);
      } else {
        setScrollX(scrollXRef.current);
      }
      setIsDraggingDock(false);
    },
    [scrollToOffset]
  );

  const handlePanTerminate = useCallback((): void => {
    setScrollX(scrollXRef.current);
    setIsDraggingDock(false);
  }, []);

  const panHandlersRef = useRef({
    onGrant: handlePanGrant,
    onMove: handlePanMove,
    onRelease: handlePanFinish,
    onTerminate: handlePanTerminate,
  });
  panHandlersRef.current = {
    onGrant: handlePanGrant,
    onMove: handlePanMove,
    onRelease: handlePanFinish,
    onTerminate: handlePanTerminate,
  };

  const hintPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_evt, gs) => Math.abs(gs.dx) > 2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => panHandlersRef.current.onGrant(),
        onPanResponderMove: (evt, gs) => panHandlersRef.current.onMove(evt, gs),
        onPanResponderRelease: (evt, gs) => panHandlersRef.current.onRelease(evt, gs),
        onPanResponderTerminate: () => panHandlersRef.current.onTerminate(),
      }),
    []
  );

  const stripPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gs) =>
          maxScrollXRef.current > BOUNDARY_EPSILON_PX &&
          Math.abs(gs.dx) > 10 &&
          Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => panHandlersRef.current.onGrant(),
        onPanResponderMove: (evt, gs) => panHandlersRef.current.onMove(evt, gs),
        onPanResponderRelease: (evt, gs) => panHandlersRef.current.onRelease(evt, gs),
        onPanResponderTerminate: () => panHandlersRef.current.onTerminate(),
      }),
    []
  );

  const handleStepLeft = useCallback((): void => {
    if (!canScrollLeft) {
      return;
    }
    void Haptics.selectionAsync();
    scrollToOffset(scrollXRef.current - SCROLL_STEP_PX, true);
  }, [canScrollLeft, scrollToOffset]);

  const handleStepRight = useCallback((): void => {
    if (!canScrollRight) {
      return;
    }
    void Haptics.selectionAsync();
    scrollToOffset(scrollXRef.current + SCROLL_STEP_PX, true);
  }, [canScrollRight, scrollToOffset]);

  const activateRouteByKey = useCallback(
    (routeKey: string): void => {
      const event = emitter.emit({
        type: 'tabPress',
        target: routeKey,
        canPreventDefault: true,
      });
      void Haptics.selectionAsync();
      if (routeKey !== focusedRouteKey && !event.defaultPrevented) {
        navigateToTab(routeKey);
      }
      scrollRouteIntoView(routeKey, true);
    },
    [emitter, focusedRouteKey, navigateToTab, scrollRouteIntoView]
  );

  const handleContainerLayout = useCallback(
    (event: LayoutChangeEvent): void => {
      const nextWidth = event.nativeEvent.layout.width;
      setContainerWidth(nextWidth);
      const nextMax = Math.max(0, contentWidth - nextWidth);
      maxScrollXRef.current = nextMax;
      if (scrollXRef.current > nextMax) {
        scrollToOffset(nextMax, false);
      }
    },
    [contentWidth, scrollToOffset]
  );

  const handleStripContentLayout = useCallback(
    (event: LayoutChangeEvent): void => {
      const nextContentWidth = event.nativeEvent.layout.width;
      setContentWidth(nextContentWidth);
      const nextMax = Math.max(0, nextContentWidth - containerWidth);
      maxScrollXRef.current = nextMax;
      if (scrollXRef.current > nextMax) {
        scrollToOffset(nextMax, false);
      }
    },
    [containerWidth, scrollToOffset]
  );

  const hintText = useMemo((): string => {
    if (isDraggingDock) {
      return 'Dragging menu';
    }
    if (fitsWithoutScroll || (!canScrollLeft && !canScrollRight)) {
      return 'Tap module tab';
    }
    if (!canScrollLeft && canScrollRight) {
      return 'Swipe or tap right';
    }
    if (canScrollLeft && !canScrollRight) {
      return 'Swipe or tap left';
    }
    return 'Hold and drag menu';
  }, [canScrollLeft, canScrollRight, fitsWithoutScroll, isDraggingDock]);

  const isLowDpiPhoneEmulator =
    !layout.isTablet &&
    Platform.OS === 'android' &&
    PixelRatio.get() < 1.35 &&
    insets.bottom < 16;
  const bottomPad = isLowDpiPhoneEmulator
    ? 76
    : Math.max(SPACING.xs + 2, insets.bottom + (layout.isTablet ? 10 : 12));
  const pillMinWidth = layout.isCompactPhone ? 68 : 78;
  const iconSize = layout.isCompactPhone ? 17 : 18;
  const labelFontSize = layout.isCompactPhone ? 10.5 : 11.5;

  return (
    <View
      style={[
        styles.dockRoot,
        {
          paddingBottom: bottomPad,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          borderTopColor: isDraggingDock ? accentColor : DOCK_TOP_BORDER,
        },
      ]}
    >
      {/* Top Draggable / Swipeable Hint Strip (~20px) */}
      <View
        {...hintPanResponder.panHandlers}
        hitSlop={{ top: 8, bottom: 2, left: 0, right: 0 }}
        testID="dock-drag-handle"
        accessibilityLabel="Hold and drag dock menu horizontally"
        style={[
          styles.hintStrip,
          isDraggingDock && {
            backgroundColor: COLORS.surface,
            borderBottomColor: accentColor,
          },
        ]}
      >
        <ChevronLeft
          size={12}
          color={canScrollLeft ? COLORS.textOnDark : COLORS.textMutedOnDark}
        />
        <View style={styles.hintCenter}>
          <View
            style={[
              styles.dragPill,
              {
                backgroundColor: isDraggingDock
                  ? COLORS.textOnDark
                  : COLORS.textMutedOnDark,
              },
            ]}
          />
          <GripHorizontal
            size={12}
            color={isDraggingDock ? COLORS.textOnDark : COLORS.textMutedOnDark}
          />
          <Text
            style={[
              styles.hintLabel,
              {
                color: isDraggingDock ? COLORS.textOnDark : COLORS.textMutedOnDark,
              },
            ]}
            numberOfLines={1}
          >
            {hintText}
          </Text>
        </View>
        <ChevronRight
          size={12}
          color={canScrollRight ? COLORS.textOnDark : COLORS.textMutedOnDark}
        />
      </View>

      {/* Main Dock Row: Left Boundary Arrow | Scrollable Module Strip | Right Boundary Arrow */}
      <View
        pointerEvents="box-none"
        style={[
          styles.dockRow,
          layout.dockMaxWidth !== undefined && {
            maxWidth: layout.dockMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
      >
        <Pressable
          testID="dock-arrow-left"
          accessibilityRole="button"
          accessibilityLabel="Move dock menu left"
          accessibilityState={{ disabled: !canScrollLeft }}
          disabled={!canScrollLeft}
          onPress={handleStepLeft}
          style={({ pressed }) => [
            styles.arrowBtn,
            !canScrollLeft && styles.arrowBtnDisabled,
            canScrollLeft && pressed && styles.arrowBtnPressed,
          ]}
        >
          <ChevronLeft
            size={20}
            color={canScrollLeft ? COLORS.textOnDark : COLORS.textMutedOnDark}
          />
        </Pressable>

        <View
          {...stripPanResponder.panHandlers}
          collapsable={false}
          onLayout={handleContainerLayout}
          style={styles.scrollWrap}
        >
          <View collapsable={false} style={styles.scrollViewport}>
            <Animated.View
              onLayout={handleStripContentLayout}
              style={[
                styles.scrollContent,
                fitsWithoutScroll && {
                  minWidth: containerWidth,
                  justifyContent: 'center',
                },
                {
                  transform: [{ translateX: translateXAnim }],
                },
              ]}
            >
            {visibleRoutes.map((route) => {
              const descriptor = descriptors[route.key];
              if (!descriptor) {
                return null;
              }
              const { options } = descriptor;
              const isFocused = route.key === focusedRouteKey;
              const label =
                typeof options.tabBarLabel === 'string'
                  ? options.tabBarLabel
                  : options.title ?? route.name;

              const iconColor = isFocused
                ? COLORS.primaryContainer
                : COLORS.textMutedOnDark;

              return (
                <Pressable
                  key={route.key}
                  testID={options.tabBarButtonTestID ?? `dock-tab-${route.name}`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isFocused }}
                  accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                  onPress={() => activateRouteByKey(route.key)}
                  onLayout={(event) => {
                    const { x, width } = event.nativeEvent.layout;
                    itemLayoutsRef.current[route.key] = { x, width };
                    if (isFocused) {
                      scrollRouteIntoView(route.key, false);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.modulePill,
                    {
                      minWidth: pillMinWidth,
                      borderColor: isFocused ? accentColor : PILL_INACTIVE_BORDER,
                      backgroundColor: isFocused
                        ? COLORS.ivoryCard
                        : PILL_INACTIVE_BG,
                    },
                    isDraggingDock &&
                      isFocused && {
                        backgroundColor: COLORS.ivoryCream,
                      },
                    pressed && styles.modulePillPressed,
                  ]}
                >
                  <View
                    style={[
                      styles.activeIndicator,
                      {
                        backgroundColor: isFocused ? accentColor : 'transparent',
                      },
                    ]}
                  />
                  {options.tabBarIcon
                    ? options.tabBarIcon({
                        focused: isFocused,
                        color: iconColor,
                        size: iconSize,
                      })
                    : null}
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.moduleLabel,
                      {
                        fontSize: labelFontSize,
                        color: isFocused
                          ? COLORS.primaryContainer
                          : COLORS.textMutedOnDark,
                        fontWeight: isFocused ? '800' : '600',
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
            </Animated.View>
          </View>
        </View>

        <Pressable
          testID="dock-arrow-right"
          accessibilityRole="button"
          accessibilityLabel="Move dock menu right"
          accessibilityState={{ disabled: !canScrollRight }}
          disabled={!canScrollRight}
          onPress={handleStepRight}
          style={({ pressed }) => [
            styles.arrowBtn,
            !canScrollRight && styles.arrowBtnDisabled,
            canScrollRight && pressed && styles.arrowBtnPressed,
          ]}
        >
          <ChevronRight
            size={20}
            color={canScrollRight ? COLORS.textOnDark : COLORS.textMutedOnDark}
          />
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  dockRoot: {
    backgroundColor: COLORS.surfaceLowest,
    borderTopWidth: 1,
    borderTopColor: DOCK_TOP_BORDER,
    paddingTop: 2,
  },
  hintStrip: {
    height: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DOCK_CONTROL_BORDER,
  },
  hintCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.xs,
  },
  dragPill: {
    width: 22,
    height: 3.5,
    borderRadius: RADII.full,
  },
  hintLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.45,
    flexShrink: 1,
  },
  dockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.xs + 2,
    paddingTop: SPACING.xs + 2,
    gap: SPACING.xs,
  },
  arrowBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: DOCK_CONTROL_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowBtnDisabled: {
    opacity: 0.32,
  },
  arrowBtnPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
  scrollWrap: {
    flex: 1,
    minWidth: 0,
  },
  scrollViewport: {
    width: '100%',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
  },
  scrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    paddingHorizontal: 2,
  },
  modulePill: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
    borderRadius: RADII.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    overflow: 'hidden',
  },
  modulePillPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  activeIndicator: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    height: 2.5,
    borderBottomLeftRadius: RADII.sm,
    borderBottomRightRadius: RADII.sm,
  },
  moduleLabel: {
    letterSpacing: 0.2,
    textAlign: 'center',
  },
});

export default DraggableBottomDock;
