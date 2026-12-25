// [Layer: Mobile/SharedDomain]
// Responsibility: Pure React Native Google Open Location Code (Plus Code) + administrative hierarchy
// address resolution with in-memory cache, Nominatim reverse-geocode fallback, and bidirectional
// Plus Code <-> Katipunan Landmark / Purok exchange utilities.
// Universal arrow lambdas (=>). Strict TypeScript (ZERO any, ZERO localStorage, ZERO DOM, ZERO emojis).

import {
  type BarangayReference,
  type GeoCoordinate,
  KATIPUNAN_BARANGAYS,
  KATIPUNAN_BARANGAY_ZONES,
  KATIPUNAN_BASE_COORDS,
  KATIPUNAN_LANDMARKS,
  type KatipunanBarangayZone,
  type LandmarkReference,
  calculateExactHaversineDistanceKm,
  findBestKatipunanBarangayZone,
  findMatchingKatipunanBarangayZones,
  findNearestKatipunanBarangay,
  getKatipunanBarangay,
  isValidGeoCoords,
  isWithinKatipunanBounds
} from './mapAccuracy';
import {
  decodePlusCode,
  encodePlusCode,
  extractLeadingPlusCode,
  formatLocationPlusCode,
  isPlusCodeMatchingCoords,
  recoverNearestPlusCode
} from './plusCode';

export type { KatipunanBarangayZone };
export { KATIPUNAN_BARANGAY_ZONES };

interface CachedAddressEntry {
  address: string;
  timestamp: number;
}

export interface NominatimAddress {
  road?: string;
  neighbourhood?: string;
  amenity?: string;
  building?: string;
  landmark?: string;
  quarter?: string;
  suburb?: string;
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  state?: string;
  province?: string;
}

export interface NominatimResponse {
  address?: NominatimAddress;
}

export type KatipunanPurokZoneType =
  | 'poblacion'
  | 'coastal'
  | 'central'
  | 'highway'
  | 'landmark'
  | 'barangay-hall';

export interface KatipunanPurokEntry {
  id: string;
  name: string;
  purokNumber?: number;
  zone: KatipunanPurokZoneType;
  barangay: string;
  latitude: number;
  longitude: number;
  latOffset: number;
  lngOffset: number;
  aliases: readonly string[];
  description: string;
}

export interface PlusCodeLandmarkExchangeResult {
  valid: boolean;
  latitude: number;
  longitude: number;
  fullPlusCode: string;
  shortPlusCode: string;
  barangay: string;
  landmarkOrPurok: string;
  formattedAddress: string;
}

const MUNICIPAL_SUFFIX = 'Katipunan, Zamboanga del Norte';
const GEOCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_IN_MEMORY_CACHE_ENTRIES = 200;
const NOMINATIM_TIMEOUT_MS = 4500;
const NOMINATIM_MIN_INTERVAL_MS = 1100;
const NEW_TAMBO_MAX_MISMATCH_KM = 0.75;
const KATIPUNAN_NEAREST_FALLBACK_KM = 4.5;
const LANDMARK_DIRECT_MATCH_KM = 0.06;
const LANDMARK_NEARBY_HINT_KM = 2.5;
const PUROK_NEARBY_HINT_KM = 2.0;

const inMemoryAddressCache = new Map<string, CachedAddressEntry>();
const inFlightRequests = new Map<string, Promise<string>>();
const negativeCacheTimestamps = new Map<string, number>();
let nominatimQueueTail: Promise<void> = Promise.resolve();
let lastNominatimRequestAt = 0;

const RAW_COORDINATE_PATTERN =
  /^-?\d{1,3}(?:\.\d+)?(?:\s*°\s*[NS])?\s*,\s*-?\d{1,3}(?:\.\d+)?(?:\s*°\s*[EW])?(?:\s*\([^)]*\))?$/i;

const roundCoord = (value: number): number => Number(value.toFixed(6));

