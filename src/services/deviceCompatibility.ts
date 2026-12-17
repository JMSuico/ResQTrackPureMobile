// [Layer: Mobile/Services]
// Responsibility: Runtime Android API compatibility helpers, two-step location permission flow, and safe-area helpers.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis.

import { Platform } from 'react-native';
import * as Location from 'expo-location';
import {
  CAMERA_READY_TIMEOUT_MS,
  computeBottomSafePadding,
  computeTopSafePadding,
  resolveAndroidApiProfile,
  type AndroidApiProfile,
} from '@/shared-domain/deviceCapabilities';

export interface RuntimeLocationPermissionResult {
  foregroundGranted: boolean;
  backgroundGranted: boolean;
}

export const getRuntimeAndroidSdk = (): number => {
  if (Platform.OS !== 'android') {
    return 0;
  }
  const rawVersion: string | number = Platform.Version;
  if (typeof rawVersion === 'number') {
    return Number.isFinite(rawVersion) && rawVersion > 0
      ? Math.trunc(rawVersion)
      : 0;
  }
  const parsed = Number.parseInt(rawVersion, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

export const getRuntimeAndroidProfile = (): AndroidApiProfile =>
  resolveAndroidApiProfile(getRuntimeAndroidSdk());

export const requestRuntimeLocationPermissions =
  async (): Promise<RuntimeLocationPermissionResult> => {
    let foregroundGranted = false;
    try {
      const existingFg = await Location.getForegroundPermissionsAsync();
      const fgResult = existingFg.granted
        ? existingFg
        : await Location.requestForegroundPermissionsAsync();
      foregroundGranted = fgResult.granted;
    } catch {
      return { foregroundGranted: false, backgroundGranted: false };
    }

    if (!foregroundGranted) {
      return { foregroundGranted: false, backgroundGranted: false };
    }

    try {
      const existingBg = await Location.getBackgroundPermissionsAsync();
      if (existingBg.granted) {
        return { foregroundGranted: true, backgroundGranted: true };
      }

      // Background location is requested strictly after foreground confirmation (required on API 29+).
      const bgResult = await Location.requestBackgroundPermissionsAsync();
      return {
        foregroundGranted: true,
        backgroundGranted: bgResult.granted,
      };
    } catch {
      return { foregroundGranted: true, backgroundGranted: false };
    }
  };

export {
  CAMERA_READY_TIMEOUT_MS,
  computeTopSafePadding,
  computeBottomSafePadding,
};
