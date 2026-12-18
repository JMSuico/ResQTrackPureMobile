// [Layer: Components/UI]
// Key-free interactive Google Maps Slippy-Tile & Web-Exact Category Pointer Tactical Map.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero native map SDK imports. Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  type LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import {
  AlertTriangle,
  Clock,
  Crosshair,
  Droplets,
  Eye,
  EyeOff,
  Filter,
  Layers,
  LocateFixed,
  Lock,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react-native';
import type {
  DutyUnit,
  IncidentFixtureItem,
  ReportItem,
  ResponderUnitType,
} from '@/types/contracts';
import {
  KATIPUNAN_BARANGAY_ZONES,
  KATIPUNAN_BASE_COORDS,
  calculateExactHaversineDistanceKm,
  isValidGeoCoords,
  type LandmarkReference,
} from '@/shared-domain/mapAccuracy';
import {
  exchangePlusCodeToLandmarkPurok,
  resolveDisplayLocationLabel,
} from '@/shared-domain/addressResolver';
import { encodePlusCode } from '@/shared-domain/plusCode';
import {
  AGENCY_BRAND_COLORS,
  MEDIC_ALLOWED_POINTER_CATEGORIES,
  NON_MEDIC_POINTER_CATEGORIES,
  RADAR_POINTER_CATEGORIES,
  RESPONDED_GREEN_COLOR,
  WORKING_PROGRESS_COLOR,
  isIncidentVisibleToViewer,
  normalizeIncidentSeverity,
  resolveIncidentBeaconVisual,
  resolveIncidentInvolvedAgencies,
  resolvePointerCategory,
  resolveResponderBadgeVisual,
  resolveSeverityColorHex,
  shouldPulseIncidentBeacon,
  type RadarPointerCategoryMeta,
  type ResponderBadgeVisual,
  type TacticalBeaconVisual,
} from '@/shared-domain/radarPointerCategories';
import { useResponsiveLayout } from '@/theme/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/theme/tokens';
import { StatusPill } from '@/components/ui/StatusPill';
import {
  formatSafeDateTime,
  openPhoneDialerSafely,
} from '@/shared-domain/uiSecurityHelpers';
import {
  DEFAULT_KATIPUNAN_ZOOM,
  GOOGLE_MAP_LAYER_OPTIONS,
  KATIPUNAN_CENTER,
  KATIPUNAN_MAX_PAN_BOUNDS,
  MAX_KATIPUNAN_ZOOM,
  MIN_KATIPUNAN_ZOOM,
  clampCenterToBounds,
  clampZoom,
  computeFitViewForCoords,
  getVisibleGoogleTiles,
  isWithinBounds,
  latLngToViewportXY,
  metersToPixelsAtLat,
  viewportXYToLatLng,
  type GeoCoordinatePoint,
  type GoogleMapLayerMode,
} from '@/components/ui/mapTileMath';

export interface HydrantItem {
  id: string;
  fixtureCode: string;
  title: string;
  description?: string;
  latitude: number;
  longitude: number;
  flowRateGpm?: number;
  flowClass?: string;
  isActive?: boolean;
}

export interface PointerFilterConfig {
  viewerAgency: 'RHU' | 'FIRE' | 'PNP';
  paleNonAgencyEnabled: boolean;
  hideNonAgencyOnSort: boolean;
  sortAgencyOnly: boolean;
}

export interface MapViewPanelProps {
  reports: ReportItem[];
  userCoords?: { latitude: number; longitude: number } | null;
  userAccuracyMeters?: number;
  dutyUnits?: DutyUnit[];
  hydrants?: HydrantItem[];
  shelters?: LandmarkReference[];
  fixtures?: IncidentFixtureItem[];
  pointerFilter?: PointerFilterConfig;
  selectedReportId?: string | null;
  onSelectReport?: (report: ReportItem) => void;
  onSelectHydrant?: (hydrant: HydrantItem) => void;
  onSelectFixture?: (fixture: IncidentFixtureItem) => void;
  onSelectShelter?: (shelter: LandmarkReference) => void;
  height?: number;
  isCivilianViewer?: boolean;
  showMedicHud?: boolean;
  onToggleSortAgencyOnly?: () => void;
  onTogglePaleNonMedic?: () => void;
  onToggleLegend?: () => void;
  onPickCoordinate?: (coords: { latitude: number; longitude: number }) => void;
  pickedCoords?: { latitude: number; longitude: number } | null;
  enlarged?: boolean;
  onToggleEnlarge?: () => void;
  suppressBuiltInCallout?: boolean;
  hideResponderRadarExtras?: boolean;
}

interface ProcessedReportPin {
  report: ReportItem;
  latitude: number;
  longitude: number;
  isAgencyMatch: boolean;
  isPale: boolean;
  opacity: number;
  color: string;
  pointerMeta: RadarPointerCategoryMeta;
  beacon: TacticalBeaconVisual;
  shouldPulse: boolean;
  isBlurryWarning: boolean;
  showNewPill: boolean;
  isDone: boolean;
}

interface ParsedSvgElement {
  tag: 'path' | 'circle' | 'rect' | 'polygon' | 'line';
  attrs: Record<string, string>;
}

const ZONE_SHORT_NAMES: Record<string, string> = {
  'Barangay Uno (Poblacion)': 'Uno',
  'Barangay Dos (Poblacion)': 'Dos',
  'Barangay San Antonio': 'San Antonio',
  'Barangay Daanglungsod': 'Daanglungsod',
  'Barangay Dr. Jose Rizal (Lower Mias)': 'Lower Mias',
  'Barangay New Tambo': 'New Tambo',
};

const COASTAL_REFERENCE_COORDS: ReadonlyArray<GeoCoordinatePoint> = [
  { latitude: 8.5185, longitude: 123.262 },
  { latitude: 8.5198, longitude: 123.274 },
  { latitude: 8.5205, longitude: 123.284 },
  { latitude: 8.5222, longitude: 123.295 },
  { latitude: 8.5245, longitude: 123.314 },
];

const HIGHWAY_REFERENCE_COORDS: ReadonlyArray<GeoCoordinatePoint> = [
  { latitude: 8.5112, longitude: 123.262 },
  { latitude: 8.5128, longitude: 123.275 },
  { latitude: 8.5141, longitude: 123.2842 },
  { latitude: 8.5138, longitude: 123.296 },
  { latitude: 8.5162, longitude: 123.314 },
];

const getAgencyColor = (agency: ResponderUnitType): string => {
  switch (agency) {
    case 'RHU':
      return COLORS.agencyRhuLight;
    case 'FIRE':
      return COLORS.agencyFireLight;
    case 'PNP':
      return COLORS.agencyPnpLight;
    default:
      return COLORS.tertiary;
  }
};

const formatZoneLabel = (fullName: string): string =>
  ZONE_SHORT_NAMES[fullName] || fullName.replace(/^Barangay\s+/i, '');

const parseSvgMarkup = (markup: string): ParsedSvgElement[] => {
  const elements: ParsedSvgElement[] = [];
  const tagRegex = /<(path|circle|rect|polygon|line)\b([^>]*)\/?>/gi;
  let tagMatch = tagRegex.exec(markup);
  while (tagMatch !== null) {
    const tagLower = tagMatch[1].toLowerCase();
    const attrText = tagMatch[2] || '';
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z0-9-]+)=["']([^"']*)["']/g;
    let attrMatch = attrRegex.exec(attrText);
    while (attrMatch !== null) {
      attrs[attrMatch[1]] = attrMatch[2];
      attrMatch = attrRegex.exec(attrText);
    }
    if (
      tagLower === 'path' ||
      tagLower === 'circle' ||
      tagLower === 'rect' ||
      tagLower === 'polygon' ||
      tagLower === 'line'
    ) {
      elements.push({ tag: tagLower, attrs });
    }
    tagMatch = tagRegex.exec(markup);
  }
  return elements;
};

const resolveSvgPaint = (rawValue: string | undefined, fallback: string, strokeColor: string): string => {
  if (!rawValue) return fallback;
  if (rawValue === 'currentColor') return strokeColor;
  return rawValue;
};