const BARANGAY_HALL_PUROK_ENTRIES: readonly KatipunanPurokEntry[] = KATIPUNAN_BARANGAYS.map((brgy) => ({
  id: `hall-${brgy.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  name: `${brgy.displayName} Hall`,
  zone: 'barangay-hall',
  barangay: brgy.name,
  latitude: brgy.latitude,
  longitude: brgy.longitude,
  latOffset: 0,
  lngOffset: 0,
  aliases: [
    `${brgy.name.toLowerCase()} hall`,
    `${brgy.displayName.toLowerCase()} hall`,
    ...brgy.aliases.map((alias) => `${alias} hall`),
    ...brgy.aliases.map((alias) => `${alias} barangay hall`)
  ],
  description: `Barangay Hall anchor for ${brgy.name}`
}));

export const KATIPUNAN_PUROK_CATALOG: readonly KatipunanPurokEntry[] = [
  {
    id: 'purok-1',
    name: 'Purok 1',
    purokNumber: 1,
    zone: 'coastal',
    barangay: 'Barangay Uno (Poblacion)',
    latitude: roundCoord(8.5142 + 0.0008),
    longitude: roundCoord(123.2815 - 0.0012),
    latOffset: 0.0008,
    lngOffset: -0.0012,
    aliases: ['purok 1', 'purok one', 'purok i', 'p1', 'poblacion coastal north'],
    description: 'Poblacion Coastal North / Shoreline Residential Zone'
  },
  {
    id: 'purok-2',
    name: 'Purok 2',
    purokNumber: 2,
    zone: 'coastal',
    barangay: 'Barangay Uno (Poblacion)',
    latitude: roundCoord(8.5142 + 0.0002),
    longitude: roundCoord(123.2815 - 0.0006),
    latOffset: 0.0002,
    lngOffset: -0.0006,
    aliases: ['purok 2', 'purok two', 'purok ii', 'p2', 'poblacion coastal market'],
    description: 'Poblacion Coastal Public Market & Pier Approach'
  },
  {
    id: 'purok-3',
    name: 'Purok 3',
    purokNumber: 3,
    zone: 'poblacion',
    barangay: 'Barangay Uno (Poblacion)',
    latitude: roundCoord(8.5142 - 0.0005),
    longitude: roundCoord(123.2815 + 0.0005),
    latOffset: -0.0005,
    lngOffset: 0.0005,
    aliases: ['purok 3', 'purok three', 'purok iii', 'p3', 'poblacion uno core'],
    description: 'Poblacion Uno Inner Residential Core'
  },
  {
    id: 'purok-4',
    name: 'Purok 4',
    purokNumber: 4,
    zone: 'central',
    barangay: 'Barangay Dos (Poblacion)',
    latitude: roundCoord(8.5132 + 0.0009),
    longitude: roundCoord(123.2855 - 0.0005),
    latOffset: 0.0009,
    lngOffset: -0.0005,
    aliases: ['purok 4', 'purok four', 'purok iv', 'p4', 'poblacion central plaza'],
    description: 'Poblacion Central Municipal Plaza & Civic Block'
  },
  {
    id: 'purok-5',
    name: 'Purok 5',
    purokNumber: 5,
    zone: 'central',
    barangay: 'Barangay Dos (Poblacion)',
    latitude: roundCoord(8.5132 - 0.0004),
    longitude: roundCoord(123.2855 + 0.0007),
    latOffset: -0.0004,
    lngOffset: 0.0007,
    aliases: ['purok 5', 'purok five', 'purok v', 'p5', 'poblacion central commercial'],
    description: 'Poblacion Dos Commercial & School Corridor'
  },
  {
    id: 'purok-6',
    name: 'Purok 6',
    purokNumber: 6,
    zone: 'highway',
    barangay: 'Barangay San Antonio',
    latitude: roundCoord(8.5208 - 0.0012),
    longitude: roundCoord(123.3018 - 0.0024),
    latOffset: -0.0012,
    lngOffset: -0.0024,
    aliases: ['purok 6', 'purok six', 'purok vi', 'p6', 'national highway east'],
    description: 'National Highway Eastbound & Bridge Approach Zone'
  },
  {
    id: 'purok-7',
    name: 'Purok 7',
    purokNumber: 7,
    zone: 'highway',
    barangay: 'Barangay Daanglungsod',
    latitude: roundCoord(8.5092 + 0.0006),
    longitude: roundCoord(123.3065 - 0.0015),
    latOffset: 0.0006,
    lngOffset: -0.0015,
    aliases: ['purok 7', 'purok seven', 'purok vii', 'p7', 'highway riverside'],
    description: 'Highway Crossing & Eastern Riverside Zone'
  },
  {
    id: 'katipunan-municipal-hall',
    name: 'Katipunan Municipal Hall',
    zone: 'landmark',
    barangay: 'Barangay Dos (Poblacion)',
    latitude: KATIPUNAN_BASE_COORDS.latitude,
    longitude: KATIPUNAN_BASE_COORDS.longitude,
    latOffset: 0,
    lngOffset: 0,
    aliases: ['municipal hall', 'katipunan municipal hall', 'ldrrmo', 'command center', 'town hall'],
    description: 'Municipal Hall Ground Zero / LDRRMO Command Base'
  },
  {
    id: 'katipunan-rhu-clinic',
    name: 'Katipunan Rural Health Unit (RHU Clinic)',
    zone: 'landmark',
    barangay: 'Barangay Uno (Poblacion)',
    latitude: 8.5152,
    longitude: 123.2835,
    latOffset: 0,
    lngOffset: 0,
    aliases: ['rhu', 'rhu clinic', 'rural health unit', 'katipunan rhu', 'health center', 'clinic'],
    description: 'Primary Municipal Health Center & Triage Facility'
  },
  {
    id: 'bfp-katipunan-station',
    name: 'BFP Katipunan Fire Station',
    zone: 'landmark',
    barangay: 'Barangay Dos (Poblacion)',
    latitude: 8.5135,
    longitude: 123.2855,
    latOffset: 0,
    lngOffset: 0,
    aliases: ['bfp', 'fire station', 'bfp katipunan', 'katipunan fire station', 'bureau of fire protection'],
    description: 'Bureau of Fire Protection Katipunan Station'
  },
  {
    id: 'pnp-katipunan-station',
    name: 'PNP Municipal Police Station',
    zone: 'landmark',
    barangay: 'Barangay Dos (Poblacion)',
    latitude: 8.5139,
    longitude: 123.2848,
    latOffset: 0,
    lngOffset: 0,
    aliases: ['pnp', 'police station', 'pnp station', 'municipal police station', 'katipunan police'],
    description: 'Philippine National Police Municipal Precinct'
  },
  ...BARANGAY_HALL_PUROK_ENTRIES
];

export const isRawCoordinateLabel = (label?: string | null): boolean => {
  if (!label) return true;
  const trimmed = label.trim();
  if (!trimmed) return true;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('gps:') ||
    lower === 'katipunan tactical sector' ||
    lower === 'katipunan municipal sector' ||
    lower === 'katipunan c2 area' ||
    lower === 'pending / direct gps'
  ) {
    return true;
  }

  return RAW_COORDINATE_PATTERN.test(trimmed);
};

export const normalizeQuarterLabel = (quarter?: string | null): string | null => {
  if (!quarter) return null;
  const cleaned = quarter
    .trim()
    .toLowerCase()
    .replace(/^(?:brgy\.?|barangay)\s+/i, '')
    .trim();

  if (
    cleaned === 'uno' ||
    cleaned === 'poblacion uno' ||
    cleaned === 'uno (poblacion)' ||
    cleaned === 'uno (poblacion coastal)' ||
    cleaned === 'poblacion i'
  ) {
    return 'Barangay Uno (Poblacion)';
  }

  if (
    cleaned === 'dos' ||
    cleaned === 'poblacion dos' ||
    cleaned === 'dos (poblacion)' ||
    cleaned === 'dos (poblacion central)' ||
    cleaned === 'poblacion ii'
  ) {
    return 'Barangay Dos (Poblacion)';
  }

  if (cleaned === 'poblacion') {
    return 'Poblacion';
  }

  return null;
};

export const isMismatchedKatipunanAreaForCoords = (
  text: string,
  lat: number,
  lng: number
): boolean => {
  const lower = text.trim().toLowerCase();
  if (!lower.includes('new tambo')) {
    return false;
  }

  const matchingZones = findMatchingKatipunanBarangayZones(lat, lng);
  const isInsidePoblacionZone = matchingZones.some(
    (entry) =>
      entry.zone.barangay === 'Barangay Uno (Poblacion)' ||
      entry.zone.barangay === 'Barangay Dos (Poblacion)'
  );
  if (isInsidePoblacionZone) {
    return true;
  }

  const newTambo = KATIPUNAN_BARANGAYS.find((b) => b.name === 'Barangay New Tambo');
  if (newTambo) {
    const distToNewTambo = calculateExactHaversineDistanceKm(
      lat,
      lng,
      newTambo.latitude,
      newTambo.longitude
    );
    if (distToNewTambo > NEW_TAMBO_MAX_MISMATCH_KM) {
      return true;
    }
  }

  return false;
};

export const isStaleOrGenericAddressForCoords = (
  label: string | null | undefined,
  lat: number,
  lng: number
): boolean => {
  if (isRawCoordinateLabel(label)) return true;
  if (!isValidGeoCoords(lat, lng)) return false;

  const trimmed = (label ?? '').trim();
  if (!isPlusCodeMatchingCoords(trimmed, lat, lng)) {
    return true;
  }

  return isMismatchedKatipunanAreaForCoords(trimmed, lat, lng);
};

const buildCoordCacheKey = (lat: number, lng: number): string =>
  encodePlusCode(lat, lng, 11) || `${lat.toFixed(5)},${lng.toFixed(5)}`;

const readFromMemoryCache = (key: string, lat: number, lng: number): string | null => {
  const now = Date.now();
  const mem = inMemoryAddressCache.get(key);
  if (!mem) return null;

  if (
    now - mem.timestamp < GEOCODE_CACHE_TTL_MS &&
    !isStaleOrGenericAddressForCoords(mem.address, lat, lng)
  ) {
    return mem.address;
  }

  inMemoryAddressCache.delete(key);
  return null;
};

const writeToMemoryCache = (key: string, address: string): void => {
  inMemoryAddressCache.set(key, { address, timestamp: Date.now() });
  if (inMemoryAddressCache.size <= MAX_IN_MEMORY_CACHE_ENTRIES) {
    return;
  }

  let oldestKey: string | null = null;
  let oldestTimestamp = Infinity;
  for (const [entryKey, entryValue] of inMemoryAddressCache.entries()) {
    if (entryValue.timestamp < oldestTimestamp) {
      oldestTimestamp = entryValue.timestamp;
      oldestKey = entryKey;
    }
  }
  if (oldestKey) {
    inMemoryAddressCache.delete(oldestKey);
  }
};

const pushUniquePart = (parts: string[], candidate?: string | null): void => {
  if (!candidate) return;
  const trimmed = candidate.trim();
  if (!trimmed) return;
  const lower = trimmed.toLowerCase();
  if (!parts.some((existing) => existing.toLowerCase() === lower)) {
    parts.push(trimmed);
  }
};

export const resolveStreetAddressSync = (lat: number, lng: number): string => {
  if (!isValidGeoCoords(lat, lng)) {
    return MUNICIPAL_SUFFIX;
  }

  const key = buildCoordCacheKey(lat, lng);
  const cached = readFromMemoryCache(key, lat, lng);
  if (cached) return cached;

  if (isWithinKatipunanBounds(lat, lng)) {
    const bestZone = findBestKatipunanBarangayZone(lat, lng);
    if (bestZone) {
      const plusCode = formatLocationPlusCode(lat, lng, true);
      return `${plusCode}, ${bestZone.barangay}, ${MUNICIPAL_SUFFIX}`;
    }

    const nearest = findNearestKatipunanBarangay(lat, lng, KATIPUNAN_NEAREST_FALLBACK_KM);
    if (nearest) {
      const plusCode = formatLocationPlusCode(lat, lng, true);
      return `${plusCode}, ${nearest.barangay.name}, ${MUNICIPAL_SUFFIX}`;
    }
  }

  return formatLocationPlusCode(lat, lng, false);
};

export const resolvePlusCodeAddressSync = resolveStreetAddressSync;

export const resolveDisplayLocationLabel = (
  storedLabel: string | null | undefined,
  lat: number,
  lng: number
): string => {
  if (storedLabel) {
    const trimmed = storedLabel.trim();
    if (
      trimmed &&
      !isRawCoordinateLabel(trimmed) &&
      (!isValidGeoCoords(lat, lng) ||
        (isPlusCodeMatchingCoords(trimmed, lat, lng) &&
          !isMismatchedKatipunanAreaForCoords(trimmed, lat, lng)))
    ) {
      return trimmed;
    }
  }
  return resolveStreetAddressSync(lat, lng);
};

export const ensurePlusCodePrefix = (
  label: string | null | undefined,
  lat: number,
  lng: number
): string => {
  const trimmed = (label ?? '').trim();
  if (!isValidGeoCoords(lat, lng)) {
    return trimmed || MUNICIPAL_SUFFIX;
  }

  if (!trimmed || isRawCoordinateLabel(trimmed)) {
    return resolveStreetAddressSync(lat, lng);
  }

  if (isPlusCodeMatchingCoords(trimmed, lat, lng)) {
    return trimmed;
  }

  const leadingCode = extractLeadingPlusCode(trimmed);
  const remainder = leadingCode
    ? trimmed.slice(leadingCode.length).replace(/^[\s,]+/, '').trim()
    : trimmed;

  const isLocalTown = isWithinKatipunanBounds(lat, lng);
  const plusCode = formatLocationPlusCode(lat, lng, isLocalTown);
  if (!plusCode) {
    return remainder || resolveStreetAddressSync(lat, lng);
  }
  if (!remainder) {
    return resolveStreetAddressSync(lat, lng);
  }

  return `${plusCode}, ${remainder}`;
};

export const formatNominatimAddress = (
  payload: NominatimResponse,
  fallbackLat: number,
  fallbackLng: number
): string => {
  const addr = payload.address;
  if (!addr) {
    return resolveStreetAddressSync(fallbackLat, fallbackLng);
  }

  const withinKatipunan = isWithinKatipunanBounds(fallbackLat, fallbackLng);
  const bestZone = withinKatipunan
    ? findBestKatipunanBarangayZone(fallbackLat, fallbackLng)
    : null;
  const nearestBarangay = withinKatipunan
    ? findNearestKatipunanBarangay(fallbackLat, fallbackLng, KATIPUNAN_NEAREST_FALLBACK_KM)
    : null;
  const town = addr.town || addr.municipality || addr.city;
  const isKatipunanTown = Boolean(town && town.toLowerCase().includes('katipunan'));
  const isKatipunanSector =
    isKatipunanTown || (!town && withinKatipunan && Boolean(bestZone || nearestBarangay));
  const province = addr.province || addr.state;

  const normalizedQuarter =
    normalizeQuarterLabel(addr.quarter) ??
    normalizeQuarterLabel(addr.suburb) ??
    normalizeQuarterLabel(addr.neighbourhood);
  let barangayOrArea: string | undefined;

  if (normalizedQuarter) {
    if (normalizedQuarter === 'Poblacion' && bestZone) {
      barangayOrArea = bestZone.barangay;
    } else {
      barangayOrArea = normalizedQuarter;
    }
  } else {
    const candidateArea = (
      addr.suburb ||
      addr.village ||
      addr.quarter ||
      addr.neighbourhood ||
      ''
    ).trim();
    if (
      candidateArea &&
      !isRawCoordinateLabel(candidateArea) &&
      !isMismatchedKatipunanAreaForCoords(candidateArea, fallbackLat, fallbackLng)
    ) {
      barangayOrArea = candidateArea;
    } else if (isKatipunanSector) {
      if (bestZone) {
        barangayOrArea = bestZone.barangay;
      } else if (nearestBarangay) {
        barangayOrArea = nearestBarangay.barangay.name;
      }
    }
  }

  const rawPlaceDetail = (addr.amenity || addr.building || addr.landmark || '').trim();
  const placeDetail =
    rawPlaceDetail &&
    !isRawCoordinateLabel(rawPlaceDetail) &&
    !isMismatchedKatipunanAreaForCoords(rawPlaceDetail, fallbackLat, fallbackLng)
      ? rawPlaceDetail
      : undefined;

  const rawRoadDetail = (addr.road || '').trim();
  const roadDetail =
    rawRoadDetail &&
    !isRawCoordinateLabel(rawRoadDetail) &&
    !isMismatchedKatipunanAreaForCoords(rawRoadDetail, fallbackLat, fallbackLng)
      ? rawRoadDetail
      : undefined;

  const rawNeighbourhoodDetail = (addr.neighbourhood || '').trim();
  const neighbourhoodDetail =
    rawNeighbourhoodDetail &&
    !normalizeQuarterLabel(rawNeighbourhoodDetail) &&
    !isRawCoordinateLabel(rawNeighbourhoodDetail) &&
    !isMismatchedKatipunanAreaForCoords(rawNeighbourhoodDetail, fallbackLat, fallbackLng)
      ? rawNeighbourhoodDetail
      : undefined;

  const plusCode = formatLocationPlusCode(fallbackLat, fallbackLng, isKatipunanSector);
  const parts: string[] = [];
  pushUniquePart(parts, plusCode);
  pushUniquePart(parts, placeDetail);
  pushUniquePart(parts, roadDetail);
  if (
    neighbourhoodDetail &&
    neighbourhoodDetail.toLowerCase() !== (barangayOrArea ?? '').toLowerCase()
  ) {
    pushUniquePart(parts, neighbourhoodDetail);
  }
  pushUniquePart(parts, barangayOrArea);

  if (isKatipunanTown || isKatipunanSector) {
    pushUniquePart(parts, 'Katipunan');
    const resolvedProvince =
      addr.province && addr.province.toLowerCase().includes('zamboanga')
        ? addr.province.trim()
        : 'Zamboanga del Norte';
    pushUniquePart(parts, resolvedProvince);
  } else if (town) {
    pushUniquePart(parts, town);
    pushUniquePart(parts, province);
  } else if (province) {
    pushUniquePart(parts, province);
  }

  const formatted = parts.filter(Boolean).join(', ');
  if (!formatted || isStaleOrGenericAddressForCoords(formatted, fallbackLat, fallbackLng)) {
    return resolveStreetAddressSync(fallbackLat, fallbackLng);
  }

  return formatted;
};

const waitMs = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });

const isNegativelyCached = (key: string): boolean => {
  const failedAt = negativeCacheTimestamps.get(key);
  if (failedAt === undefined) return false;
  if (Date.now() - failedAt < NEGATIVE_CACHE_TTL_MS) {
    return true;
  }
  negativeCacheTimestamps.delete(key);
  return false;
};

const enqueueNominatimRequest = <T>(task: () => Promise<T>): Promise<T> => {
  const run = async (): Promise<T> => {
    const now = Date.now();
    const elapsed = now - lastNominatimRequestAt;
    if (lastNominatimRequestAt > 0 && elapsed < NOMINATIM_MIN_INTERVAL_MS) {
      await waitMs(NOMINATIM_MIN_INTERVAL_MS - elapsed);
    }
    lastNominatimRequestAt = Date.now();
    return task();
  };

  const resultPromise = nominatimQueueTail.then(run, run);
  nominatimQueueTail = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
};

export const resolveStreetAddressAsync = async (lat: number, lng: number): Promise<string> => {
  const syncFallback = resolveStreetAddressSync(lat, lng);
  if (!isValidGeoCoords(lat, lng)) {
    return syncFallback;
  }

  const key = buildCoordCacheKey(lat, lng);
  const cached = readFromMemoryCache(key, lat, lng);
  if (cached) return cached;

  if (isNegativelyCached(key)) {
    return syncFallback;
  }

  const existingRequest = inFlightRequests.get(key);
  if (existingRequest) return existingRequest;

  const fetchPromise = enqueueNominatimRequest(async (): Promise<string> => {
    const cachedWhileQueued = readFromMemoryCache(key, lat, lng);
    if (cachedWhileQueued) return cachedWhileQueued;
    if (isNegativelyCached(key)) return syncFallback;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller
      ? globalThis.setTimeout(() => controller.abort(), NOMINATIM_TIMEOUT_MS)
      : null;

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}&zoom=18&addressdetails=1`;

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ResQTrackMobileV2/1.0'
        },
        signal: controller?.signal
      });

      if (!response.ok) {
        negativeCacheTimestamps.set(key, Date.now());
        if (response.status === 429) {
          lastNominatimRequestAt = Date.now() + NOMINATIM_MIN_INTERVAL_MS;
        }
        return syncFallback;
      }

      const data = (await response.json()) as NominatimResponse;
      const addr = data?.address;
      const hasNominatimLocality = Boolean(
        addr &&
          (addr.road ||
            addr.amenity ||
            addr.building ||
            addr.landmark ||
            addr.neighbourhood ||
            addr.village ||
            addr.suburb ||
            addr.quarter ||
            addr.town ||
            addr.municipality ||
            addr.city ||
            addr.province ||
            addr.state)
      );
      const formatted = formatNominatimAddress(data, lat, lng);
      if (hasNominatimLocality && !isStaleOrGenericAddressForCoords(formatted, lat, lng)) {
        negativeCacheTimestamps.delete(key);
        writeToMemoryCache(key, formatted);
      } else {
        negativeCacheTimestamps.set(key, Date.now());
      }
      return formatted;
    } catch {
      negativeCacheTimestamps.set(key, Date.now());
      return syncFallback;
    } finally {
      if (timeoutId !== null) {
        globalThis.clearTimeout(timeoutId);
      }
    }
  }).finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, fetchPromise);
  return fetchPromise;
};

