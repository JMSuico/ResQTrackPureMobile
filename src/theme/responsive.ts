// [Layer: Mobile/Theme]
// Fluid cross-device responsive scale mirroring ResQ Web clamp() tokens & breakpoints.
// Delegates pure layout math to @/shared-domain/deviceCapabilities with zero duplicate logic.
// Zero 'any', zero emojis, universal arrow lambdas (=>).

import { useMemo } from 'react';
import { useWindowDimensions, type ViewStyle } from 'react-native';
import {
  computeBottomSafePadding,
  computeFluidLayout,
  computeTopSafePadding,
  fluidClamp,
  type DeviceClass,
  type FluidLayoutMetrics,
} from '@/shared-domain/deviceCapabilities';

export {
  fluidClamp,
  computeFluidLayout,
  computeTopSafePadding,
  computeBottomSafePadding,
};
export type { DeviceClass, FluidLayoutMetrics };

export const buildFluidContainerStyle = (layout: FluidLayoutMetrics): ViewStyle => ({
  padding: layout.fluidPad,
  gap: layout.fluidGap,
  maxWidth: layout.contentMaxWidth,
  width: '100%',
  alignSelf: 'center',
});

export const useResponsiveLayout = (): FluidLayoutMetrics => {
  const { width, height, fontScale } = useWindowDimensions();
  return useMemo(
    () => computeFluidLayout(width, height, fontScale),
    [width, height, fontScale]
  );
};
