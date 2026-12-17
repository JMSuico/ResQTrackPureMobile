// [Layer: Mobile/Hooks]
// Responsibility: High-accuracy expo-location GPS hook with Katipunan fallback, Plus Code encoding, and signal quality classification.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Location from 'expo-location';
import {
  resolveStreetAddressAsync,
  resolveStreetAddressSync,
} from '@/shared-domain/addressResolver';
import {
  isValidGeoCoords,
  isWithinKatipunanBounds,
  KATIPUNAN_BASE_COORDS
} from '@/shared-domain/mapAccuracy';
import { formatLocationPlusCode } from '@/shared-domain/plusCode';

export type GpsSignalQuality = 'searching' | 'excellent' | 'good' | 'fair' | 'poor';

export interface GpsCoordsState {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
}

export interface UseGpsLocationResult {
  coords: GpsCoordsState;
  isHardwareLocked: boolean;
  locationLabel: string;
  streetAddress: string;
  plusCode: string;
  signalQuality: GpsSignalQuality;
  refreshLocation: () => Promise<void>;
}

const FALLBACK_COORDS: GpsCoordsState = {
  latitude: KATIPUNAN_BASE_COORDS.latitude,
  longitude: KATIPUNAN_BASE_COORDS.longitude,
  accuracy: null,
  heading: null,
  speed: null
};

const classifySignalQuality = (
  isLocked: boolean,
  accuracy: number | null
): GpsSignalQuality => {
  if (!isLocked) return 'searching';
  if (accuracy === null || !Number.isFinite(accuracy)) return 'good';
  if (accuracy <= 10) return 'excellent';
  if (accuracy <= 25) return 'good';
  if (accuracy <= 65) return 'fair';
  return 'poor';
};

export const useGpsLocation = (autoStart = true): UseGpsLocationResult => {
  const [coords, setCoords] = useState<GpsCoordsState>(FALLBACK_COORDS);
  const [isHardwareLocked, setIsHardwareLocked] = useState<boolean>(false);
  const [resolvedAddressState, setResolvedAddressState] = useState<{
    key: string;
    address: string;
  } | null>(null);
  const subscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const mountedRef = useRef<boolean>(true);

  const applyLocationObject = useCallback((loc: Location.LocationObject) => {
    if (!mountedRef.current) return;
    const { latitude, longitude, accuracy, heading, speed } = loc.coords;
    if (!isValidGeoCoords(latitude, longitude)) return;

    setCoords({
      latitude,
      longitude,
      accuracy: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
      heading: typeof heading === 'number' && Number.isFinite(heading) && heading >= 0 ? heading : null,
      speed: typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? speed : null
    });
    setIsHardwareLocked(true);
  }, []);

  const refreshLocation = useCallback(async () => {
    try {
      const existingPerm = await Location.getForegroundPermissionsAsync();
      let granted = existingPerm.status === Location.PermissionStatus.GRANTED;
      if (!granted) {
        const requested = await Location.requestForegroundPermissionsAsync();
        granted = requested.status === Location.PermissionStatus.GRANTED;
      }
      if (!granted) return;

      try {
        const current = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation
        });
        applyLocationObject(current);
        return;
      } catch {
        const highAccuracy = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High
        });
        applyLocationObject(highAccuracy);
      }
    } catch {
      const lastKnown = await Location.getLastKnownPositionAsync().catch(() => null);
      if (lastKnown) {
        applyLocationObject(lastKnown);
      }
    }
  }, [applyLocationObject]);

  useEffect(() => {
    mountedRef.current = true;
    if (!autoStart) {
      return () => {
        mountedRef.current = false;
      };
    }

    let cancelled = false;

    const startTracking = async (): Promise<void> => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== Location.PermissionStatus.GRANTED || cancelled) {
          return;
        }

        await refreshLocation();
        if (cancelled) return;

        subscriptionRef.current = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 5000,
            distanceInterval: 5
          },
          (loc) => {
            applyLocationObject(loc);
          }
        );
      } catch {
        // Retain fallback coordinates if location services are disabled
      }
    };

    void startTracking();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (subscriptionRef.current) {
        subscriptionRef.current.remove();
        subscriptionRef.current = null;
      }
    };
  }, [applyLocationObject, autoStart, refreshLocation]);

  const plusCode = useMemo(() => {
    const isLocal = isWithinKatipunanBounds(coords.latitude, coords.longitude);
    return formatLocationPlusCode(coords.latitude, coords.longitude, isLocal);
  }, [coords.latitude, coords.longitude]);

  const coordResolutionKey = useMemo(
    () => `${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`,
    [coords.latitude, coords.longitude]
  );

  const syncStreetAddress = useMemo(
    () => resolveStreetAddressSync(coords.latitude, coords.longitude),
    [coords.latitude, coords.longitude]
  );

  useEffect(() => {
    let cancelled = false;
    if (!isValidGeoCoords(coords.latitude, coords.longitude)) {
      return () => {
        cancelled = true;
      };
    }

    void resolveStreetAddressAsync(coords.latitude, coords.longitude)
      .then((address) => {
        if (!cancelled && mountedRef.current && address) {
          setResolvedAddressState({ key: coordResolutionKey, address });
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [coordResolutionKey, coords.latitude, coords.longitude]);

  const streetAddress = useMemo(() => {
    if (resolvedAddressState && resolvedAddressState.key === coordResolutionKey) {
      return resolvedAddressState.address;
    }
    return syncStreetAddress;
  }, [coordResolutionKey, resolvedAddressState, syncStreetAddress]);

  const locationLabel = useMemo(
    () => (isHardwareLocked ? streetAddress : `${streetAddress} (Fallback GPS)`),
    [isHardwareLocked, streetAddress]
  );

  const signalQuality = useMemo(
    () => classifySignalQuality(isHardwareLocked, coords.accuracy),
    [coords.accuracy, isHardwareLocked]
  );

  return {
    coords,
    isHardwareLocked,
    locationLabel,
    streetAddress,
    plusCode,
    signalQuality,
    refreshLocation
  };
};
