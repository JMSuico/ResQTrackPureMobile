// [Layer: Mobile/SharedDomain]
// Responsibility: Pure cross-device layout scaling, safe-area padding, camera facing, and Android API compatibility profiles.
// ZERO react-native or expo imports so pure Node tests can import and execute directly.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis.

export type DeviceClass =
  | 'compact-phone'
  | 'phone'
  | 'large-phone'
  | 'tablet'
  | 'wide-tablet';

export type AndroidApiTier =
  | 'legacy-nougat-oreo'
  | 'android-9-pie'
  | 'android-10-12'
  | 'android-13-14'
  | 'android-15-plus';

export interface AndroidApiProfile {
  sdkInt: number;
  tier: AndroidApiTier;
  requiresNotificationRuntimePermission: boolean;
  requiresTwoStepBackgroundLocation: boolean;
  usesEdgeToEdgeByDefault: boolean;
  usesGranularMediaPermissions: boolean;
  supportsNotificationChannels: boolean;
}

export const CAMERA_READY_TIMEOUT_MS = 4500;

export interface FluidLayoutMetrics {
  width: number;
  height: number;
  isCompactPhone: boolean;
  isSmallPhone: boolean;
  isTablet: boolean;
  isWideTablet: boolean;
  isLandscape: boolean;
  isPortrait: boolean;
  isFoldableOrSplit: boolean;
  fontScale: number;
  deviceClass: DeviceClass;
  fluidXs: number;
  fluidSm: number;
  fluidBase: number;
  fluidTitle: number;
  fluidHeader: number;
  fluidPad: number;
  fluidGap: number;
  touchMin: number;
  contentMaxWidth: number;
  modalMaxWidth: number;
  dockMaxWidth: number | undefined;
  gridColumns: 1 | 2 | 3;
  biometricOvalWidth: number;
  biometricOvalHeight: number;
}

const roundTenth = (value: number): number => Math.round(value * 10) / 10;

export const fluidClamp = (
  viewportWidth: number,
  min: number,
  vwSlope: number,
  baseOffset: number,
  max: number
): number => {
  const safeWidth =
    Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 390;
  const preferred = (vwSlope * safeWidth) / 100 + baseOffset;
  const clamped = Math.min(max, Math.max(min, preferred));
  return roundTenth(clamped);
};

const resolveDeviceClass = (
  safeW: number,
  isCompactPhone: boolean,
  isTablet: boolean,
  isWideTablet: boolean
): DeviceClass => {
  if (isWideTablet) {
    return 'wide-tablet';
  }
  if (isTablet) {
    return 'tablet';
  }
  if (isCompactPhone) {
    return 'compact-phone';
  }
  if (safeW > 430) {
    return 'large-phone';
  }
  return 'phone';
};

export const computeFluidLayout = (
  width: number,
  height: number,
  fontScale = 1
): FluidLayoutMetrics => {
  const safeW = Number.isFinite(width) && width > 0 ? width : 390;
  const safeH = Number.isFinite(height) && height > 0 ? height : 844;
  const safeFontScale =
    Number.isFinite(fontScale) && fontScale > 0
      ? Math.min(2.5, Math.max(0.85, fontScale))
      : 1;
  const shortest = Math.min(safeW, safeH);

  const isCompactPhone = safeW < 360;
  const isSmallPhone = safeW < 420;
  const isTablet = shortest >= 600 || safeW >= 640;
  const isWideTablet = safeW >= 900;
  const isLandscape = safeW > safeH;
  const isPortrait = !isLandscape;
  const isFoldableOrSplit = safeW >= 540 && safeW < 640;
  const deviceClass = resolveDeviceClass(
    safeW,
    isCompactPhone,
    isTablet,
    isWideTablet
  );

  const gridColumns: 1 | 2 | 3 = isWideTablet ? 3 : safeW >= 540 ? 2 : 1;
  const contentMaxWidth = isWideTablet ? 1040 : isTablet ? 760 : 560;
  const modalMaxWidth = isTablet ? 640 : 480;
  const dockMaxWidth = isWideTablet ? 920 : isTablet ? 760 : undefined;

  const isLargeFontScale = safeFontScale > 1.25;
  const baseTouchMin = isCompactPhone ? 42 : 44;
  const touchMin = isLargeFontScale
    ? Math.min(
        54,
        Math.max(
          baseTouchMin + 2,
          Math.round(baseTouchMin * (1 + (safeFontScale - 1.25) * 0.25))
        )
      )
    : baseTouchMin;

  // Dampen large fluid typography slightly at > 1.25 system fontScale to prevent header/badge cramping.
  const fontDampen = isLargeFontScale
    ? Math.max(0.78, 1 - (safeFontScale - 1.25) * 0.28)
    : 1;

  const rawXs = fluidClamp(safeW, 10.5, 0.25, 9.5, 12.5);
  const rawSm = fluidClamp(safeW, 11.5, 0.3, 10.5, 14);
  const rawBase = fluidClamp(safeW, 13, 0.45, 11.8, 16);
  const rawTitle = fluidClamp(safeW, 16, 0.85, 14, 24);
  const rawHeader = fluidClamp(safeW, 20, 1.4, 17, 32);
  const rawPad = fluidClamp(safeW, 10, 2.2, 4, 24);
  const rawGap = fluidClamp(safeW, 8, 1.5, 3, 18);

  const fluidXs = isLargeFontScale
    ? Math.max(9.5, roundTenth(rawXs * fontDampen))
    : rawXs;
  const fluidSm = isLargeFontScale
    ? Math.max(10.5, roundTenth(rawSm * fontDampen))
    : rawSm;
  const fluidBase = isLargeFontScale
    ? Math.max(12, roundTenth(rawBase * fontDampen))
    : rawBase;
  const fluidTitle = isLargeFontScale
    ? Math.max(14, roundTenth(rawTitle * fontDampen))
    : rawTitle;
  const fluidHeader = isLargeFontScale
    ? Math.max(17, roundTenth(rawHeader * fontDampen))
    : rawHeader;
  const fluidPad = rawPad;
  const fluidGap = isLargeFontScale
    ? Math.min(22, roundTenth(rawGap + (safeFontScale - 1.25) * 4))
    : rawGap;

  const biometricOvalWidth = Math.round(
    Math.min(280, Math.max(176, Math.min(safeW * 0.62, safeH * 0.34)))
  );
  const biometricOvalHeight = Math.round(
    Math.min(350, biometricOvalWidth * 1.28)
  );

  return {
    width: safeW,
    height: safeH,
    isCompactPhone,
    isSmallPhone,
    isTablet,
    isWideTablet,
    isLandscape,
    isPortrait,
    isFoldableOrSplit,
    fontScale: safeFontScale,
    deviceClass,
    fluidXs,
    fluidSm,
    fluidBase,
    fluidTitle,
    fluidHeader,
    fluidPad,
    fluidGap,
    touchMin,
    contentMaxWidth,
    modalMaxWidth,
    dockMaxWidth,
    gridColumns,
    biometricOvalWidth,
    biometricOvalHeight,
  };
};