export const resolvePlusCodeAddressAsync = resolveStreetAddressAsync;

const resolveCanonicalBarangayForCoords = (lat: number, lng: number): string => {
  if (!isWithinKatipunanBounds(lat, lng)) {
    return 'Outside Katipunan Sector';
  }

  const bestZone = findBestKatipunanBarangayZone(lat, lng);
  if (bestZone) {
    return bestZone.barangay;
  }

  const nearest = findNearestKatipunanBarangay(lat, lng, KATIPUNAN_NEAREST_FALLBACK_KM);
  if (nearest) {
    return nearest.barangay.name;
  }

  return getKatipunanBarangay(lat, lng);
};

const findNearestLandmarkForCoords = (
  lat: number,
  lng: number,
  nonBarangayOnly: boolean
): { landmark: LandmarkReference; distanceKm: number } | null => {
  if (!isValidGeoCoords(lat, lng)) return null;
  let best: { landmark: LandmarkReference; distanceKm: number } | null = null;

  for (const landmark of KATIPUNAN_LANDMARKS) {
    if (nonBarangayOnly && landmark.category === 'barangay') {
      continue;
    }
    const distanceKm = calculateExactHaversineDistanceKm(
      lat,
      lng,
      landmark.latitude,
      landmark.longitude
    );
    if (!best || distanceKm < best.distanceKm) {
      best = { landmark, distanceKm };
    }
  }

  return best;
};

