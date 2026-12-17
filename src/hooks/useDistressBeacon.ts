// [Layer: Mobile/Hooks]
// Responsibility: Hybrid foreground (60s interval) + background Foreground Service 1-BPM distress beacon hook.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { sendDistressBeacon } from '@/api/reportsApi';
import {
  getActiveBeaconReportId,
  startBackgroundDistressBeacon,
  stopBackgroundDistressBeacon,
} from '@/services/backgroundBeaconTask';
import { encodePlusCode, formatLocationPlusCode } from '@/shared-domain/plusCode';

const BEACON_INTERVAL_MS = 60_000;

export interface UseDistressBeaconOptions {
  activeIncidentId: string | null;
  enabled: boolean;
}

export interface UseDistressBeaconResult {
  isActive: boolean;
  beaconCount: number;
  lastBeaconAt: string | null;
  startBeacon: (reportIdOverride?: string) => Promise<void>;
  stopBeacon: () => Promise<void>;
  pingNow: (reportIdOverride?: string) => Promise<boolean>;
}

const buildLocationLabel = (latitude: number, longitude: number): string => {
  const shortCode = formatLocationPlusCode(latitude, longitude, true);
  const plusCode = shortCode || encodePlusCode(latitude, longitude, 11);
  return plusCode
    ? `${plusCode} (1-BPM Live Beacon)`
    : `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
};

const acquireFreshGpsFix = async (): Promise<Location.LocationObject | null> => {
  const permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted) {
    return null;
  }

  try {
    return await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Highest,
    });
  } catch {
    return Location.getLastKnownPositionAsync({
      maxAge: 30_000,
    }).catch(() => null);
  }
};

export const useDistressBeacon = (
  opts: UseDistressBeaconOptions
): UseDistressBeaconResult => {
  const [isActive, setIsActive] = useState<boolean>(false);
  const [beaconCount, setBeaconCount] = useState<number>(0);
  const [lastBeaconAt, setLastBeaconAt] = useState<string | null>(null);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inFlightPingRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const activeReportIdRef = useRef<string | null>(opts.activeIncidentId);

  useEffect(() => {
    activeReportIdRef.current = opts.activeIncidentId;
  }, [opts.activeIncidentId]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, []);

  const clearForegroundInterval = useCallback((): void => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const pingNow = useCallback(async (reportIdOverride?: string): Promise<boolean> => {
    if (inFlightPingRef.current) {
      return false;
    }

    const targetId =
      reportIdOverride?.trim() ||
      activeReportIdRef.current?.trim() ||
      (await getActiveBeaconReportId());

    if (!targetId) {
      return false;
    }

    inFlightPingRef.current = true;
    try {
      const fix = await acquireFreshGpsFix();
      if (!fix) {
        return false;
      }

      const { latitude, longitude, accuracy } = fix.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return false;
      }

      const timestamp = Math.round(fix.timestamp || Date.now());
      const locationLabel = buildLocationLabel(latitude, longitude);

      await sendDistressBeacon(targetId, {
        latitude,
        longitude,
        gpsAccuracyMeters:
          typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : undefined,
        timestamp,
        locationLabel,
      });

      if (isMountedRef.current) {
        setBeaconCount((prev) => prev + 1);
        setLastBeaconAt(new Date(timestamp).toISOString());
      }
      return true;
    } catch {
      return false;
    } finally {
      inFlightPingRef.current = false;
    }
  }, []);

  const startBeacon = useCallback(
    async (reportIdOverride?: string): Promise<void> => {
      const targetId = reportIdOverride?.trim() || activeReportIdRef.current?.trim();
      if (!targetId) {
        return;
      }

      activeReportIdRef.current = targetId;

      try {
        await startBackgroundDistressBeacon(targetId);
      } catch {
        // Continue with foreground 60s interval when background permission or service registration is restricted.
      }

      if (isMountedRef.current) {
        setIsActive(true);
      }

      clearForegroundInterval();
      intervalRef.current = setInterval(() => {
        void pingNow(targetId);
      }, BEACON_INTERVAL_MS);

      void pingNow(targetId);
    },
    [clearForegroundInterval, pingNow]
  );

  const stopBeacon = useCallback(async (): Promise<void> => {
    clearForegroundInterval();
    if (isMountedRef.current) {
      setIsActive(false);
    }
    await stopBackgroundDistressBeacon();
  }, [clearForegroundInterval]);

  useEffect(() => {
    if (opts.enabled && opts.activeIncidentId) {
      void startBeacon(opts.activeIncidentId);
      return () => {
        clearForegroundInterval();
      };
    }

    clearForegroundInterval();
    if (isMountedRef.current) {
      setIsActive(false);
    }
    void stopBackgroundDistressBeacon();
    return undefined;
  }, [opts.enabled, opts.activeIncidentId, startBeacon, clearForegroundInterval]);

  return {
    isActive,
    beaconCount,
    lastBeaconAt,
    startBeacon,
    stopBeacon,
    pingNow,
  };
};