const SvgMarkupIcon: React.FC<{
  markup: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
}> = ({ markup, size = 18, color = '#FFFFFF', strokeWidth = 2.2 }) => {
  const parsed = useMemo(() => parseSvgMarkup(markup), [markup]);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {parsed.map((item, idx) => {
        const fill = resolveSvgPaint(item.attrs.fill, 'none', color);
        const stroke = resolveSvgPaint(item.attrs.stroke, color, color);
        const key = `${item.tag}-${idx}`;
        if (item.tag === 'path') {
          return (
            <Path
              key={key}
              d={item.attrs.d || ''}
              fill={fill}
              stroke={stroke === 'none' ? undefined : stroke}
              strokeWidth={stroke === 'none' ? 0 : strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        }
        if (item.tag === 'circle') {
          return (
            <Circle
              key={key}
              cx={Number(item.attrs.cx || 0)}
              cy={Number(item.attrs.cy || 0)}
              r={Number(item.attrs.r || 0)}
              fill={fill}
              stroke={stroke === 'none' ? undefined : stroke}
              strokeWidth={stroke === 'none' ? 0 : strokeWidth}
            />
          );
        }
        if (item.tag === 'rect') {
          return (
            <Rect
              key={key}
              x={Number(item.attrs.x || 0)}
              y={Number(item.attrs.y || 0)}
              width={Number(item.attrs.width || 0)}
              height={Number(item.attrs.height || 0)}
              rx={item.attrs.rx ? Number(item.attrs.rx) : undefined}
              fill={fill}
              stroke={stroke === 'none' ? undefined : stroke}
              strokeWidth={stroke === 'none' ? 0 : strokeWidth}
            />
          );
        }
        if (item.tag === 'polygon') {
          return (
            <Polygon
              key={key}
              points={item.attrs.points || ''}
              fill={fill}
              stroke={stroke === 'none' ? undefined : stroke}
              strokeWidth={stroke === 'none' ? 0 : strokeWidth}
              strokeLinejoin="round"
            />
          );
        }
        return (
          <Line
            key={key}
            x1={Number(item.attrs.x1 || 0)}
            y1={Number(item.attrs.y1 || 0)}
            x2={Number(item.attrs.x2 || 0)}
            y2={Number(item.attrs.y2 || 0)}
            stroke={stroke === 'none' ? undefined : stroke}
            strokeWidth={stroke === 'none' ? 0 : strokeWidth}
            strokeLinecap="round"
          />
        );
      })}
    </Svg>
  );
};

export const MapViewPanel: React.FC<MapViewPanelProps> = ({
  reports,
  userCoords = null,
  userAccuracyMeters: userAccuracyMetersProp,
  dutyUnits = [],
  hydrants = [],
  shelters = [],
  fixtures = [],
  pointerFilter,
  selectedReportId = null,
  onSelectReport,
  onSelectHydrant,
  onSelectFixture,
  onSelectShelter,
  height,
  isCivilianViewer = false,
  showMedicHud = false,
  onToggleSortAgencyOnly,
  onTogglePaleNonMedic,
  onToggleLegend,
  onPickCoordinate,
  pickedCoords = null,
  enlarged = false,
  onToggleEnlarge,
  suppressBuiltInCallout = false,
  hideResponderRadarExtras = false,
}) => {
  const layout = useResponsiveLayout();

  const resolvedCanvasHeight =
    typeof height === 'number' && Number.isFinite(height) && height > 0
      ? height
      : enlarged
        ? Math.round(Math.min(620, Math.max(360, layout.height * 0.64)))
        : Math.round(
            Math.min(420, Math.max(220, layout.height * (layout.isLandscape ? 0.48 : 0.36)))
          );

  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: Math.min(layout.contentMaxWidth, Math.max(280, Math.round(layout.width - 24))),
    height: resolvedCanvasHeight,
  });

  const [mapLayerMode, setMapLayerMode] = useState<GoogleMapLayerMode>('hybrid');
  const [showTrafficLayer, setShowTrafficLayer] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(DEFAULT_KATIPUNAN_ZOOM);
  const [localSortAgencyOnly, setLocalSortAgencyOnly] = useState<boolean>(
    Boolean(pointerFilter?.sortAgencyOnly)
  );
  const [localPaleNonMedic, setLocalPaleNonMedic] = useState<boolean>(
    pointerFilter?.paleNonAgencyEnabled ?? true
  );
  const [showLegendDrawer, setShowLegendDrawer] = useState<boolean>(false);
  const [selectedFeatureInfo, setSelectedFeatureInfo] = useState<string | null>(null);
  const [calloutReportId, setCalloutReportId] = useState<string | null>(null);

  useEffect(() => {
    setViewportSize((prev) =>
      prev.height === resolvedCanvasHeight
        ? prev
        : { width: prev.width, height: resolvedCanvasHeight }
    );
  }, [resolvedCanvasHeight]);

  useEffect(() => {
    if (pointerFilter) {
      setLocalSortAgencyOnly(pointerFilter.sortAgencyOnly);
      setLocalPaleNonMedic(pointerFilter.paleNonAgencyEnabled);
    }
  }, [pointerFilter]);

  const effectiveSortAgencyOnly = onToggleSortAgencyOnly
    ? Boolean(pointerFilter?.sortAgencyOnly)
    : localSortAgencyOnly;

  const effectivePaleNonMedic = onTogglePaleNonMedic
    ? Boolean(pointerFilter?.paleNonAgencyEnabled)
    : localPaleNonMedic;

  const effectiveHudVisible = Boolean(showMedicHud && !isCivilianViewer);

  const validDutyUnits = useMemo<DutyUnit[]>(
    () => dutyUnits.filter((u) => isValidGeoCoords(u.baseLatitude, u.baseLongitude)),
    [dutyUnits]
  );

  const validHydrants = useMemo<HydrantItem[]>(
    () => hydrants.filter((h) => isValidGeoCoords(h.latitude, h.longitude)),
    [hydrants]
  );

  const validShelters = useMemo<LandmarkReference[]>(
    () => shelters.filter((s) => isValidGeoCoords(s.latitude, s.longitude)),
    [shelters]
  );

  const validFixtures = useMemo<IncidentFixtureItem[]>(
    () => fixtures.filter((f) => isValidGeoCoords(f.latitude, f.longitude)),
    [fixtures]
  );

  const hasValidUserCoords = Boolean(
    userCoords && isValidGeoCoords(userCoords.latitude, userCoords.longitude)
  );

  const hasValidPickedCoords = Boolean(
    pickedCoords && isValidGeoCoords(pickedCoords.latitude, pickedCoords.longitude)
  );

  const visibleReports = useMemo<ProcessedReportPin[]>(() => {
    const processed: ProcessedReportPin[] = [];
    for (const report of reports) {
      const lat = report.currentLatitude ?? report.latitude;
      const lng = report.currentLongitude ?? report.longitude;
      if (!isValidGeoCoords(lat, lng)) continue;

      const pointerMeta = resolvePointerCategory({
        category: report.category,
        title: report.title,
        description: report.note,
        severity: report.severity,
        pointerIconType: report.pointerIconType,
      });

      const isAgencyMatch = pointerFilter
        ? isIncidentVisibleToViewer(
            {
              id: report.id,
              category: report.category,
              title: report.title,
              description: report.note,
              severity: report.severity,
              pointerIconType: report.pointerIconType,
              visibilityScope: report.visibilityScope,
              recommendedAgencyUnit: report.recommendedAgencyUnit,
              allocatedUnitCode: report.allocatedUnitCode,
              dispatchedUnits: report.dispatchedUnits,
            },
            pointerFilter.viewerAgency
          )
        : effectiveHudVisible
          ? pointerMeta.isMedicAllowed
          : true;

      if (
        (effectiveSortAgencyOnly || pointerFilter?.hideNonAgencyOnSort) &&
        !isAgencyMatch
      ) {
        continue;
      }

      const statusLower = (report.status || '').trim().toLowerCase();
      const isDone =
        statusLower === 'responded' ||
        statusLower === 'resolved' ||
        statusLower === 'closed' ||
        Boolean(report.resolvedAt || report.closedAt);

      const beacon = resolveIncidentBeaconVisual(
        {
          category: report.category,
          title: report.title,
          description: report.note,
          severity: report.severity,
          pointerIconType: report.pointerIconType,
          status: report.status,
          resolvedAt: report.resolvedAt,
          closedAt: report.closedAt,
        },
        pointerMeta,
        isDone
      );

      const isPale = Boolean(
        (pointerFilter || effectiveHudVisible) &&
          !isAgencyMatch &&
          effectivePaleNonMedic
      );
      const opacity = isPale ? 0.38 : 1;

      const pulseState = shouldPulseIncidentBeacon({
        status: report.status,
        verifiedAt: report.verifiedAt,
        reportedAt: report.createdAt,
        isResponded: isDone,
      });

      const isBlurryWarning =
        Boolean(report.isBlurry) && !beacon.isWorkingProgress && !beacon.isNonIncident && !isDone;
      const shouldPulse =
        (pulseState.shouldPulse || isBlurryWarning) &&
        !isPale &&
        !beacon.isWorkingProgress &&
        !beacon.isNonIncident &&
        !isDone;
      const showNewPill =
        shouldPulse &&
        !isBlurryWarning &&
        (pulseState.isRecentTimestamp ||
          !report.verifiedAt ||
          statusLower === 'reported' ||
          statusLower === 'submitted');

      processed.push({
        report,
        latitude: lat,
        longitude: lng,
        isAgencyMatch,
        isPale,
        opacity,
        color: beacon.bgColor || resolveSeverityColorHex(report.severity || pointerMeta.severityLevel),
        pointerMeta,
        beacon,
        shouldPulse,
        isBlurryWarning,
        showNewPill,
        isDone,
      });
    }
    return processed;
  }, [
    reports,
    pointerFilter,
    effectiveHudVisible,
    effectiveSortAgencyOnly,
    effectivePaleNonMedic,
  ]);

  const selectedPin = useMemo<ProcessedReportPin | null>(
    () => visibleReports.find((item) => item.report.id === selectedReportId) ?? null,
    [visibleReports, selectedReportId]
  );

  const hasPointsOutsideKatipunan = useMemo<boolean>(() => {
    if (hasValidUserCoords && userCoords && !isWithinBounds(userCoords, KATIPUNAN_MAX_PAN_BOUNDS)) {
      return true;
    }
    if (
      hasValidPickedCoords &&
      pickedCoords &&
      !isWithinBounds(pickedCoords, KATIPUNAN_MAX_PAN_BOUNDS)
    ) {
      return true;
    }
    for (const pin of visibleReports) {
      if (!isWithinBounds({ latitude: pin.latitude, longitude: pin.longitude }, KATIPUNAN_MAX_PAN_BOUNDS)) {
        return true;
      }
    }
    return false;
  }, [hasValidUserCoords, userCoords, hasValidPickedCoords, pickedCoords, visibleReports]);

  const initialCenter = useMemo<GeoCoordinatePoint>(() => {
    if (selectedPin) return { latitude: selectedPin.latitude, longitude: selectedPin.longitude };
    if (hasValidPickedCoords && pickedCoords) {
      return { latitude: pickedCoords.latitude, longitude: pickedCoords.longitude };
    }
    if (hasValidUserCoords && userCoords) {
      return { latitude: userCoords.latitude, longitude: userCoords.longitude };
    }
    return KATIPUNAN_CENTER;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [center, setCenter] = useState<GeoCoordinatePoint>(initialCenter);
  const hasUserPannedRef = useRef<boolean>(false);
  const lastSelectedIdRef = useRef<string | null>(selectedReportId);

  useEffect(() => {
    if (selectedReportId && selectedReportId !== lastSelectedIdRef.current && selectedPin) {
      lastSelectedIdRef.current = selectedReportId;
      hasUserPannedRef.current = false;
      setCenter({ latitude: selectedPin.latitude, longitude: selectedPin.longitude });
      return;
    }
    if (!selectedReportId) {
      lastSelectedIdRef.current = null;
    }
  }, [selectedReportId, selectedPin]);

  useEffect(() => {
    if (
      !hasUserPannedRef.current &&
      !selectedPin &&
      !hasValidPickedCoords &&
      hasValidUserCoords &&
      userCoords
    ) {
      setCenter({ latitude: userCoords.latitude, longitude: userCoords.longitude });
    }
  }, [hasValidUserCoords, userCoords, selectedPin, hasValidPickedCoords]);

  const centerRef = useRef<GeoCoordinatePoint>(center);
  centerRef.current = center;
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const viewportRef = useRef<{ width: number; height: number }>(viewportSize);
  viewportRef.current = viewportSize;
  const onPickCoordinateRef = useRef(onPickCoordinate);
  onPickCoordinateRef.current = onPickCoordinate;
  const allowUnboundedPanRef = useRef<boolean>(hasPointsOutsideKatipunan);
  allowUnboundedPanRef.current = hasPointsOutsideKatipunan;

  const dragStartCenterRef = useRef<GeoCoordinatePoint>(center);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_evt, gestureState) =>
          Math.abs(gestureState.dx) > 5 || Math.abs(gestureState.dy) > 5,
        onPanResponderGrant: () => {
          dragStartCenterRef.current = centerRef.current;
        },
        onPanResponderMove: (_evt, gestureState) => {
          if (Math.abs(gestureState.dx) > 5 || Math.abs(gestureState.dy) > 5) {
            hasUserPannedRef.current = true;
          }
          const vp = viewportRef.current;
          const nextCenter = viewportXYToLatLng(
            vp.width / 2 - gestureState.dx,
            vp.height / 2 - gestureState.dy,
            dragStartCenterRef.current,
            zoomRef.current,
            vp.width,
            vp.height
          );
          setCenter(
            allowUnboundedPanRef.current
              ? nextCenter
              : clampCenterToBounds(nextCenter, KATIPUNAN_MAX_PAN_BOUNDS)
          );
        },
        onPanResponderRelease: (evt, gestureState) => {
          const movedDist = Math.hypot(gestureState.dx, gestureState.dy);
          if (movedDist <= 6 && onPickCoordinateRef.current) {
            const vp = viewportRef.current;
            const localX = evt.nativeEvent.locationX;
            const localY = evt.nativeEvent.locationY;
            if (
              Number.isFinite(localX) &&
              Number.isFinite(localY) &&
              localX >= 0 &&
              localX <= vp.width &&
              localY >= 0 &&
              localY <= vp.height
            ) {
              const picked = viewportXYToLatLng(
                localX,
                localY,
                centerRef.current,
                zoomRef.current,
                vp.width,
                vp.height
              );
              onPickCoordinateRef.current(picked);
              setSelectedFeatureInfo(
                `PINNED: ${picked.latitude.toFixed(5)}, ${picked.longitude.toFixed(5)}`
              );
            }
          }
        },
      }),
    []
  );

  // Shared 60fps UI-thread dual staggered pulse animation for urgent beacons and civilian live GPS
  const hasAnyPulse = useMemo<boolean>(
    () => hasValidUserCoords || visibleReports.some((pin) => pin.shouldPulse),
    [hasValidUserCoords, visibleReports]
  );

  const pulseProgress = useRef(new Animated.Value(0)).current;
  const beatProgress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!hasAnyPulse) {
      pulseProgress.setValue(0);
      beatProgress.setValue(0);
      return;
    }
    const waveLoopAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseProgress, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: true,
        }),
        Animated.timing(pulseProgress, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    const beatLoopAnim = Animated.sequence([
      Animated.delay(450),
      Animated.loop(
        Animated.sequence([
          Animated.timing(beatProgress, {
            toValue: 1,
            duration: 1800,
            useNativeDriver: true,
          }),
          Animated.timing(beatProgress, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      ),
    ]);
    waveLoopAnim.start();
    beatLoopAnim.start();
    return () => {
      waveLoopAnim.stop();
      beatLoopAnim.stop();
    };
  }, [hasAnyPulse, pulseProgress, beatProgress]);

  const pulseScale = pulseProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 2.35],
  });
  const pulseOpacity = pulseProgress.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [0.9, 0.34, 0],
  });
  const beatScale = beatProgress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0.96, 1.44, 1.08, 1.82, 2.05],
  });
  const beatOpacity = beatProgress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0.95, 0.65, 0.82, 0.38, 0],
  });

  const handleCanvasLayout = (e: LayoutChangeEvent): void => {
    const nextW = Math.round(e.nativeEvent.layout.width);
    const nextH = Math.round(e.nativeEvent.layout.height);
    if (nextW > 0 && nextH > 0) {
      setViewportSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    }
  };

  const project = useCallback(
    (latitude: number, longitude: number) =>
      latLngToViewportXY(
        latitude,
        longitude,
        center,
        zoom,
        viewportSize.width,
        viewportSize.height
      ),
    [center, zoom, viewportSize.width, viewportSize.height]
  );

  const visibleTiles = useMemo(
    () =>
      getVisibleGoogleTiles({
        center,
        zoom,
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
        layerMode: mapLayerMode,
        includeTraffic: showTrafficLayer,
      }),
    [center, zoom, viewportSize.width, viewportSize.height, mapLayerMode, showTrafficLayer]
  );

  const coastalPath = useMemo<string>(() => {
    const pts = COASTAL_REFERENCE_COORDS.map((c) => {
      const p = project(c.latitude, c.longitude);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    });
    return `M ${pts.join(' L ')}`;
  }, [project]);

  const highwayPath = useMemo<string>(() => {
    const pts = HIGHWAY_REFERENCE_COORDS.map((c) => {
      const p = project(c.latitude, c.longitude);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    });
    return `M ${pts.join(' L ')}`;
  }, [project]);

  const basePoint = useMemo(
    () => project(KATIPUNAN_BASE_COORDS.latitude, KATIPUNAN_BASE_COORDS.longitude),
    [project]
  );

  const closestDispatchUnits = useMemo<
    Array<{
      unit: DutyUnit;
      distanceKm: number;
      point: { x: number; y: number };
      isPrimary: boolean;
    }>
  >(() => {
    if (!selectedPin || validDutyUnits.length === 0) return [];
    const eligible = validDutyUnits.filter((u) => u.status !== 'OffDuty');
    const pool = eligible.length > 0 ? eligible : validDutyUnits;

    return pool
      .map((unit) => ({
        unit,
        distanceKm: calculateExactHaversineDistanceKm(
          selectedPin.latitude,
          selectedPin.longitude,
          unit.baseLatitude,
          unit.baseLongitude
        ),
        point: project(unit.baseLatitude, unit.baseLongitude),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 3)
      .map((entry, idx) => ({
        ...entry,
        isPrimary: idx === 0,
      }));
  }, [selectedPin, validDutyUnits, project]);

  const handleZoomIn = (): void => {
    setZoom((prev) => clampZoom(prev + 1, MIN_KATIPUNAN_ZOOM, MAX_KATIPUNAN_ZOOM));
  };

  const handleZoomOut = (): void => {
    setZoom((prev) => clampZoom(prev - 1, MIN_KATIPUNAN_ZOOM, MAX_KATIPUNAN_ZOOM));
  };

  const handleFitAll = (): void => {
    const allCoords: GeoCoordinatePoint[] = [
      KATIPUNAN_BASE_COORDS,
      ...visibleReports.map((r) => ({ latitude: r.latitude, longitude: r.longitude })),
      ...validDutyUnits.map((u) => ({ latitude: u.baseLatitude, longitude: u.baseLongitude })),
      ...validHydrants.map((h) => ({ latitude: h.latitude, longitude: h.longitude })),
      ...validShelters.map((s) => ({ latitude: s.latitude, longitude: s.longitude })),
      ...validFixtures.map((f) => ({ latitude: f.latitude, longitude: f.longitude })),
    ];
    if (hasValidUserCoords && userCoords) {
      allCoords.push({ latitude: userCoords.latitude, longitude: userCoords.longitude });
    }
    if (hasValidPickedCoords && pickedCoords) {
      allCoords.push({ latitude: pickedCoords.latitude, longitude: pickedCoords.longitude });
    }
    const fit = computeFitViewForCoords(
      allCoords,
      viewportSize.width,
      viewportSize.height,
      44,
      MIN_KATIPUNAN_ZOOM,
      MAX_KATIPUNAN_ZOOM
    );
    hasUserPannedRef.current = true;
    setCenter(fit.center);
    setZoom(fit.zoom);
  };

  const handleFocusGps = (): void => {
    hasUserPannedRef.current = false;
    setZoom(16);
    setCenter(
      hasValidUserCoords && userCoords
        ? { latitude: userCoords.latitude, longitude: userCoords.longitude }
        : KATIPUNAN_CENTER
    );
  };

  const handleResetView = (): void => {
    hasUserPannedRef.current = false;
    setZoom(DEFAULT_KATIPUNAN_ZOOM);
    setCenter(KATIPUNAN_CENTER);
  };

  const handleSelectPinFromCanvas = (pin: ProcessedReportPin): void => {
    setSelectedFeatureInfo(`${pin.report.referenceCode}: ${pin.report.title}`);
    if (!suppressBuiltInCallout) {
      setCalloutReportId(pin.report.id);
    }
    onSelectReport?.(pin.report);
  };

  const calloutPin = useMemo<ProcessedReportPin | null>(() => {
    if (suppressBuiltInCallout || !calloutReportId) return null;
    return visibleReports.find((item) => item.report.id === calloutReportId) ?? null;
  }, [suppressBuiltInCallout, calloutReportId, visibleReports]);

  const handlePressSortToggle = (): void => {
    if (onToggleSortAgencyOnly) {
      onToggleSortAgencyOnly();
    } else {
      setLocalSortAgencyOnly((prev) => !prev);
    }
  };

  const handlePressPaleToggle = (): void => {
    if (onTogglePaleNonMedic) {
      onTogglePaleNonMedic();
    } else {
      setLocalPaleNonMedic((prev) => !prev);
    }
  };

  const handlePressLegendToggle = (): void => {
    setShowLegendDrawer((prev) => !prev);
    onToggleLegend?.();
  };

  const isCompactCanvas = resolvedCanvasHeight < 230;
  const userPoint =
    hasValidUserCoords && userCoords ? project(userCoords.latitude, userCoords.longitude) : null;
  const safeUserAccuracy =
    typeof userAccuracyMetersProp === 'number' && Number.isFinite(userAccuracyMetersProp)
      ? userAccuracyMetersProp
      : 24;
  const userAccuracyMeters = Math.max(15, Math.min(safeUserAccuracy, 500));
  const userAccuracyRadiusPx =
    hasValidUserCoords && userCoords
      ? Math.min(
          110,
          Math.max(14, metersToPixelsAtLat(userAccuracyMeters, userCoords.latitude, zoom))
        )
      : 18;
  const selectedPoint = selectedPin ? project(selectedPin.latitude, selectedPin.longitude) : null;
  const pickedPoint =
    hasValidPickedCoords && pickedCoords
      ? project(pickedCoords.latitude, pickedCoords.longitude)
      : null;

  const isPointInViewport = (x: number, y: number, pad: number = 64): boolean =>
    x >= -pad &&
    x <= viewportSize.width + pad &&
    y >= -pad &&
    y <= viewportSize.height + pad;

  return (
    <View
      style={[
        styles.mapShell,
        {
          maxWidth: layout.contentMaxWidth,
          width: '100%',
          alignSelf: 'center',
        },
      ]}
    >
      {/* Top Command Strip: Google Maps Layer Switcher + Optional RHU Medic HUD */}
      <View style={styles.topControlBar}>
        {effectiveHudVisible ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hudRow}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle medic-allowed incidents filter"
              onPress={handlePressSortToggle}
              style={({ pressed }) => [
                styles.hudBtn,
                effectiveSortAgencyOnly && styles.hudBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Filter
                size={13}
                color={effectiveSortAgencyOnly ? COLORS.ivoryCard : COLORS.primaryContainer}
              />
              <Text
                style={[
                  styles.hudBtnText,
                  effectiveSortAgencyOnly && styles.hudBtnTextActive,
                ]}
              >
                {effectiveSortAgencyOnly
                  ? `MEDICS ONLY (${MEDIC_ALLOWED_POINTER_CATEGORIES.length})`
                  : `ALL (${RADAR_POINTER_CATEGORIES.length})`}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle pale non-medic pointers"
              onPress={handlePressPaleToggle}
              style={({ pressed }) => [
                styles.hudBtn,
                effectivePaleNonMedic && styles.hudBtnAmber,
                pressed && styles.pressed,
              ]}
            >
              {effectivePaleNonMedic ? (
                <EyeOff size={13} color="#78350F" />
              ) : (
                <Eye size={13} color={COLORS.primaryContainer} />
              )}
              <Text style={[styles.hudBtnText, effectivePaleNonMedic && styles.hudBtnAmberText]}>
                PALE: {effectivePaleNonMedic ? 'ON' : 'OFF'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle pointer category legend"
              onPress={handlePressLegendToggle}
              style={({ pressed }) => [
                styles.hudBtn,
                showLegendDrawer && styles.hudBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Layers
                size={13}
                color={showLegendDrawer ? COLORS.ivoryCard : COLORS.primaryContainer}
              />
              <Text style={[styles.hudBtnText, showLegendDrawer && styles.hudBtnTextActive]}>
                LEGEND
              </Text>
            </Pressable>
          </ScrollView>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.layerBarRow}
        >
          <View style={styles.layerBarIconWrap}>
            <MapIcon size={14} color={COLORS.primaryContainer} />
          </View>
          {GOOGLE_MAP_LAYER_OPTIONS.map((opt) => {
            const isActive = mapLayerMode === opt.mode;
            return (
              <Pressable
                key={opt.mode}
                accessibilityRole="button"
                accessibilityLabel={`Switch map layer to ${opt.label}`}
                accessibilityState={{ selected: isActive }}
                onPress={() => setMapLayerMode(opt.mode)}
                style={({ pressed }) => [
                  styles.layerBtn,
                  isActive && styles.layerBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.layerBtnText, isActive && styles.layerBtnTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Toggle Google traffic overlay"
            accessibilityState={{ selected: showTrafficLayer }}
            onPress={() => setShowTrafficLayer((prev) => !prev)}
            style={({ pressed }) => [
              styles.layerBtn,
              showTrafficLayer && styles.trafficBtnActive,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.layerBtnText, showTrafficLayer && styles.trafficBtnTextActive]}>
              Traffic
            </Text>
          </Pressable>
        </ScrollView>
      </View>

      {/* Interactive Google Slippy-Tile Map Canvas */}
      <View
        onLayout={handleCanvasLayout}
        style={[styles.canvasBox, { height: resolvedCanvasHeight }]}
      >
        {/* 1. Fallback Cherry Geography Layer (visible before tiles finish loading or offline) */}
        <Svg
          width={viewportSize.width}
          height={viewportSize.height}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Rect
            x={0}
            y={0}
            width={viewportSize.width}
            height={viewportSize.height}
            fill={COLORS.cherryDeep}
          />
          <Path
            d={`${coastalPath} L ${viewportSize.width + 60},0 L -60,0 Z`}
            fill={COLORS.cherrySidebar}
            opacity={0.92}
          />
          {KATIPUNAN_BARANGAY_ZONES.map((zone) => {
            const topLeft = project(zone.maxLat, zone.minLng);
            const bottomRight = project(zone.minLat, zone.maxLng);
            const rectW = Math.max(8, bottomRight.x - topLeft.x);
            const rectH = Math.max(8, bottomRight.y - topLeft.y);
            const zCenter = project(zone.centerLat, zone.centerLng);
            return (
              <G key={`fallback-${zone.barangay}`}>
                <Rect
                  x={topLeft.x}
                  y={topLeft.y}
                  width={rectW}
                  height={rectH}
                  fill={WEB_LAYOUT_COLORS.resqGlassBgSoft}
                  stroke={WEB_LAYOUT_COLORS.resqGlassBorder}
                  strokeWidth={1}
                  rx={3}
                />
                <SvgText
                  x={zCenter.x}
                  y={zCenter.y + 3}
                  fill={COLORS.blushOnCherry}
                  opacity={0.78}
                  fontSize={9}
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {formatZoneLabel(zone.barangay)}
                </SvgText>
              </G>
            );
          })}
          <Path d={coastalPath} fill="none" stroke="#38BDF8" strokeWidth={1.3} opacity={0.45} />
          <Path
            d={highwayPath}
            fill="none"
            stroke="#F4C088"
            strokeWidth={1.6}
            strokeDasharray="5,3"
            opacity={0.5}
          />
        </Svg>

        {/* 2. Live Google Maps Slippy-Tile Grid */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {visibleTiles.map((tile) => (
            <Image
              key={tile.key}
              source={{ uri: tile.url }}
              style={{
                position: 'absolute',
                left: tile.left,
                top: tile.top,
                width: tile.size,
                height: tile.size,
              }}
              resizeMode="cover"
              fadeDuration={100}
            />
          ))}
          {showTrafficLayer
            ? visibleTiles.map((tile) =>
                tile.trafficUrl ? (
                  <Image
                    key={`${tile.key}-traffic`}
                    source={{ uri: tile.trafficUrl }}
                    style={{
                      position: 'absolute',
                      left: tile.left,
                      top: tile.top,
                      width: tile.size,
                      height: tile.size,
                    }}
                    resizeMode="cover"
                    fadeDuration={80}
                  />
                ) : null
              )
            : null}
        </View>

        {/* 3. Touch Pan & Tap-to-Pick Surface (below markers and HUD buttons) */}
        <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers} />

        {/* 4. Tactical Vector Overlay (Base Axis, GPS Accuracy Ring, Proximity Lines) */}
        <Svg
          width={viewportSize.width}
          height={viewportSize.height}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          {/* Municipal Hall Command Axis */}
          {isPointInViewport(basePoint.x, basePoint.y, 40) ? (
            <G>
              <Line
                x1={basePoint.x - 8}
                y1={basePoint.y}
                x2={basePoint.x + 8}
                y2={basePoint.y}
                stroke={COLORS.blushOnCherry}
                strokeWidth={1.3}
                opacity={0.75}
              />
              <Line
                x1={basePoint.x}
                y1={basePoint.y - 8}
                x2={basePoint.x}
                y2={basePoint.y + 8}
                stroke={COLORS.blushOnCherry}
                strokeWidth={1.3}
                opacity={0.75}
              />
              <Circle cx={basePoint.x} cy={basePoint.y} r={3} fill={COLORS.blushOnCherry} />
            </G>
          ) : null}

          {/* User GPS Dashed Accuracy Circle (>= 15m) */}
          {userPoint && isPointInViewport(userPoint.x, userPoint.y, 120) ? (
            <Circle
              cx={userPoint.x}
              cy={userPoint.y}
              r={userAccuracyRadiusPx}
              fill="rgba(16, 185, 129, 0.14)"
              stroke="#0284C7"
              strokeWidth={1.5}
              strokeDasharray="4,4"
            />
          ) : null}

          {/* Selected Incident Proximity Cordon & Dispatch Lines to Closest 3 Duty Units */}
          {selectedPoint && selectedPin ? (
            <G>
              <Circle
                cx={selectedPoint.x}
                cy={selectedPoint.y}
                r={Math.min(
                  70,
                  Math.max(18, metersToPixelsAtLat(200, selectedPin.latitude, zoom))
                )}
                fill="rgba(56, 189, 248, 0.11)"
                stroke="#38BDF8"
                strokeWidth={1.5}
              />
              {closestDispatchUnits[0] ? (
                <Circle
                  cx={selectedPoint.x}
                  cy={selectedPoint.y}
                  r={Math.min(
                    160,
                    Math.max(
                      28,
                      Math.hypot(
                        closestDispatchUnits[0].point.x - selectedPoint.x,
                        closestDispatchUnits[0].point.y - selectedPoint.y
                      )
                    )
                  )}
                  fill="rgba(244, 63, 94, 0.04)"
                  stroke="#F43F5E"
                  strokeWidth={1.2}
                  strokeDasharray="6,6"
                />
              ) : null}
              {closestDispatchUnits.map((entry) => (
                <Line
                  key={`prox-line-${entry.unit.id}`}
                  x1={selectedPoint.x}
                  y1={selectedPoint.y}
                  x2={entry.point.x}
                  y2={entry.point.y}
                  stroke={entry.isPrimary ? '#38BDF8' : COLORS.blushOnCherry}
                  strokeWidth={entry.isPrimary ? 2.8 : 2}
                  strokeDasharray={entry.isPrimary ? '8,6' : '5,5'}
                  opacity={entry.isPrimary ? 0.92 : 0.72}
                />
              ))}
            </G>
          ) : null}
        </Svg>

        {/* 5. Interactive Markers Layer */}
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {/* Shelters / Safe Zones */}
          {validShelters.map((shelter) => {
            const pt = project(shelter.latitude, shelter.longitude);
            if (!isPointInViewport(pt.x, pt.y)) return null;
            return (
              <Pressable
                key={`shelter-${shelter.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Safe zone ${shelter.name}`}
                onPress={() => {
                  setSelectedFeatureInfo(`SAFE ZONE: ${shelter.name}`);
                  onSelectShelter?.(shelter);
                }}
                style={({ pressed }) => [
                  styles.markerTouchBox,
                  { left: pt.x - TOUCH_MIN / 2, top: pt.y - TOUCH_MIN / 2 },
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.shelterBadge}>
                  <ShieldCheck size={14} color="#A7F3D0" />
                </View>
              </Pressable>
            );
          })}

          {/* BFP Hydrants */}
          {validHydrants.map((hydrant) => {
            const pt = project(hydrant.latitude, hydrant.longitude);
            if (!isPointInViewport(pt.x, pt.y)) return null;
            return (
              <Pressable
                key={`hydrant-${hydrant.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Hydrant ${hydrant.fixtureCode}`}
                onPress={() => {
                  setSelectedFeatureInfo(
                    `HYDRANT ${hydrant.fixtureCode}: ${hydrant.title}${
                      typeof hydrant.flowRateGpm === 'number'
                        ? ` (${hydrant.flowRateGpm} GPM)`
                        : ''
                    }`
                  );
                  onSelectHydrant?.(hydrant);
                }}
                style={({ pressed }) => [
                  styles.markerTouchBox,
                  { left: pt.x - TOUCH_MIN / 2, top: pt.y - TOUCH_MIN / 2 },
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.hydrantBadge}>
                  <Droplets size={14} color="#E0F2FE" />
                </View>
              </Pressable>
            );
          })}

          {/* Tactical Fixtures */}
          {validFixtures.map((fixture) => {
            const pt = project(fixture.latitude, fixture.longitude);
            if (!isPointInViewport(pt.x, pt.y)) return null;
            return (
              <Pressable
                key={`fixture-${fixture.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Fixture ${fixture.fixtureCode}`}
                onPress={() => {
                  setSelectedFeatureInfo(`FIXTURE ${fixture.fixtureCode}: ${fixture.title}`);
                  onSelectFixture?.(fixture);
                }}
                style={({ pressed }) => [
                  styles.markerTouchBox,
                  { left: pt.x - TOUCH_MIN / 2, top: pt.y - TOUCH_MIN / 2 },
                  pressed && styles.pressed,
                ]}
              >
                {zoom >= 15 ? (
                  <View style={styles.fixtureCodeTag}>
                    <Text style={styles.fixtureCodeText} numberOfLines={1}>
                      {fixture.fixtureCode}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.fixtureBadge}>
                  <Layers size={13} color="#FDE68A" />
                </View>
              </Pressable>
            );
          })}

          {/* Responder Duty Unit Vehicle Badges (36x36 rounded-square + emerald availability dot) */}
          {validDutyUnits.map((unit) => {
            const pt = project(unit.baseLatitude, unit.baseLongitude);
            if (!isPointInViewport(pt.x, pt.y)) return null;
            const badge: ResponderBadgeVisual = resolveResponderBadgeVisual(
              unit.agency,
              unit.unitName || unit.unitCode,
              unit.status
            );
            return (
              <Pressable
                key={`unit-${unit.id}`}
                accessibilityRole="button"
                accessibilityLabel={badge.ariaLabel}
                onPress={() =>
                  setSelectedFeatureInfo(
                    `UNIT ${unit.unitCode} (${
                      unit.status === 'OnDuty'
                        ? 'On Duty'
                        : unit.status === 'OffDuty'
                          ? 'Off Duty'
                          : unit.status
                    })`
                  )
                }
                style={({ pressed }) => [
                  styles.markerTouchBox,
                  { left: pt.x - TOUCH_MIN / 2, top: pt.y - TOUCH_MIN / 2 },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.unitBadgeCard,
                    {
                      backgroundColor: badge.bgColor || getAgencyColor(unit.agency),
                      borderColor: badge.isAvailable ? '#10B981' : '#F7F1EA',
                    },
                  ]}
                >
                  <SvgMarkupIcon markup={badge.svgPathMarkup} size={18} color="#FFFFFF" />
                  {badge.isAvailable ? <View style={styles.unitAvailabilityDot} /> : null}
                </View>
                <View style={styles.unitCodePill}>
                  <Text style={styles.unitCodeText} numberOfLines={1}>
                    {unit.unitCode}
                  </Text>
                </View>
              </Pressable>
            );
          })}

          {/* Web-Exact Category Incident Pointers */}
          {visibleReports.map((pin) => {
            const pt = project(pin.latitude, pin.longitude);
            if (!isPointInViewport(pt.x, pt.y, 72)) return null;
            const isSelected = selectedReportId === pin.report.id;
            const { beacon } = pin;

            return (
              <Pressable
                key={`report-${pin.report.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${beacon.ariaLabel} ${pin.report.referenceCode}`}
                onPress={() => handleSelectPinFromCanvas(pin)}
                style={({ pressed }) => [
                  styles.incidentTouchBox,
                  {
                    left: pt.x - 28,
                    top: pt.y - 46,
                    opacity: pin.opacity,
                    zIndex: isSelected ? 40 : pin.showNewPill ? 30 : 20,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.pinGraphicBox}>
                  {/* Dual Staggered Pulsing Radar Wave + Beat Rings */}
                  {pin.shouldPulse ? (
                    <>
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.pulseRing,
                          {
                            borderColor: pin.isBlurryWarning ? '#F59E0B' : beacon.bgColor,
                            transform: [{ scale: pulseScale }],
                            opacity: pulseOpacity,
                          },
                        ]}
                      />
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.beatRing,
                          {
                            borderColor: pin.isBlurryWarning ? '#FBBF24' : beacon.ringColor,
                            transform: [{ scale: beatScale }],
                            opacity: beatOpacity,
                          },
                        ]}
                      />
                    </>
                  ) : null}

                  {/* Dashed Warm Ivory Selected Halo Ring */}
                  {isSelected ? (
                    <View
                      pointerEvents="none"
                      style={[
                        styles.selectedHalo,
                        {
                          borderColor: COLORS.ivoryCard,
                          backgroundColor: 'rgba(255, 217, 221, 0.24)',
                        },
                      ]}
                    />
                  ) : null}

                  {/* Status Pill Tags */}
                  {beacon.isWorkingProgress ? (
                    <View
                      style={[
                        styles.pinStatusTag,
                        { backgroundColor: WORKING_PROGRESS_COLOR },
                      ]}
                    >
                      <Text style={styles.pinStatusTagText}>WORKING PROGRESS</Text>
                    </View>
                  ) : pin.isBlurryWarning ? (
                    <View style={[styles.pinStatusTag, { backgroundColor: '#F59E0B' }]}>
                      <Text style={styles.pinBlurryTagText}>BLURRY</Text>
                    </View>
                  ) : pin.showNewPill ? (
                    <View style={styles.pinNewBadge}>
                      <Text style={styles.pinStatusTagText}>NEW</Text>
                    </View>
                  ) : null}

                  {/* Pin Graphic: 44x48 PNG Asset OR 38x38 Vector Circle + Diamond Tail */}
                  {beacon.useAssetPng && beacon.iconImageSource ? (
                    <Image
                      source={beacon.iconImageSource}
                      style={styles.pointerPng}
                      resizeMode="contain"
                    />
                  ) : (
                    <View style={styles.vectorPinWrap}>
                      <View
                        style={[
                          styles.vectorPinCircle,
                          { backgroundColor: beacon.bgColor },
                        ]}
                      >
                        <SvgMarkupIcon markup={beacon.svgPathMarkup} size={18} color="#FFFFFF" />
                      </View>
                      <View
                        style={[
                          styles.vectorPinTail,
                          { backgroundColor: beacon.bgColor },
                        ]}
                      />
                    </View>
                  )}
                </View>

                {isSelected || zoom >= 16 ? (
                  <View style={styles.refCodePill}>
                    <Text style={styles.refCodeText} numberOfLines={1}>
                      {pin.report.referenceCode}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}

          {/* Civilian / Operator Live GPS Beacon */}
          {userPoint && isPointInViewport(userPoint.x, userPoint.y) ? (
            <View
              pointerEvents="none"
              style={[
                styles.liveGpsWrap,
                { left: userPoint.x - 36, top: userPoint.y - 30 },
              ]}
            >
              <View style={styles.liveGpsPill}>
                <Text style={styles.liveGpsPillText}>LIVE GPS</Text>
              </View>
              <View style={styles.liveGpsCoreWrap}>
                <Animated.View
                  style={[
                    styles.liveGpsPulseRing,
                    {
                      transform: [{ scale: pulseScale }],
                      opacity: pulseOpacity,
                    },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.liveGpsBeatRing,
                    {
                      transform: [{ scale: beatScale }],
                      opacity: beatOpacity,
                    },
                  ]}
                />
                <View style={styles.liveGpsDot} />
              </View>
            </View>
          ) : null}

          {/* Tap-Picked Location Pin */}
          {pickedPoint && isPointInViewport(pickedPoint.x, pickedPoint.y) ? (
            <View
              pointerEvents="none"
              style={[
                styles.pickedPinWrap,
                { left: pickedPoint.x - 52, top: pickedPoint.y - 36 },
              ]}
            >
              <View style={styles.pickedPill}>
                <Text style={styles.pickedPillText}>PINNED LOCATION</Text>
              </View>
              <View style={styles.pickedCrosshairBadge}>
                <Crosshair size={16} color="#FFFFFF" />
              </View>
            </View>
          ) : null}
        </View>

        {/* 6. Floating Warm Ivory Map Zoom & Recenter Controls (Top-Right) */}
        <View style={styles.zoomOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom in map"
            onPress={handleZoomIn}
            style={({ pressed }) => [styles.overlayBtn, pressed && styles.pressed]}
          >
            <Plus size={16} color={COLORS.cherry} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom out map"
            onPress={handleZoomOut}
            style={({ pressed }) => [styles.overlayBtn, pressed && styles.pressed]}
          >
            <Minus size={16} color={COLORS.cherry} />
          </Pressable>
          {!isCompactCanvas ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fit all markers"
                onPress={handleFitAll}
                style={({ pressed }) => [styles.overlayPillBtn, pressed && styles.pressed]}
              >
                <Maximize2 size={12} color={COLORS.cherry} />
                <Text style={styles.overlayPillText}>FIT ALL</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Center on GPS"
                onPress={handleFocusGps}
                style={({ pressed }) => [styles.overlayPillBtn, pressed && styles.pressed]}
              >
                <LocateFixed size={12} color={COLORS.cherry} />
                <Text style={styles.overlayPillText}>GPS</Text>
              </Pressable>
              {onToggleEnlarge ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={enlarged ? 'Minimize map' : 'Enlarge map'}
                  onPress={onToggleEnlarge}
                  style={({ pressed }) => [styles.overlayPillBtn, pressed && styles.pressed]}
                >
                  {enlarged ? (
                    <Minimize2 size={12} color={COLORS.cherry} />
                  ) : (
                    <Maximize2 size={12} color={COLORS.cherry} />
                  )}
                  <Text style={styles.overlayPillText}>{enlarged ? 'MIN' : 'MAX'}</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
        </View>

        {/* Compact Bottom-Right Action Row when height < 230dp */}
        {isCompactCanvas ? (
          <View style={styles.compactActionRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fit all markers"
              onPress={handleFitAll}
              style={({ pressed }) => [styles.overlayPillBtn, pressed && styles.pressed]}
            >
              <Text style={styles.overlayPillText}>FIT ALL</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Center on GPS"
              onPress={handleFocusGps}
              style={({ pressed }) => [styles.overlayPillBtn, pressed && styles.pressed]}
            >
              <LocateFixed size={12} color={COLORS.cherry} />
              <Text style={styles.overlayPillText}>GPS</Text>
            </Pressable>
            {onToggleEnlarge ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={enlarged ? 'Minimize map' : 'Enlarge map'}
                onPress={onToggleEnlarge}
                style={({ pressed }) => [styles.overlayBtn, pressed && styles.pressed]}
              >
                {enlarged ? (
                  <Minimize2 size={14} color={COLORS.cherry} />
                ) : (
                  <Maximize2 size={14} color={COLORS.cherry} />
                )}
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Bottom-Left Zoom, Reset & Pick Hint Overlay */}
        <View style={styles.bottomLeftOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset map center and zoom"
            onPress={handleResetView}
            style={({ pressed }) => [styles.overlayBtn, pressed && styles.pressed]}
          >
            <RotateCcw size={14} color={COLORS.cherry} />
          </Pressable>
          <View style={styles.zoomTag}>
            <Text style={styles.zoomTagText}>
              z{Math.round(zoom)} {mapLayerMode.toUpperCase()}
            </Text>
          </View>
          {onPickCoordinate ? (
            <View style={styles.pickHintTag}>
              <Text style={styles.pickHintText}>TAP TO PIN</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Built-in 17 Pointer Categories Legend Drawer (RHU Medic HUD) */}
      {effectiveHudVisible && showLegendDrawer ? (
        <View style={styles.legendDrawer}>
          <View style={styles.legendHeader}>
            <Text style={styles.legendTitle}>
              Pointer Legend ({RADAR_POINTER_CATEGORIES.length})
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close pointer legend"
              onPress={() => setShowLegendDrawer(false)}
              style={({ pressed }) => [styles.legendCloseBtn, pressed && styles.pressed]}
            >
              <X size={16} color={COLORS.primaryContainer} />
            </Pressable>
          </View>

          <ScrollView style={styles.legendScroll} nestedScrollEnabled>
            <Text style={styles.legendSectionMedic}>
              Medic-Allowed ({MEDIC_ALLOWED_POINTER_CATEGORIES.length})
            </Text>
            {MEDIC_ALLOWED_POINTER_CATEGORIES.map((cat) => (
              <View key={cat.code} style={styles.legendItemRow}>
                <View style={styles.legendItemLeft}>
                  <View style={[styles.legendIconCircle, { backgroundColor: cat.color }]}>
                    <SvgMarkupIcon markup={cat.svgPathMarkup} size={12} color="#FFFFFF" />
                  </View>
                  <Text style={styles.legendItemLabel} numberOfLines={1}>
                    {cat.label}
                  </Text>
                </View>
                <View style={styles.legendMedicBadge}>
                  <Text style={styles.legendMedicBadgeText}>MEDIC</Text>
                </View>
              </View>
            ))}

            <Text style={[styles.legendSectionViewOnly, { marginTop: SPACING.sm }]}>
              View-Only ({NON_MEDIC_POINTER_CATEGORIES.length})
            </Text>
            {NON_MEDIC_POINTER_CATEGORIES.map((cat) => (
              <View key={cat.code} style={styles.legendItemRowMuted}>
                <View style={styles.legendItemLeft}>
                  <View style={[styles.legendIconCircle, { backgroundColor: cat.color }]}>
                    <SvgMarkupIcon markup={cat.svgPathMarkup} size={12} color="#FFFFFF" />
                  </View>
                  <Text style={styles.legendItemLabel} numberOfLines={1}>
                    {cat.label}
                  </Text>
                </View>
                <View style={styles.legendViewOnlyBadge}>
                  <Text style={styles.legendViewOnlyBadgeText}>VIEW ONLY</Text>
                </View>
              </View>
            ))}
          </ScrollView>

          <View style={styles.legendFooter}>
            <View
              style={[styles.legendWorkingDot, { backgroundColor: WORKING_PROGRESS_COLOR }]}
            />
            <Text style={styles.legendFooterText}>AMBER = Working Progress</Text>
          </View>
        </View>
      ) : null}

      {/* Telemetry Pills & Interactive Pin Quick-Select Strip */}
      <View style={[styles.footerStrip, { padding: layout.fluidGap }]}>
        {(!hideResponderRadarExtras || validHydrants.length > 0) ? (
          <View style={[styles.pillRow, { gap: layout.fluidGap * 0.6 }]}>
            {!hideResponderRadarExtras ? (
              <>
                <StatusPill label={`${visibleReports.length} PINS`} tone="info" />
                <StatusPill
                  label={
                    hasValidUserCoords
                      ? isCivilianViewer
                        ? 'YOUR LIVE GPS'
                        : 'GPS LOCKED'
                      : 'SECTOR BASE'
                  }
                  tone={hasValidUserCoords ? 'success' : 'neutral'}
                />
                {validDutyUnits.length > 0 ? (
                  <StatusPill label={`${validDutyUnits.length} UNITS`} tone="warning" />
                ) : null}
              </>
            ) : null}
            {validHydrants.length > 0 ? (
              <StatusPill label={`${validHydrants.length} HYDRANTS`} tone="info" />
            ) : null}
            {!hideResponderRadarExtras ? (
              <>
                {validFixtures.length > 0 ? (
                  <StatusPill label={`${validFixtures.length} FIXTURES`} tone="warning" />
                ) : null}
                {validShelters.length > 0 ? (
                  <StatusPill label={`${validShelters.length} SHELTERS`} tone="success" />
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}

        {selectedFeatureInfo ? (
          <View style={styles.selectedReadout}>
            <Crosshair size={13} color={COLORS.primary} />
            <Text style={[styles.selectedReadoutText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
              {selectedFeatureInfo}
            </Text>
          </View>
        ) : null}

        {visibleReports.length > 0 ||
        (!hideResponderRadarExtras && validFixtures.length > 0) ||
        (Boolean(onSelectHydrant) && validHydrants.length > 0) ||
        (!hideResponderRadarExtras && Boolean(onSelectShelter) && validShelters.length > 0) ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.quickSelectRow, { gap: layout.fluidGap * 0.6 }]}
          >
            {visibleReports.map((pin) => {
              const isSelected = selectedReportId === pin.report.id;
              return (
                <Pressable
                  key={`strip-${pin.report.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${pin.report.referenceCode}`}
                  onPress={() => {
                    hasUserPannedRef.current = false;
                    setCenter({ latitude: pin.latitude, longitude: pin.longitude });
                    handleSelectPinFromCanvas(pin);
                  }}
                  style={({ pressed }) => [
                    styles.quickPinBtn,
                    { opacity: pin.opacity },
                    isSelected && styles.quickPinBtnSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <MapPin size={14} color={isSelected ? COLORS.onPrimary : pin.color} />
                  <Text
                    style={[
                      styles.quickPinCode,
                      { fontSize: layout.fluidXs },
                      isSelected && styles.quickPinCodeSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {pin.report.referenceCode}
                  </Text>
                </Pressable>
              );
            })}
            {!hideResponderRadarExtras
              ? validFixtures.map((fixture) => (
                  <Pressable
                    key={`strip-fixture-${fixture.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Select fixture ${fixture.fixtureCode}`}
                    onPress={() => {
                      hasUserPannedRef.current = true;
                      setCenter({ latitude: fixture.latitude, longitude: fixture.longitude });
                      setSelectedFeatureInfo(`FIXTURE ${fixture.fixtureCode}: ${fixture.title}`);
                      onSelectFixture?.(fixture);
                    }}
                    style={({ pressed }) => [
                      styles.quickPinBtn,
                      styles.quickFixtureBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Layers size={14} color={COLORS.warning} />
                    <Text style={[styles.quickPinCode, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                      {fixture.fixtureCode}
                    </Text>
                  </Pressable>
                ))
              : null}
            {onSelectHydrant
              ? validHydrants.slice(0, 8).map((hydrant) => (
                  <Pressable
                    key={`strip-hydrant-cb-${hydrant.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Select hydrant ${hydrant.fixtureCode}`}
                    onPress={() => {
                      hasUserPannedRef.current = true;
                      setCenter({ latitude: hydrant.latitude, longitude: hydrant.longitude });
                      setSelectedFeatureInfo(`HYDRANT ${hydrant.fixtureCode}: ${hydrant.title}`);
                      onSelectHydrant(hydrant);
                    }}
                    style={({ pressed }) => [styles.quickPinBtn, pressed && styles.pressed]}
                  >
                    <Droplets size={14} color={COLORS.agencyRhuLight} />
                    <Text
                      style={[styles.quickPinCode, { fontSize: layout.fluidXs }]}
                      numberOfLines={1}
                    >
                      {hydrant.fixtureCode}
                    </Text>
                  </Pressable>
                ))
              : null}
            {!hideResponderRadarExtras && onSelectShelter
              ? validShelters.slice(0, 8).map((shelter) => (
                  <Pressable
                    key={`strip-shelter-cb-${shelter.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Select shelter ${shelter.name}`}
                    onPress={() => {
                      hasUserPannedRef.current = true;
                      setCenter({ latitude: shelter.latitude, longitude: shelter.longitude });
                      setSelectedFeatureInfo(`SAFE ZONE: ${shelter.name}`);
                      onSelectShelter(shelter);
                    }}
                    style={({ pressed }) => [styles.quickPinBtn, pressed && styles.pressed]}
                  >
                    <ShieldCheck size={14} color={COLORS.success} />
                    <Text
                      style={[styles.quickPinCode, { fontSize: layout.fluidXs }]}
                      numberOfLines={1}
                    >
                      {shelter.name}
                    </Text>
                  </Pressable>
                ))
              : null}
          </ScrollView>
        ) : !hideResponderRadarExtras && validShelters.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.quickSelectRow, { gap: layout.fluidGap * 0.6 }]}
          >
            {validShelters.slice(0, 8).map((shelter) => (
              <Pressable
                key={`strip-shelter-${shelter.id}`}
                accessibilityRole="button"
                onPress={() => {
                  hasUserPannedRef.current = true;
                  setCenter({ latitude: shelter.latitude, longitude: shelter.longitude });
                  setSelectedFeatureInfo(`SAFE ZONE: ${shelter.name}`);
                  onSelectShelter?.(shelter);
                }}
                style={({ pressed }) => [styles.quickPinBtn, pressed && styles.pressed]}
              >
                <ShieldCheck size={14} color={COLORS.success} />
                <Text style={[styles.quickPinCode, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                  {shelter.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : validHydrants.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.quickSelectRow, { gap: layout.fluidGap * 0.6 }]}
          >
            {validHydrants.slice(0, 8).map((hydrant) => (
              <Pressable
                key={`strip-hydrant-${hydrant.id}`}
                accessibilityRole="button"
                onPress={() => {
                  hasUserPannedRef.current = true;
                  setCenter({ latitude: hydrant.latitude, longitude: hydrant.longitude });
                  setSelectedFeatureInfo(`HYDRANT ${hydrant.fixtureCode}: ${hydrant.title}`);
                  onSelectHydrant?.(hydrant);
                }}
                style={({ pressed }) => [styles.quickPinBtn, pressed && styles.pressed]}
              >
                <Droplets size={14} color={COLORS.agencyRhuLight} />
                <Text style={[styles.quickPinCode, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                  {hydrant.fixtureCode}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <View style={styles.emptyStrip}>
            <Shield size={13} color={COLORS.textMutedOnDark} />
            <Text style={[styles.emptyStripText, { fontSize: layout.fluidXs }]}>
              No matching map pins
            </Text>
          </View>
        )}
      </View>

      {/* Built-In Floating Warm Ivory Pin Callout Modal (Web SatelliteCommandMap Parity) */}
      <Modal
        visible={Boolean(calloutPin)}
        transparent
        animationType="fade"
        onRequestClose={() => setCalloutReportId(null)}
      >
        <View style={styles.calloutBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss incident pin details"
            style={StyleSheet.absoluteFill}
            onPress={() => setCalloutReportId(null)}
          />
          {calloutPin
            ? (() => {
                const rep = calloutPin.report;
                const { pointerMeta, beacon } = calloutPin;
                const headerAccentColor = beacon.isWorkingProgress
                  ? WORKING_PROGRESS_COLOR
                  : pointerMeta.color;
                const severityLabel = normalizeIncidentSeverity(
                  rep.severity || pointerMeta.severityLevel
                );
                const severityHex = resolveSeverityColorHex(
                  rep.severity || pointerMeta.severityLevel
                );
                const plusCode = isValidGeoCoords(calloutPin.latitude, calloutPin.longitude)
                  ? encodePlusCode(calloutPin.latitude, calloutPin.longitude, 11) || 'UNRESOLVED'
                  : 'UNRESOLVED';
                const exchangeInfo = isValidGeoCoords(calloutPin.latitude, calloutPin.longitude)
                  ? exchangePlusCodeToLandmarkPurok(plusCode, {
                      latitude: calloutPin.latitude,
                      longitude: calloutPin.longitude,
                    })
                  : null;
                const resolvedAddress = resolveDisplayLocationLabel(
                  rep.locationLabel,
                  calloutPin.latitude,
                  calloutPin.longitude
                );
                const involvedAgencies = resolveIncidentInvolvedAgencies({
                  visibilityScope: rep.visibilityScope,
                  recommendedAgencyUnit: rep.recommendedAgencyUnit,
                  category: rep.category,
                  title: rep.title,
                  description: rep.note,
                  severity: rep.severity,
                  pointerIconType: rep.pointerIconType,
                  allocatedUnitCode: rep.allocatedUnitCode,
                  dispatchedUnits: rep.dispatchedUnits,
                });
                const contactPhone = rep.reporterContactNumber?.trim() || '';
                const situationPreview =
                  rep.claudeSituationSummary?.trim() || rep.note?.trim() || '';
                const hazardsPreview = rep.claudeVisibleHazards?.trim() || '';

                return (
                  <View
                    style={[
                      styles.calloutCard,
                      { maxWidth: Math.min(440, Math.max(300, layout.width - 28)) },
                    ]}
                  >
                    {/* Warm Beige Header (#E9D9D0) */}
                    <View style={styles.calloutHeader}>
                      <View style={styles.calloutHeaderLeft}>
                        <View
                          style={[
                            styles.calloutCategoryIconCircle,
                            { backgroundColor: headerAccentColor },
                          ]}
                        >
                          <SvgMarkupIcon
                            markup={beacon.svgPathMarkup}
                            size={16}
                            color="#FFFFFF"
                          />
                        </View>
                        <View style={styles.calloutHeaderTitleCol}>
                          <View style={styles.calloutMetaChipRow}>
                            <View style={styles.calloutRefChip}>
                              <Text style={styles.calloutRefChipText}>
                                {rep.referenceCode}
                              </Text>
                            </View>
                            {beacon.isWorkingProgress ? (
                              <View
                                style={[
                                  styles.calloutTagChip,
                                  { backgroundColor: WORKING_PROGRESS_COLOR, borderColor: '#FCD34D' },
                                ]}
                              >
                                <Text style={styles.calloutTagChipLightText}>
                                  WORKING PROGRESS
                                </Text>
                              </View>
                            ) : !isCivilianViewer && pointerMeta.code !== 'NON_INCIDENT' ? (
                              <View
                                style={[
                                  styles.calloutTagChip,
                                  pointerMeta.isMedicAllowed
                                    ? styles.calloutMedicChip
                                    : styles.calloutViewOnlyChip,
                                ]}
                              >
                                <Text
                                  style={
                                    pointerMeta.isMedicAllowed
                                      ? styles.calloutMedicChipText
                                      : styles.calloutViewOnlyChipText
                                  }
                                >
                                  {pointerMeta.isMedicAllowed ? 'MEDIC ALLOWED' : 'VIEW-ONLY'}
                                </Text>
                              </View>
                            ) : null}
                            {involvedAgencies.length === 3 ? (
                              <View
                                style={[
                                  styles.calloutTagChip,
                                  {
                                    backgroundColor: AGENCY_BRAND_COLORS.LDRRMO,
                                    borderColor: AGENCY_BRAND_COLORS.LDRRMO,
                                  },
                                ]}
                              >
                                <Text style={styles.calloutTagChipLightText}>
                                  ALL RESPONDERS
                                </Text>
                              </View>
                            ) : (
                              involvedAgencies.map((ag) => (
                                <View
                                  key={`callout-ag-${ag}`}
                                  style={[
                                    styles.calloutTagChip,
                                    {
                                      backgroundColor: AGENCY_BRAND_COLORS[ag],
                                      borderColor: AGENCY_BRAND_COLORS[ag],
                                    },
                                  ]}
                                >
                                  <Text style={styles.calloutTagChipLightText}>
                                    {ag === 'RHU' ? 'MEDIC' : ag}
                                  </Text>
                                </View>
                              ))
                            )}
                          </View>
                          <Text
                            style={[styles.calloutCategoryLabel, { fontSize: layout.fluidBase }]}
                            numberOfLines={2}
                          >
                            {pointerMeta.label}
                          </Text>
                        </View>
                      </View>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Close pointer details"
                        onPress={() => setCalloutReportId(null)}
                        style={({ pressed }) => [
                          styles.calloutCloseBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <X size={18} color={COLORS.cherry} />
                      </Pressable>
                    </View>

                    {/* Scrollable Warm Ivory Body */}
                    <ScrollView
                      style={styles.calloutBodyScroll}
                      contentContainerStyle={styles.calloutBodyContent}
                      showsVerticalScrollIndicator={false}
                    >
                      {/* Incident Summary + Severity Pill */}
                      <View style={styles.calloutSummaryBox}>
                        <View style={styles.calloutSummaryTop}>
                          <Text
                            style={[styles.calloutIncidentTitle, { fontSize: layout.fluidSm }]}
                            numberOfLines={2}
                          >
                            {rep.title || pointerMeta.shortLabel}
                          </Text>
                          <View
                            style={[
                              styles.calloutSeverityPill,
                              {
                                backgroundColor: beacon.isWorkingProgress
                                  ? WORKING_PROGRESS_COLOR
                                  : severityHex,
                              },
                            ]}
                          >
                            <Text style={styles.calloutSeverityPillText}>
                              {beacon.isWorkingProgress
                                ? 'WORKING PROGRESS'
                                : severityLabel.toUpperCase()}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.calloutTimestampRow}>
                          <Clock size={12} color={COLORS.ivorySubtleInk} />
                          <Text style={styles.calloutTimestampText} numberOfLines={1}>
                            {`${rep.status} · ${formatSafeDateTime(rep.createdAt, 'Live Incident')}`}
                          </Text>
                        </View>
                      </View>

                      {/* EXACT COORDS */}
                      <View style={styles.calloutInfoWell}>
                        <View style={styles.calloutWellLabelRow}>
                          <Navigation size={12} color={COLORS.successDark} />
                          <Text style={styles.calloutWellLabel}>EXACT COORDS</Text>
                        </View>
                        <Text style={styles.calloutCoordsValue}>
                          {`${calloutPin.latitude.toFixed(6)}, ${calloutPin.longitude.toFixed(6)}`}
                        </Text>
                      </View>

                      {/* PLUS CODE ADDRESS with Landmark / Purok Exchange */}
                      <View style={styles.calloutInfoWell}>
                        <View style={styles.calloutWellHeaderSplit}>
                          <View style={styles.calloutWellLabelRow}>
                            <MapPin size={12} color={COLORS.cherry} />
                            <Text style={styles.calloutWellLabel}>PLUS CODE ADDRESS</Text>
                          </View>
                          {!isCivilianViewer ? (
                            <View style={styles.calloutAgencyChip}>
                              <Text style={styles.calloutAgencyChipText}>
                                {pointerMeta.agency}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.calloutAddressPrimary}>{resolvedAddress}</Text>
                        <Text style={styles.calloutPlusCodeSub}>
                          {exchangeInfo?.valid
                            ? `${exchangeInfo.shortPlusCode || plusCode}${
                                exchangeInfo.landmarkOrPurok
                                  ? ` · ${exchangeInfo.landmarkOrPurok}`
                                  : ''
                              }${exchangeInfo.barangay ? ` (${exchangeInfo.barangay})` : ''}`
                            : plusCode}
                        </Text>
                      </View>

                      {/* Optional Contact No. (Strictly hidden for Civilian viewers) */}
                      {!isCivilianViewer ? (
                        <View style={styles.calloutContactWell}>
                          <View style={styles.calloutWellLabelRow}>
                            <Phone size={12} color={COLORS.cherry} />
                            <Text style={styles.calloutWellLabel}>Contact No.</Text>
                          </View>
                          {contactPhone ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Call reporter ${contactPhone}`}
                              onPress={() => void openPhoneDialerSafely(contactPhone)}
                              style={({ pressed }) => [
                                styles.calloutPhoneBtn,
                                pressed && styles.pressed,
                              ]}
                            >
                              <Text style={styles.calloutPhoneLink}>{contactPhone}</Text>
                            </Pressable>
                          ) : (
                            <Text style={styles.calloutMutedMono}>Not provided</Text>
                          )}
                        </View>
                      ) : null}

                      {/* Working Progress Card */}
                      {beacon.isWorkingProgress ? (
                        <View style={styles.calloutWorkingBox}>
                          <View style={styles.calloutWellHeaderSplit}>
                            <View
                              style={[
                                styles.calloutSeverityPill,
                                { backgroundColor: WORKING_PROGRESS_COLOR },
                              ]}
                            >
                              <Text style={styles.calloutSeverityPillText}>
                                WORKING PROGRESS
                              </Text>
                            </View>
                            {rep.closureApprovalMode ? (
                              <Text style={styles.calloutWorkingMode}>
                                {rep.closureApprovalMode}
                              </Text>
                            ) : null}
                          </View>
                          {rep.closureSummary ? (
                            <Text style={styles.calloutWorkingText}>{rep.closureSummary}</Text>
                          ) : null}
                        </View>
                      ) : null}

                      {/* Situation / Hazards Preview */}
                      {situationPreview || hazardsPreview ? (
                        <View style={styles.calloutSituationBox}>
                          <View style={styles.calloutWellLabelRow}>
                            <Sparkles size={12} color={COLORS.cherry} />
                            <Text style={styles.calloutWellLabel}>SITUATION & HAZARDS</Text>
                          </View>
                          {situationPreview ? (
                            <Text style={styles.calloutSituationText}>
                              <Text style={styles.calloutSituationKey}>Situation: </Text>
                              {situationPreview}
                            </Text>
                          ) : null}
                          {hazardsPreview ? (
                            <Text style={styles.calloutSituationText}>
                              <Text style={styles.calloutSituationKey}>Hazards: </Text>
                              {hazardsPreview}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}

                      {/* Non-Incident Notice */}
                      {beacon.isNonIncident ? (
                        <View style={styles.calloutNonIncidentBox}>
                          <AlertTriangle size={14} color={COLORS.warningDark} />
                          <Text style={styles.calloutNonIncidentText}>
                            Not an Incident — Selfie / Non-Emergency
                          </Text>
                        </View>
                      ) : null}

                      {!isCivilianViewer &&
                      pointerFilter?.viewerAgency === 'RHU' &&
                      !pointerMeta.isMedicAllowed ? (
                        <View style={styles.calloutNonIncidentBox}>
                          <Lock size={14} color={COLORS.warningDark} />
                          <Text style={styles.calloutNonIncidentText}>
                            {`NON-MEDIC // ${pointerMeta.agency}`}
                          </Text>
                        </View>
                      ) : null}
                    </ScrollView>

                    {/* Footer Action Bar */}
                    <View style={styles.calloutFooter}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Center map on incident pin"
                        onPress={() => {
                          hasUserPannedRef.current = false;
                          setCenter({
                            latitude: calloutPin.latitude,
                            longitude: calloutPin.longitude,
                          });
                          setZoom((prev) => Math.max(prev, 16));
                          onSelectReport?.(rep);
                          setCalloutReportId(null);
                        }}
                        style={({ pressed }) => [
                          styles.calloutPrimaryBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Crosshair size={15} color={COLORS.ivoryCard} />
                        <Text style={styles.calloutPrimaryBtnText}>CENTER & INSPECT</Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Close incident callout"
                        onPress={() => setCalloutReportId(null)}
                        style={({ pressed }) => [
                          styles.calloutSecondaryBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.calloutSecondaryBtnText}>CLOSE</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })()
            : null}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  mapShell: {
    width: '100%',
    borderRadius: RADII.lg,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.resqBeige,
    backgroundColor: COLORS.cherryDeep,
  },
  topControlBar: {
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 1,
    borderBottomColor: WEB_LAYOUT_COLORS.resqBeige,
    paddingHorizontal: SPACING.xs + 2,
    paddingVertical: SPACING.xs,
    gap: SPACING.xs,
  },
  hudRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  hudBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  hudBtnActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherry,
  },
  hudBtnAmber: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
  },
  hudBtnText: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  hudBtnTextActive: {
    color: COLORS.ivoryCard,
  },
  hudBtnAmberText: {
    color: '#78350F',
  },
  layerBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  layerBarIconWrap: {
    width: 30,
    height: TOUCH_MIN,
    borderRadius: RADII.sm,
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layerBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layerBtnActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherry,
  },
  layerBtnText: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  layerBtnTextActive: {
    color: COLORS.ivoryCard,
  },
  trafficBtnActive: {
    backgroundColor: '#D97706',
    borderColor: '#F59E0B',
  },
  trafficBtnTextActive: {
    color: '#FFFFFF',
  },
  canvasBox: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: COLORS.cherryDeep,
  },
  markerTouchBox: {
    position: 'absolute',
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  shelterBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#065F46',
    borderWidth: 2,
    borderColor: '#34D399',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hydrantBadge: {
    width: 26,
    height: 26,
    borderRadius: 9999,
    backgroundColor: '#0284C7',
    borderWidth: 2,
    borderColor: '#7DD3FC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fixtureBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: COLORS.cherry,
    borderWidth: 2,
    borderColor: '#FBBF24',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fixtureCodeTag: {
    position: 'absolute',
    top: -10,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 9999,
    backgroundColor: COLORS.cherrySidebar,
    borderWidth: 1,
    borderColor: '#FBBF24',
  },
  fixtureCodeText: {
    fontSize: 8,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#FDE68A',
  },
  unitBadgeCard: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  unitAvailabilityDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 10,
    height: 10,
    borderRadius: 9999,
    backgroundColor: RESPONDED_GREEN_COLOR,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryCard,
  },
  unitCodePill: {
    marginTop: 2,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  unitCodeText: {
    fontSize: 8,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.ivoryCard,
  },
  incidentTouchBox: {
    position: 'absolute',
    minWidth: 56,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'flex-start',
    overflow: 'visible',
  },
  pinGraphicBox: {
    position: 'relative',
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'flex-start',
    overflow: 'visible',
  },
  pulseRing: {
    position: 'absolute',
    top: 0,
    left: 3,
    width: 38,
    height: 38,
    borderRadius: 9999,
    borderWidth: 2,
  },
  beatRing: {
    position: 'absolute',
    top: 0,
    left: 3,
    width: 38,
    height: 38,
    borderRadius: 9999,
    borderWidth: 2,
  },
  selectedHalo: {
    position: 'absolute',
    top: -4,
    left: -1,
    width: 46,
    height: 46,
    borderRadius: 9999,
    borderWidth: 2.5,
    borderStyle: 'dashed',
  },
  pinStatusTag: {
    position: 'absolute',
    top: -14,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 9999,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryCard,
    zIndex: 6,
  },
  pinNewBadge: {
    position: 'absolute',
    top: -9,
    right: -8,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 9999,
    backgroundColor: '#DC2626',
    borderWidth: 1.5,
    borderColor: COLORS.ivoryCard,
    zIndex: 6,
  },
  pinStatusTagText: {
    fontSize: 7.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  pinBlurryTagText: {
    fontSize: 7.5,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: '#2B010E',
    letterSpacing: 0.4,
  },
  pointerPng: {
    width: 44,
    height: 48,
  },
  vectorPinWrap: {
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  vectorPinCircle: {
    width: 38,
    height: 38,
    borderRadius: 9999,
    borderWidth: 2.5,
    borderColor: COLORS.ivoryCard,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  vectorPinTail: {
    width: 10,
    height: 10,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: COLORS.ivoryCard,
    transform: [{ rotate: '45deg' }],
    marginTop: -6,
    zIndex: 1,
  },
  refCodePill: {
    marginTop: 2,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  refCodeText: {
    fontSize: 8.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.ivoryCard,
  },
  liveGpsWrap: {
    position: 'absolute',
    width: 72,
    alignItems: 'center',
    zIndex: 35,
  },
  liveGpsPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 9999,
    backgroundColor: '#0284C7',
    borderWidth: 1.5,
    borderColor: COLORS.ivoryCard,
    marginBottom: 3,
  },
  liveGpsPillText: {
    fontSize: 8,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  liveGpsCoreWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveGpsPulseRing: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 9999,
    borderWidth: 2,
    borderColor: '#0284C7',
    backgroundColor: 'rgba(16, 185, 129, 0.22)',
  },
  liveGpsBeatRing: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 9999,
    borderWidth: 2,
    borderColor: '#10B981',
  },
  liveGpsDot: {
    width: 16,
    height: 16,
    borderRadius: 9999,
    backgroundColor: '#0284C7',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  pickedPinWrap: {
    position: 'absolute',
    width: 104,
    alignItems: 'center',
    zIndex: 38,
  },
  pickedPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 9999,
    backgroundColor: '#D97706',
    borderWidth: 1.5,
    borderColor: '#F7F1EA',
    marginBottom: 2,
  },
  pickedPillText: {
    fontSize: 8,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  pickedCrosshairBadge: {
    width: 28,
    height: 28,
    borderRadius: 9999,
    backgroundColor: '#D97706',
    borderWidth: 2,
    borderColor: '#F7F1EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomOverlay: {
    position: 'absolute',
    top: SPACING.xs + 2,
    right: SPACING.xs + 2,
    gap: 4,
    alignItems: 'flex-end',
    zIndex: 50,
  },
  compactActionRow: {
    position: 'absolute',
    bottom: SPACING.xs + 2,
    right: SPACING.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    zIndex: 50,
  },
  overlayBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(247, 241, 234, 0.95)',
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.resqBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayPillBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(247, 241, 234, 0.95)',
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.resqBeige,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  overlayPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.cherry,
    letterSpacing: 0.4,
  },
  bottomLeftOverlay: {
    position: 'absolute',
    bottom: SPACING.xs + 2,
    left: SPACING.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    zIndex: 50,
  },
  zoomTag: {
    minHeight: 28,
    paddingHorizontal: 8,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(247, 241, 234, 0.95)',
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.resqBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomTagText: {
    fontSize: 10.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  pickHintTag: {
    minHeight: 28,
    paddingHorizontal: 8,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(217, 119, 6, 0.92)',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickHintText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#FFFFFF',
  },
  legendDrawer: {
    backgroundColor: COLORS.ivoryCard,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm + 2,
    gap: SPACING.xs,
  },
  legendHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingBottom: SPACING.xs,
  },
  legendTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: COLORS.primaryContainer,
  },
  legendCloseBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendScroll: {
    maxHeight: 220,
  },
  legendSectionMedic: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#047857',
    marginBottom: 4,
  },
  legendSectionViewOnly: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#92400E',
    marginBottom: 4,
  },
  legendItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 4,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  legendItemRowMuted: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 4,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryCream,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    opacity: 0.9,
  },
  legendItemLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendItemLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  legendMedicBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#D1FAE5',
    borderWidth: 1,
    borderColor: '#6EE7B7',
  },
  legendMedicBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#065F46',
  },
  legendViewOnlyBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: COLORS.ivoryBeige,
  },
  legendViewOnlyBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.primaryContainer,
  },
  legendFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.ivoryBeige,
    paddingTop: SPACING.xs,
  },
  legendWorkingDot: {
    width: 12,
    height: 12,
    borderRadius: 9999,
  },
  legendFooterText: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#92400E',
  },
  footerStrip: {
    backgroundColor: COLORS.surfaceLowest,
    borderTopWidth: 1,
    borderTopColor: COLORS.surfaceHighest,
    gap: SPACING.xs,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  selectedReadout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.xs,
  },
  selectedReadoutText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '700',
    color: COLORS.textOnDark,
  },
  quickSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  quickPinBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceContainer,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickPinBtnSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  quickFixtureBtn: {
    backgroundColor: COLORS.cherryDeep,
    borderColor: COLORS.warning,
  },
  quickPinCode: {
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.textOnDark,
    maxWidth: 150,
  },
  quickPinCodeSelected: {
    color: COLORS.onPrimary,
  },
  emptyStrip: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.xs,
  },
  emptyStripText: {
    flex: 1,
    minWidth: 0,
    color: COLORS.textMutedOnDark,
  },
  pressed: {
    opacity: 0.78,
  },
  calloutBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(64, 0, 20, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  calloutCard: {
    width: '100%',
    maxHeight: '86%',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 2,
    borderColor: COLORS.cherry,
    overflow: 'hidden',
  },
  calloutHeader: {
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    borderBottomWidth: 1,
    borderBottomColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  calloutHeaderLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  calloutCategoryIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 9999,
    borderWidth: 2,
    borderColor: COLORS.ivoryCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutHeaderTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  calloutMetaChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  calloutRefChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
  },
  calloutRefChipText: {
    fontSize: 10.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  calloutTagChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  calloutTagChipLightText: {
    fontSize: 9.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#FFFFFF',
  },
  calloutMedicChip: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  calloutMedicChipText: {
    fontSize: 9.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#065F46',
  },
  calloutViewOnlyChip: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  calloutViewOnlyChipText: {
    fontSize: 9.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#78350F',
  },
  calloutCategoryLabel: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  calloutCloseBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutBodyScroll: {
    flexShrink: 1,
  },
  calloutBodyContent: {
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  calloutSummaryBox: {
    backgroundColor: WEB_LAYOUT_COLORS.resqCream,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    padding: SPACING.sm + 2,
    gap: 6,
  },
  calloutSummaryTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  calloutIncidentTitle: {
    flex: 1,
    minWidth: 0,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  calloutSeverityPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  calloutSeverityPillText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#FFFFFF',
  },
  calloutTimestampRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  calloutTimestampText: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  calloutInfoWell: {
    backgroundColor: 'rgba(233, 217, 208, 0.65)',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  calloutWellHeaderSplit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  calloutWellLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  calloutWellLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
    letterSpacing: 0.4,
  },
  calloutCoordsValue: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.successDark,
  },
  calloutAddressPrimary: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.ivoryInk,
    lineHeight: 17,
  },
  calloutPlusCodeSub: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  calloutAgencyChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
  },
  calloutAgencyChipText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  calloutContactWell: {
    backgroundColor: 'rgba(233, 217, 208, 0.65)',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  calloutPhoneBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.xs,
    justifyContent: 'center',
  },
  calloutPhoneLink: {
    fontSize: 12.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
    textDecorationLine: 'underline',
  },
  calloutMutedMono: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  calloutWorkingBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#FCD34D',
    padding: SPACING.sm + 2,
    gap: 5,
  },
  calloutWorkingMode: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#78350F',
  },
  calloutWorkingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#451A03',
    lineHeight: 17,
  },
  calloutSituationBox: {
    backgroundColor: WEB_LAYOUT_COLORS.resqCream,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  calloutSituationText: {
    fontSize: 12,
    color: COLORS.ivoryInk,
    lineHeight: 17,
  },
  calloutSituationKey: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  calloutNonIncidentBox: {
    backgroundColor: '#FEF3C7',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#F59E0B',
    padding: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  calloutNonIncidentText: {
    fontSize: 11.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: '#78350F',
  },
  calloutFooter: {
    backgroundColor: WEB_LAYOUT_COLORS.resqBeige,
    borderTopWidth: 1,
    borderTopColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    padding: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  calloutPrimaryBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cherry,
    borderWidth: 1,
    borderColor: COLORS.mutedCherry,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  calloutPrimaryBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
    letterSpacing: 0.4,
  },
  calloutSecondaryBtn: {
    minWidth: 88,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  calloutSecondaryBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.cherry,
  },
});

export default MapViewPanel;
