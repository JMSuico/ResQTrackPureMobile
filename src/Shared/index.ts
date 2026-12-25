// [Layer: Shared]
// Barrel exports for shared UI primitives, tactical map, charts, and anti-spoof vision camera.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis.

export {
  ClayButton,
  type ClayButtonProps,
  type ClayButtonVariant,
} from './ClayButton';
export {
  ClayCard,
  type ClayCardProps,
  type ClayCardVariant,
} from './ClayCard';
export {
  DraggableBottomDock,
  type DraggableBottomDockProps,
} from './DraggableBottomDock';
export {
  MapViewPanel,
  type HydrantItem,
  type MapViewPanelProps,
  type PointerFilterConfig,
} from './MapViewPanel';
export {
  PaginationBar,
  type PaginationBarProps,
} from './PaginationBar';
export {
  StatusPill,
  type StatusPillProps,
  type StatusPillSurface,
  type StatusPillTone,
} from './StatusPill';
export {
  TacticalHeader,
  type TacticalHeaderProps,
} from './TacticalHeader';
export {
  DEFAULT_KATIPUNAN_ZOOM,
  GOOGLE_LAYER_LYRS_MAP,
  GOOGLE_MAP_LAYER_OPTIONS,
  GOOGLE_TRAFFIC_OVERLAY_LYRS,
  KATIPUNAN_CENTER,
  KATIPUNAN_MAX_PAN_BOUNDS,
  KATIPUNAN_SECTOR_BOUNDS,
  MAX_KATIPUNAN_ZOOM,
  MIN_KATIPUNAN_ZOOM,
  TILE_SIZE,
  buildGoogleTileUrl,
  clampCenterToBounds,
  clampZoom,
  computeFitViewForCoords,
  getVisibleGoogleTiles,
  isWithinBounds,
  latLngToViewportXY,
  latLngToWorldPx,
  metersToPixelsAtLat,
  viewportXYToLatLng,
  worldPxToLatLng,
  type GeoBoundingBox,
  type GeoCoordinatePoint,
  type GoogleMapLayerMode,
  type GoogleMapLayerOption,
  type GoogleTileDescriptor,
  type ViewportPixelPoint,
  type WorldPixelPoint,
} from './mapTileMath';
export {
  BarGraphChart,
  type BarGraphChartProps,
  type BarGraphSeverityData,
} from './Charts/BarGraphChart';
export {
  HeatmapChart,
  type HeatmapChartProps,
} from './Charts/HeatmapChart';
export {
  AntiSpoofIncidentCamera,
  type AntiSpoofIncidentCameraProps,
  type AntiSpoofIncidentCaptureResult,
} from './Vision/AntiSpoofIncidentCamera';
