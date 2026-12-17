// [Layer: Mobile/Services]
// Responsibility: Top-level expo-task-manager 1-BPM background distress beacon task & Foreground Service lifecycle.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import { ApiError, getServerUrl } from '@/api/apiClient';
import { sendReportBeaconPing } from '@/api/reportsApi';
import { SECURE_KEYS, clearSession, getStoredToken } from '@/services/secureSession';
import { encodePlusCode, formatLocationPlusCode } from '@/shared-domain/plusCode';
import { COLORS } from '@/theme/tokens';

export const DISTRESS_BEACON_TASK = 'RESQTRACK_DISTRESS_BEACON_TASK';

const ACTIVE_BEACON_REPORT_KEY = SECURE_KEYS.activeBeaconReportId;
const SECURE_TOKEN_KEY = SECURE_KEYS.token;
const SECURE_SERVER_URL_KEY = SECURE_KEYS.serverUrl;
const BEACON_INTERVAL_MS = 60_000;
const BEACON_FETCH_TIMEOUT_MS = 12_000;

interface LocationTaskPayload {
  locations?: Location.LocationObject[];
}

const normalizeBaseUrl = (rawUrl: string): string => rawUrl.trim().replace(/\/+$/, '');

const buildBeaconLocationLabel = (latitude: number, longitude: number): string => {
  const shortPlusCode = formatLocationPlusCode(latitude, longitude, true);
  const fullPlusCode = shortPlusCode || encodePlusCode(latitude, longitude, 11);
  if (fullPlusCode) {
    return `${fullPlusCode} (1-BPM Live Beacon)`;
  }
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
};

const readSecureValueWithFallback = async (
  secureKey: string,
  fallbackReader?: () => string | null | Promise<string | null>
): Promise<string | null> => {
  try {
    const stored = await SecureStore.getItemAsync(secureKey);
    if (stored && stored.trim().length > 0) {
      return stored.trim();
    }
  } catch {
    // Continue to fallback reader when SecureStore read fails in background edge cases.
  }

  if (!fallbackReader) {
    return null;
  }

  try {
    const fallbackValue = await Promise.resolve(fallbackReader());
    return fallbackValue && fallbackValue.trim().length > 0 ? fallbackValue.trim() : null;
  } catch {
    return null;
  }
};

const postBackgroundBeacon = async (
  reportId: string,
  latestLocation: Location.LocationObject
): Promise<void> => {
  const { latitude, longitude, accuracy } = latestLocation.coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return;
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, BEACON_FETCH_TIMEOUT_MS);

  try {
    const locationLabel = buildBeaconLocationLabel(latitude, longitude);
    await sendReportBeaconPing(
      reportId,
      {
        latitude,
        longitude,
        gpsAccuracyMeters: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
        timestamp: Math.round(latestLocation.timestamp || Date.now()),
        locationLabel,
      },
      { signal: controller.signal }
    );
  } catch (err: unknown) {
    if (err instanceof ApiError && err.status === 401) {
      await clearSession();
      await stopBackgroundDistressBeacon();
    }
    // Background task wakes must otherwise fail silently and retry on the next 60s location beat.
  } finally {
    clearTimeout(timeoutHandle);
  }
};

TaskManager.defineTask<LocationTaskPayload>(
  DISTRESS_BEACON_TASK,
  async ({ data, error }): Promise<void> => {
    if (error || !data?.locations || data.locations.length === 0) {
      return;
    }

    const latestLocation = data.locations[data.locations.length - 1];
    if (!latestLocation) {
      return;
    }

    const [reportId, token, serverUrl] = await Promise.all([
      readSecureValueWithFallback(ACTIVE_BEACON_REPORT_KEY),
      readSecureValueWithFallback(SECURE_TOKEN_KEY, getStoredToken),
      readSecureValueWithFallback(SECURE_SERVER_URL_KEY, getServerUrl),
    ]);

    if (!reportId || !token || !serverUrl) {
      return;
    }

    await postBackgroundBeacon(reportId, latestLocation);
  }
);

export const getActiveBeaconReportId = async (): Promise<string | null> => {
  try {
    const storedId = await SecureStore.getItemAsync(ACTIVE_BEACON_REPORT_KEY);
    return storedId && storedId.trim().length > 0 ? storedId.trim() : null;
  } catch {
    return null;
  }
};

const ensureBackgroundCredentialsMirrored = async (): Promise<void> => {
  const [existingToken, existingUrl] = await Promise.all([
    SecureStore.getItemAsync(SECURE_TOKEN_KEY).catch(() => null),
    SecureStore.getItemAsync(SECURE_SERVER_URL_KEY).catch(() => null),
  ]);

  if (!existingToken) {
    const token = await Promise.resolve(getStoredToken()).catch(() => null);
    if (token && token.trim().length > 0) {
      await SecureStore.setItemAsync(SECURE_TOKEN_KEY, token.trim()).catch(() => undefined);
    }
  }

  if (!existingUrl) {
    const serverUrl = await Promise.resolve(getServerUrl()).catch(() => null);
    if (serverUrl && serverUrl.trim().length > 0) {
      await SecureStore.setItemAsync(SECURE_SERVER_URL_KEY, normalizeBaseUrl(serverUrl)).catch(
        () => undefined
      );
    }
  }
};

export const startBackgroundDistressBeacon = async (reportId: string): Promise<void> => {
  const trimmedReportId = reportId.trim();
  if (!trimmedReportId) {
    throw new Error('Cannot start distress beacon without a valid report ID.');
  }

  const fgPermission = await Location.getForegroundPermissionsAsync();
  const resolvedFg = fgPermission.granted
    ? fgPermission
    : await Location.requestForegroundPermissionsAsync();

  if (!resolvedFg.granted) {
    throw new Error('Foreground location permission is required to start the 1-BPM distress beacon.');
  }

  const bgPermission = await Location.getBackgroundPermissionsAsync();
  if (!bgPermission.granted) {
    await Location.requestBackgroundPermissionsAsync().catch(() => undefined);
  }

  await SecureStore.setItemAsync(ACTIVE_BEACON_REPORT_KEY, trimmedReportId);
  await ensureBackgroundCredentialsMirrored();

  const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(DISTRESS_BEACON_TASK);
  if (alreadyRunning) {
    await Location.stopLocationUpdatesAsync(DISTRESS_BEACON_TASK);
  }

  await Location.startLocationUpdatesAsync(DISTRESS_BEACON_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: BEACON_INTERVAL_MS,
    distanceInterval: 0,
    deferredUpdatesInterval: BEACON_INTERVAL_MS,
    deferredUpdatesDistance: 0,
    showsBackgroundLocationIndicator: true,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.Other,
    foregroundService: {
      notificationTitle: 'ResQTrack 1-BPM Distress Beacon Active',
      notificationBody: 'Transmitting live GPS telemetry every 60 seconds to emergency dispatch.',
      notificationColor: COLORS.primaryContainer,
      killServiceOnDestroy: false,
    },
  });
};

export const stopBackgroundDistressBeacon = async (): Promise<void> => {
  await SecureStore.deleteItemAsync(ACTIVE_BEACON_REPORT_KEY).catch(() => undefined);

  try {
    const running = await Location.hasStartedLocationUpdatesAsync(DISTRESS_BEACON_TASK);
    if (running) {
      await Location.stopLocationUpdatesAsync(DISTRESS_BEACON_TASK);
    }
  } catch {
    // Ignore stop errors if the OS already reclaimed the task.
  }
};