const findNearestPurokForCoords = (
  lat: number,
  lng: number
): { entry: KatipunanPurokEntry; distanceKm: number } | null => {
  if (!isValidGeoCoords(lat, lng)) return null;
  let best: { entry: KatipunanPurokEntry; distanceKm: number } | null = null;

  for (const entry of KATIPUNAN_PUROK_CATALOG) {
    if (entry.purokNumber === undefined) continue;
    const distanceKm = calculateExactHaversineDistanceKm(
      lat,
      lng,
      entry.latitude,
      entry.longitude
    );
    if (!best || distanceKm < best.distanceKm) {
      best = { entry, distanceKm };
    }
  }

  return best;
};

const resolveLandmarkOrPurokHintForCoords = (lat: number, lng: number): string => {
  if (!isWithinKatipunanBounds(lat, lng)) {
    return 'External GPS Grid';
  }

  const nearestCivicLandmark = findNearestLandmarkForCoords(lat, lng, true);
  const nearestPurok = findNearestPurokForCoords(lat, lng);

  if (
    nearestCivicLandmark &&
    nearestCivicLandmark.distanceKm <= LANDMARK_DIRECT_MATCH_KM &&
    (!nearestPurok || nearestCivicLandmark.distanceKm <= nearestPurok.distanceKm)
  ) {
    return nearestCivicLandmark.landmark.name;
  }

  if (nearestPurok && nearestPurok.distanceKm <= PUROK_NEARBY_HINT_KM) {
    if (nearestCivicLandmark && nearestCivicLandmark.distanceKm <= LANDMARK_NEARBY_HINT_KM) {
      return `${nearestPurok.entry.name} (Near ${nearestCivicLandmark.landmark.name})`;
    }
    return nearestPurok.entry.name;
  }

  if (nearestCivicLandmark && nearestCivicLandmark.distanceKm <= LANDMARK_NEARBY_HINT_KM) {
    return `Near ${nearestCivicLandmark.landmark.name}`;
  }

  const nearestAnyLandmark = findNearestLandmarkForCoords(lat, lng, false);
  if (nearestAnyLandmark) {
    return `Near ${nearestAnyLandmark.landmark.name}`;
  }

  return 'Katipunan Municipal Sector';
};