export const computeTopSafePadding = (
  insetTop: number,
  statusBarHeight?: number,
  isIos = false
): number => {
  const safeInsetTop =
    Number.isFinite(insetTop) && insetTop > 0 ? insetTop : 0;
  const hasExplicitStatusBar =
    statusBarHeight !== undefined && Number.isFinite(statusBarHeight);
  const safeStatusBar =
    hasExplicitStatusBar && (statusBarHeight as number) >= 0
      ? (statusBarHeight as number)
      : 24;

  if (isIos) {
    const baseTop = safeInsetTop > 0 ? safeInsetTop : Math.max(safeStatusBar, 24);
    return Math.round(baseTop + 8);
  }

  const effectiveAndroidTop = Math.max(safeInsetTop, safeStatusBar);
  return Math.round(effectiveAndroidTop + 10);
};

export const computeBottomSafePadding = (
  insetBottom: number,
  minPad = 12
): number => {
  const safeInsetBottom =
    Number.isFinite(insetBottom) && insetBottom > 0 ? insetBottom : 0;
  const safeMin = Number.isFinite(minPad) && minPad >= 0 ? minPad : 12;
  return Math.round(Math.max(safeMin, safeInsetBottom));
};

export const resolveAndroidApiProfile = (sdkInt: number): AndroidApiProfile => {
  const safeSdk =
    Number.isFinite(sdkInt) && sdkInt > 0 ? Math.trunc(sdkInt) : 0;

  if (safeSdk === 0) {
    return {
      sdkInt: 0,
      tier: 'legacy-nougat-oreo',
      requiresNotificationRuntimePermission: false,
      requiresTwoStepBackgroundLocation: false,
      usesEdgeToEdgeByDefault: false,
      usesGranularMediaPermissions: false,
      supportsNotificationChannels: false,
    };
  }

  if (safeSdk >= 35) {
    return {
      sdkInt: safeSdk,
      tier: 'android-15-plus',
      requiresNotificationRuntimePermission: true,
      requiresTwoStepBackgroundLocation: true,
      usesEdgeToEdgeByDefault: true,
      usesGranularMediaPermissions: true,
      supportsNotificationChannels: true,
    };
  }

  if (safeSdk >= 33) {
    return {
      sdkInt: safeSdk,
      tier: 'android-13-14',
      requiresNotificationRuntimePermission: true,
      requiresTwoStepBackgroundLocation: true,
      usesEdgeToEdgeByDefault: false,
      usesGranularMediaPermissions: true,
      supportsNotificationChannels: true,
    };
  }

  if (safeSdk >= 29) {
    return {
      sdkInt: safeSdk,
      tier: 'android-10-12',
      requiresNotificationRuntimePermission: false,
      requiresTwoStepBackgroundLocation: true,
      usesEdgeToEdgeByDefault: false,
      usesGranularMediaPermissions: false,
      supportsNotificationChannels: true,
    };
  }

  if (safeSdk === 28) {
    return {
      sdkInt: safeSdk,
      tier: 'android-9-pie',
      requiresNotificationRuntimePermission: false,
      requiresTwoStepBackgroundLocation: false,
      usesEdgeToEdgeByDefault: false,
      usesGranularMediaPermissions: false,
      supportsNotificationChannels: true,
    };
  }

  return {
    sdkInt: safeSdk,
    tier: 'legacy-nougat-oreo',
    requiresNotificationRuntimePermission: false,
    requiresTwoStepBackgroundLocation: false,
    usesEdgeToEdgeByDefault: false,
    usesGranularMediaPermissions: false,
    supportsNotificationChannels: safeSdk >= 26,
  };
};

export const resolveNextCameraFacing = (
  current: 'front' | 'back'
): 'front' | 'back' => (current === 'front' ? 'back' : 'front');
