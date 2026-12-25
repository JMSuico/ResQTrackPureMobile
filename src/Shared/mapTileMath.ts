// [Layer: Components/UI]
// Web Mercator XYZ slippy-tile projection & Google Maps layer registry for Katipunan, Zamboanga del Norte.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. Zero native SDK dependencies.

export interface GeoCoordinatePoint {
  latitude: number;
  longitude: number;
}

export interface WorldPixelPoint {
  x: number;
  y: number;
}

export interface ViewportPixelPoint {
  x: number;
  y: number;
}

export interface GeoBoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export type GoogleMapLayerMode = 'hybrid' | 'roadmap' | 'satellite' | 'terrain';

export interface GoogleMapLayerOption {
  mode: GoogleMapLayerMode;
  label: string;
  lyrs: string;
}

export interface GoogleTileDescriptor {
  key: string;
  x: number;
  y: number;
  z: number;
  left: number;
  top: number;
  size: number;
  url: string;
  trafficUrl: string | null;
}

export const TILE_SIZE = 256;
export const MIN_KATIPUNAN_ZOOM = 12;
export const MAX_KATIPUNAN_ZOOM = 20;
export const DEFAULT_KATIPUNAN_ZOOM = 15;
const MAX_MERCATOR_LAT = 85.05112878;
const EARTH_RADIUS_METERS = 6378137;

export const KATIPUNAN_CENTER: GeoCoordinatePoint = {
  latitude: 8.51145,
  longitude: 123.28261,
};

export const KATIPUNAN_SECTOR_BOUNDS: GeoBoundingBox = {
  minLat: 8.4720,
  maxLat: 8.5380,
  minLng: 123.2100,
  maxLng: 123.3550,
};

export const KATIPUNAN_MAX_PAN_BOUNDS: GeoBoundingBox = {
  minLat: 8.4350,
  maxLat: 8.5750,
  minLng: 123.1600,
  maxLng: 123.3950,
};

export const GOOGLE_MAP_LAYER_OPTIONS: ReadonlyArray<GoogleMapLayerOption> = [
  { mode: 'hybrid', label: 'Hybrid', lyrs: 'y' },
  { mode: 'roadmap', label: 'Roadmap', lyrs: 'm' },
  { mode: 'satellite', label: 'Satellite', lyrs: 's' },
  { mode: 'terrain', label: 'Terrain', lyrs: 'p' },
];

export const GOOGLE_LAYER_LYRS_MAP: Record<GoogleMapLayerMode, string> = {
  hybrid: 'y',
  roadmap: 'm',
  satellite: 's',
  terrain: 'p',
};

export const GOOGLE_TRAFFIC_OVERLAY_LYRS = 'h,traffic';

export const clampZoom = (
  zoom: number,
  minZoom: number = MIN_KATIPUNAN_ZOOM,
  maxZoom: number = MAX_KATIPUNAN_ZOOM
): number => {
  if (!Number.isFinite(zoom)) return DEFAULT_KATIPUNAN_ZOOM;
  return Math.max(minZoom, Math.min(maxZoom, zoom));
};

export const isWithinBounds = (
  point: GeoCoordinatePoint,
  bounds: GeoBoundingBox = KATIPUNAN_MAX_PAN_BOUNDS
): boolean =>
  point.latitude >= bounds.minLat &&
  point.latitude <= bounds.maxLat &&
  point.longitude >= bounds.minLng &&
  point.longitude <= bounds.maxLng;

export const clampCenterToBounds = (
  center: GeoCoordinatePoint,
  bounds: GeoBoundingBox = KATIPUNAN_MAX_PAN_BOUNDS
): GeoCoordinatePoint => ({
  latitude: Math.max(bounds.minLat, Math.min(bounds.maxLat, center.latitude)),
  longitude: Math.max(bounds.minLng, Math.min(bounds.maxLng, center.longitude)),
});

export const latLngToWorldPx = (
  latitude: number,
  longitude: number,
  zoom: number
): WorldPixelPoint => {
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, latitude));
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((longitude + 180) / 360) * scale;
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
};

export const worldPxToLatLng = (
  worldX: number,
  worldY: number,
  zoom: number
): GeoCoordinatePoint => {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const longitude = (worldX / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * worldY) / scale;
  const latitude = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    latitude: Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, latitude)),
    longitude: Math.max(-180, Math.min(180, longitude)),
  };
};

export const latLngToViewportXY = (
  latitude: number,
  longitude: number,
  center: GeoCoordinatePoint,
  zoom: number,
  viewportWidth: number,
  viewportHeight: number
): ViewportPixelPoint => {
  const centerWorld = latLngToWorldPx(center.latitude, center.longitude, zoom);
  const targetWorld = latLngToWorldPx(latitude, longitude, zoom);
  return {
    x: viewportWidth / 2 + (targetWorld.x - centerWorld.x),
    y: viewportHeight / 2 + (targetWorld.y - centerWorld.y),
  };
};

export const viewportXYToLatLng = (
  viewportX: number,
  viewportY: number,
  center: GeoCoordinatePoint,
  zoom: number,
  viewportWidth: number,
  viewportHeight: number
): GeoCoordinatePoint => {
  const centerWorld = latLngToWorldPx(center.latitude, center.longitude, zoom);
  const worldX = centerWorld.x + (viewportX - viewportWidth / 2);
  const worldY = centerWorld.y + (viewportY - viewportHeight / 2);
  return worldPxToLatLng(worldX, worldY, zoom);
};