const buildExchangeFormattedAddress = (params: {
  shortPlusCode: string;
  fullPlusCode: string;
  landmarkOrPurok: string;
  barangay: string;
  withinKatipunan: boolean;
}): string => {
  const parts: string[] = [];
  pushUniquePart(parts, params.shortPlusCode || params.fullPlusCode);
  if (params.landmarkOrPurok && params.landmarkOrPurok !== 'External GPS Grid') {
    pushUniquePart(parts, params.landmarkOrPurok);
  }
  if (params.barangay && params.barangay !== 'Outside Katipunan Sector') {
    pushUniquePart(parts, params.barangay);
  }
  if (params.withinKatipunan) {
    pushUniquePart(parts, 'Katipunan');
    pushUniquePart(parts, 'Zamboanga del Norte');
  }
  return parts.join(', ') || MUNICIPAL_SUFFIX;
};

const buildInvalidExchangeResult = (
  fallbackCoords?: GeoCoordinate | null
): PlusCodeLandmarkExchangeResult => {
  if (fallbackCoords && isValidGeoCoords(fallbackCoords.latitude, fallbackCoords.longitude)) {
    const latitude = roundCoord(fallbackCoords.latitude);
    const longitude = roundCoord(fallbackCoords.longitude);
    const withinKatipunan = isWithinKatipunanBounds(latitude, longitude);
    const fullPlusCode = encodePlusCode(latitude, longitude, 11);
    const shortPlusCode = formatLocationPlusCode(latitude, longitude, withinKatipunan);
    const barangay = resolveCanonicalBarangayForCoords(latitude, longitude);
    const landmarkOrPurok = resolveLandmarkOrPurokHintForCoords(latitude, longitude);
    const formattedAddress = buildExchangeFormattedAddress({
      shortPlusCode,
      fullPlusCode,
      landmarkOrPurok,
      barangay,
      withinKatipunan
    });

    return {
      valid: false,
      latitude,
      longitude,
      fullPlusCode,
      shortPlusCode,
      barangay,
      landmarkOrPurok,
      formattedAddress
    };
  }

  return {
    valid: false,
    latitude: 0,
    longitude: 0,
    fullPlusCode: '',
    shortPlusCode: '',
    barangay: '',
    landmarkOrPurok: '',
    formattedAddress: MUNICIPAL_SUFFIX
  };
};

export const exchangePlusCodeToLandmarkPurok = (
  plusCodeInput: string,
  fallbackCoords?: GeoCoordinate | null
): PlusCodeLandmarkExchangeResult => {
  const trimmed = (plusCodeInput || '').trim().toUpperCase();
  if (!trimmed) {
    return buildInvalidExchangeResult(fallbackCoords);
  }

  const candidateCode =
    extractLeadingPlusCode(trimmed) ||
    trimmed.split(/[\s,]+/)[0] ||
    '';
  if (!candidateCode) {
    return buildInvalidExchangeResult(fallbackCoords);
  }

  const hasValidFallback = Boolean(
    fallbackCoords && isValidGeoCoords(fallbackCoords.latitude, fallbackCoords.longitude)
  );
  const refLat =
    hasValidFallback && fallbackCoords
      ? fallbackCoords.latitude
      : KATIPUNAN_BASE_COORDS.latitude;
  const refLng =
    hasValidFallback && fallbackCoords
      ? fallbackCoords.longitude
      : KATIPUNAN_BASE_COORDS.longitude;

  const recoveredFull = recoverNearestPlusCode(candidateCode, refLat, refLng);
  if (!recoveredFull) {
    return buildInvalidExchangeResult(fallbackCoords);
  }

  const area = decodePlusCode(recoveredFull);
  if (!area) {
    return buildInvalidExchangeResult(fallbackCoords);
  }

  const latitude = roundCoord(area.centerLatitude);
  const longitude = roundCoord(area.centerLongitude);
  const withinKatipunan = isWithinKatipunanBounds(latitude, longitude);
  const fullPlusCode = encodePlusCode(latitude, longitude, 11) || recoveredFull;
  const shortPlusCode = formatLocationPlusCode(latitude, longitude, withinKatipunan);
  const barangay = resolveCanonicalBarangayForCoords(latitude, longitude);
  const landmarkOrPurok = resolveLandmarkOrPurokHintForCoords(latitude, longitude);
  const formattedAddress = buildExchangeFormattedAddress({
    shortPlusCode,
    fullPlusCode,
    landmarkOrPurok,
    barangay,
    withinKatipunan
  });

  return {
    valid: true,
    latitude,
    longitude,
    fullPlusCode,
    shortPlusCode,
    barangay,
    landmarkOrPurok,
    formattedAddress
  };
};