export const metersToPixelsAtLat = (
  meters: number,
  latitude: number,
  zoom: number
): number => {
  const safeMeters = Math.max(0, meters);
  const cosLat = Math.max(0.01, Math.cos((latitude * Math.PI) / 180));
  const metersPerPixel =
    (cosLat * 2 * Math.PI * EARTH_RADIUS_METERS) / (TILE_SIZE * Math.pow(2, zoom));
  return safeMeters / metersPerPixel;
};

export const buildGoogleTileUrl = (
  lyrs: string,
  x: number,
  y: number,
  zoom: number
): string => {
  const subdomainIdx = ((x + y) % 4 + 4) % 4;
  return `https://mt${subdomainIdx}.google.com/vt/lyrs=${lyrs}&x=${x}&y=${y}&z=${zoom}`;
};

export const getVisibleGoogleTiles = (params: {
  center: GeoCoordinatePoint;
  zoom: number;
  viewportWidth: number;
  viewportHeight: number;
  layerMode: GoogleMapLayerMode;
  includeTraffic?: boolean;
}): GoogleTileDescriptor[] => {
  const { center, zoom, viewportWidth, viewportHeight, layerMode, includeTraffic = false } = params;
  if (viewportWidth <= 0 || viewportHeight <= 0) return [];

  const safeZoom = clampZoom(zoom);
  const tileZoom = Math.max(MIN_KATIPUNAN_ZOOM, Math.min(MAX_KATIPUNAN_ZOOM, Math.floor(safeZoom)));
  const scaleFactor = Math.pow(2, safeZoom - tileZoom);
  const renderedTileSize = TILE_SIZE * scaleFactor;
  const maxTileIndex = Math.pow(2, tileZoom);

  const centerWorld = latLngToWorldPx(center.latitude, center.longitude, tileZoom);
  const halfWorldW = viewportWidth / 2 / scaleFactor;
  const halfWorldH = viewportHeight / 2 / scaleFactor;

  const minTileX = Math.floor((centerWorld.x - halfWorldW) / TILE_SIZE);
  const maxTileX = Math.floor((centerWorld.x + halfWorldW) / TILE_SIZE);
  const minTileY = Math.max(0, Math.floor((centerWorld.y - halfWorldH) / TILE_SIZE));
  const maxTileY = Math.min(maxTileIndex - 1, Math.floor((centerWorld.y + halfWorldH) / TILE_SIZE));

  const lyrs = GOOGLE_LAYER_LYRS_MAP[layerMode] || 'y';
  const tiles: GoogleTileDescriptor[] = [];

  for (let ty = minTileY; ty <= maxTileY; ty += 1) {
    for (let tx = minTileX; tx <= maxTileX; tx += 1) {
      const wrappedX = ((tx % maxTileIndex) + maxTileIndex) % maxTileIndex;
      const left = viewportWidth / 2 + (tx * TILE_SIZE - centerWorld.x) * scaleFactor;
      const top = viewportHeight / 2 + (ty * TILE_SIZE - centerWorld.y) * scaleFactor;

      tiles.push({
        key: `${layerMode}-${tileZoom}-${tx}-${ty}`,
        x: wrappedX,
        y: ty,
        z: tileZoom,
        left,
        top,
        size: renderedTileSize + 0.75,
        url: buildGoogleTileUrl(lyrs, wrappedX, ty, tileZoom),
        trafficUrl: includeTraffic
          ? buildGoogleTileUrl(GOOGLE_TRAFFIC_OVERLAY_LYRS, wrappedX, ty, tileZoom)
          : null,
      });
    }
  }

  return tiles;
};

export const computeFitViewForCoords = (
  coords: ReadonlyArray<GeoCoordinatePoint>,
  viewportWidth: number,
  viewportHeight: number,
  paddingPx: number = 48,
  minZoom: number = MIN_KATIPUNAN_ZOOM,
  maxZoom: number = MAX_KATIPUNAN_ZOOM
): { center: GeoCoordinatePoint; zoom: number } => {
  if (coords.length === 0) {
    return { center: KATIPUNAN_CENTER, zoom: DEFAULT_KATIPUNAN_ZOOM };
  }

  let minLat = coords[0].latitude;
  let maxLat = coords[0].latitude;
  let minLng = coords[0].longitude;
  let maxLng = coords[0].longitude;

  for (const pt of coords) {
    if (pt.latitude < minLat) minLat = pt.latitude;
    if (pt.latitude > maxLat) maxLat = pt.latitude;
    if (pt.longitude < minLng) minLng = pt.longitude;
    if (pt.longitude > maxLng) maxLng = pt.longitude;
  }

  const center: GeoCoordinatePoint = {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
  };

  if (coords.length === 1 || (Math.abs(maxLat - minLat) < 0.0001 && Math.abs(maxLng - minLng) < 0.0001)) {
    return { center, zoom: clampZoom(16, minZoom, maxZoom) };
  }

  const availW = Math.max(80, viewportWidth - paddingPx * 2);
  const availH = Math.max(80, viewportHeight - paddingPx * 2);

  for (let z = maxZoom; z >= minZoom; z -= 1) {
    const sw = latLngToWorldPx(minLat, minLng, z);
    const ne = latLngToWorldPx(maxLat, maxLng, z);
    const spanX = Math.abs(ne.x - sw.x);
    const spanY = Math.abs(sw.y - ne.y);
    if (spanX <= availW && spanY <= availH) {
      return { center, zoom: z };
    }
  }

  return { center, zoom: minZoom };
};