const matchBarangayReference = (raw?: string | null): BarangayReference | null => {
  const cleaned = (raw || '').trim().toLowerCase();
  if (!cleaned) return null;

  const normalizedQuarter = normalizeQuarterLabel(cleaned);
  if (normalizedQuarter && normalizedQuarter !== 'Poblacion') {
    const quarterMatch = KATIPUNAN_BARANGAYS.find((b) => b.name === normalizedQuarter);
    if (quarterMatch) return quarterMatch;
  }

  const exactMatch = KATIPUNAN_BARANGAYS.find(
    (b) =>
      b.name.toLowerCase() === cleaned ||
      b.displayName.toLowerCase() === cleaned ||
      b.aliases.some((alias) => alias.toLowerCase() === cleaned)
  );
  if (exactMatch) return exactMatch;

  let bestPartial: BarangayReference | null = null;
  let bestScore = 0;
  for (const brgy of KATIPUNAN_BARANGAYS) {
    const candidates = [brgy.name, brgy.displayName, ...brgy.aliases];
    for (const candidate of candidates) {
      const candidateLower = candidate.toLowerCase();
      if (cleaned.includes(candidateLower) || candidateLower.includes(cleaned)) {
        const score = Math.min(candidateLower.length, cleaned.length);
        if (score > bestScore) {
          bestScore = score;
          bestPartial = brgy;
        }
      }
    }
  }

  return bestPartial;
};

const matchLandmarkReference = (rawQuery: string): LandmarkReference | null => {
  const lower = rawQuery.trim().toLowerCase();
  if (!lower) return null;

  const exact = KATIPUNAN_LANDMARKS.find(
    (lm) => lm.id.toLowerCase() === lower || lm.name.toLowerCase() === lower
  );
  if (exact) return exact;

  let best: LandmarkReference | null = null;
  let bestScore = 0;
  for (const lm of KATIPUNAN_LANDMARKS) {
    if (lm.category === 'barangay') continue;
    const nameLower = lm.name.toLowerCase();
    const idLower = lm.id.toLowerCase();
    if (
      nameLower.includes(lower) ||
      lower.includes(nameLower) ||
      idLower.includes(lower)
    ) {
      const score = Math.min(nameLower.length, lower.length) + 20;
      if (score > bestScore) {
        bestScore = score;
        best = lm;
      }
    }
  }
  return best;
};

const matchPurokCatalogEntry = (rawQuery: string): KatipunanPurokEntry | null => {
  const lower = rawQuery.trim().toLowerCase();
  if (!lower) return null;

  const purokNumberMatch = lower.match(/\bp(?:urok)?\s*([1-7])\b/i);
  if (purokNumberMatch) {
    const purokNum = Number(purokNumberMatch[1]);
    const numbered = KATIPUNAN_PUROK_CATALOG.find((entry) => entry.purokNumber === purokNum);
    if (numbered) return numbered;
  }

  const exact = KATIPUNAN_PUROK_CATALOG.find(
    (entry) =>
      entry.id.toLowerCase() === lower ||
      entry.name.toLowerCase() === lower ||
      entry.aliases.some((alias) => alias.toLowerCase() === lower)
  );
  if (exact) return exact;

  let best: KatipunanPurokEntry | null = null;
  let bestScore = 0;
  for (const entry of KATIPUNAN_PUROK_CATALOG) {
    const candidates = [entry.name, entry.id, ...entry.aliases];
    for (const candidate of candidates) {
      const candidateLower = candidate.toLowerCase();
      if (lower.includes(candidateLower) || candidateLower.includes(lower)) {
        const score =
          Math.min(candidateLower.length, lower.length) +
          (entry.zone === 'landmark' ? 15 : entry.purokNumber !== undefined ? 10 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = entry;
        }
      }
    }
  }

  return best;
};

const buildValidExchangeResult = (params: {
  latitude: number;
  longitude: number;
  barangay: string;
  landmarkOrPurok: string;
}): PlusCodeLandmarkExchangeResult => {
  const latitude = roundCoord(params.latitude);
  const longitude = roundCoord(params.longitude);
  const withinKatipunan = isWithinKatipunanBounds(latitude, longitude);
  const fullPlusCode = encodePlusCode(latitude, longitude, 11);
  const shortPlusCode = formatLocationPlusCode(latitude, longitude, withinKatipunan);
  const formattedAddress = buildExchangeFormattedAddress({
    shortPlusCode,
    fullPlusCode,
    landmarkOrPurok: params.landmarkOrPurok,
    barangay: params.barangay,
    withinKatipunan
  });

  return {
    valid: true,
    latitude,
    longitude,
    fullPlusCode,
    shortPlusCode,
    barangay: params.barangay,
    landmarkOrPurok: params.landmarkOrPurok,
    formattedAddress
  };
};

export const exchangeLandmarkPurokToPlusCode = (
  query: string,
  barangayName?: string
): PlusCodeLandmarkExchangeResult => {
  const trimmedQuery = (query || '').trim();
  const trimmedBarangay = (barangayName || '').trim();

  if (!trimmedQuery && !trimmedBarangay) {
    return buildInvalidExchangeResult(null);
  }

  if (trimmedQuery && extractLeadingPlusCode(trimmedQuery)) {
    const plusResult = exchangePlusCodeToLandmarkPurok(trimmedQuery);
    if (plusResult.valid) {
      return plusResult;
    }
  }

  const matchedBarangay =
    matchBarangayReference(trimmedBarangay) || matchBarangayReference(trimmedQuery);

  const matchedCatalog = matchPurokCatalogEntry(trimmedQuery);
  if (matchedCatalog) {
    if (matchedCatalog.purokNumber !== undefined && matchedBarangay) {
      return buildValidExchangeResult({
        latitude: matchedBarangay.latitude + matchedCatalog.latOffset,
        longitude: matchedBarangay.longitude + matchedCatalog.lngOffset,
        barangay: matchedBarangay.name,
        landmarkOrPurok: matchedCatalog.name
      });
    }

    return buildValidExchangeResult({
      latitude: matchedCatalog.latitude,
      longitude: matchedCatalog.longitude,
      barangay: matchedCatalog.barangay,
      landmarkOrPurok: matchedCatalog.name
    });
  }

  const matchedLandmark = matchLandmarkReference(trimmedQuery);
  if (matchedLandmark) {
    const landmarkBarangay = resolveCanonicalBarangayForCoords(
      matchedLandmark.latitude,
      matchedLandmark.longitude
    );
    return buildValidExchangeResult({
      latitude: matchedLandmark.latitude,
      longitude: matchedLandmark.longitude,
      barangay: landmarkBarangay,
      landmarkOrPurok: matchedLandmark.name
    });
  }

  if (matchedBarangay) {
    return buildValidExchangeResult({
      latitude: matchedBarangay.latitude,
      longitude: matchedBarangay.longitude,
      barangay: matchedBarangay.name,
      landmarkOrPurok: `${matchedBarangay.displayName} Center`
    });
  }

  return buildInvalidExchangeResult(null);
};

export const buildLocationPayloadWithLandmarkPurok = (opts: {
  plusCode?: string;
  landmarkOrPurok?: string;
  barangay?: string;
  latitude: number;
  longitude: number;
}): string => {
  const hasCoords = isValidGeoCoords(opts.latitude, opts.longitude);
  const withinKatipunan = hasCoords && isWithinKatipunanBounds(opts.latitude, opts.longitude);
  const rawPlusCode = (opts.plusCode || '').trim().toUpperCase();
  const extractedCode = rawPlusCode
    ? extractLeadingPlusCode(rawPlusCode) || rawPlusCode.split(/[\s,]+/)[0] || ''
    : '';

  let resolvedPlusCode = '';
  if (hasCoords) {
    if (extractedCode && isPlusCodeMatchingCoords(extractedCode, opts.latitude, opts.longitude)) {
      resolvedPlusCode = extractedCode;
    } else {
      resolvedPlusCode = formatLocationPlusCode(opts.latitude, opts.longitude, withinKatipunan);
    }
  } else if (extractedCode) {
    resolvedPlusCode = extractedCode;
  }

  const resolvedLandmarkOrPurok = (opts.landmarkOrPurok || '').trim();
  const explicitBarangay = (opts.barangay || '').trim();
  const resolvedBarangay = explicitBarangay
    ? explicitBarangay
    : withinKatipunan
    ? resolveCanonicalBarangayForCoords(opts.latitude, opts.longitude)
    : '';

  const parts: string[] = [];
  pushUniquePart(parts, resolvedPlusCode);
  pushUniquePart(parts, resolvedLandmarkOrPurok);
  if (resolvedBarangay && resolvedBarangay !== 'Outside Katipunan Sector') {
    pushUniquePart(parts, resolvedBarangay);
  }

  const joined = parts.join(', ').toLowerCase();
  if (withinKatipunan || !hasCoords || resolvedBarangay) {
    if (!joined.includes('katipunan')) {
      pushUniquePart(parts, 'Katipunan');
    }
    if (!joined.includes('zamboanga del norte')) {
      pushUniquePart(parts, 'Zamboanga del Norte');
    }
  }

  return parts.join(', ') || MUNICIPAL_SUFFIX;
};
