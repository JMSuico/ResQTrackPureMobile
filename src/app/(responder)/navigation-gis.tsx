// [Layer: App/Responder]
// navigation-gis.tsx -- Stitch Tab 2: Turn-by-Turn Telemetry HUD, Interactive SVG Tactical MapViewPanel, Hydrants (FIRE), Milestones.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as Haptics from 'expo-haptics';
import {
  AlertOctagon,
  AlertTriangle,
  Ambulance,
  Bike,
  Biohazard,
  BriefcaseMedical,
  CarFront,
  CheckCircle2,
  Clock,
  Compass,
  Cpu,
  Crosshair,
  Droplets,
  Eye,
  EyeOff,
  FileCheck2,
  Filter,
  Flame,
  HeartHandshake,
  HeartPulse,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  Phone,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldPlus,
  Signal,
  Skull,
  Sparkles,
  Stethoscope,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/components/ui/TacticalHeader';
import { ClayCard } from '@/components/ui/ClayCard';
import { MapViewPanel, type HydrantItem } from '@/components/ui/MapViewPanel';
import { StatusPill } from '@/components/ui/StatusPill';
import { ClosureEvidenceModal } from '@/components/Tactical/ClosureEvidenceModal';
import { PoliceBlotterModal } from '@/components/Tactical/PoliceBlotterModal';
import { useSession } from '@/hooks/useSession';
import { useGpsLocation } from '@/hooks/useGpsLocation';
import { useResponderActions } from '@/hooks/useResponderActions';
import { useToasts } from '@/hooks/useToasts';
import {
  getAgencyReports,
  getIncidentFixtures,
  sendNonIncidentWarning,
} from '@/api/reportsApi';
import {
  getDispatchRequests,
  getDutyRoster,
  getNearbyHydrants,
  updateDispatchRequestStatus,
} from '@/api/responderOpsApi';
import {
  KATIPUNAN_BASE_COORDS,
  KATIPUNAN_LANDMARKS,
  calculateBearing,
  calculateDynamicEtaMinutes,
  calculateHaversineDistanceKm,
  isValidGeoCoords,
  type LandmarkReference,
} from '@/shared-domain/mapAccuracy';
import {
  exchangePlusCodeToLandmarkPurok,
  resolveDisplayLocationLabel,
} from '@/shared-domain/addressResolver';
import { encodePlusCode } from '@/shared-domain/plusCode';
import {
  MEDIC_ALLOWED_POINTER_CATEGORIES,
  RADAR_POINTER_CATEGORIES,
  formatCountdownMmSs,
  getRemainingCloseSeconds,
  isIncidentVisibleToViewer,
  resolvePointerCategory,
} from '@/shared-domain/radarPointerCategories';
import {
  classifyDispatchAgency,
  isTerminalDispatchStatus,
  resolveFieldAgencyFromText,
} from '@/shared-domain/dispatchStateHelpers';
import {
  buildSameOriginImageSource,
  openPhoneDialerSafely,
  resolveAgency,
} from '@/shared-domain/uiSecurityHelpers';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/theme/tokens';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/theme/responsive';
import type {
  DispatchRequestRecord,
  DutyUnit,
  IncidentFixtureItem,
  ReportItem,
} from '@/types/contracts';

type AgencyCode = 'RHU' | 'FIRE' | 'PNP';

type InspectedPin =
  | { kind: 'INCIDENT'; report: ReportItem }
  | { kind: 'HYDRANT'; hydrant: HydrantItem }
  | { kind: 'FIXTURE'; fixture: IncidentFixtureItem }
  | { kind: 'SHELTER'; shelter: LandmarkReference };

interface PointerPrefs {
  paleNonAgencyEnabled: boolean;
  hideNonAgencyOnSort: boolean;
}

const POINTER_PREFS_KEY = 'resqtrack_responder_pointer_prefs';

const DEFAULT_POINTER_PREFS: PointerPrefs = {
  paleNonAgencyEnabled: true,
  hideNonAgencyOnSort: false,
};

const resolveRemoteImageUri = (
  rawPath: string | null | undefined,
  baseUrl: string
): string | null => {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) return null;
  if (/^(data:|file:|content:|https?:\/\/)/i.test(trimmed)) {
    return trimmed;
  }
  if (!baseUrl) return null;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${baseUrl}${normalized}`;
};

const extractCalloutTelemetry = (
  report: ReportItem
): { ipAddress: string | null; imagePath: string | null } => {
  const raw: Record<string, unknown> = { ...report };
  const ipAddress =
    typeof raw.submittedIpAddress === 'string' && raw.submittedIpAddress.trim()
      ? raw.submittedIpAddress.trim()
      : typeof raw.ipAddress === 'string' && raw.ipAddress.trim()
        ? raw.ipAddress.trim()
        : null;
  const imagePath =
    report.imageCapturePath?.trim() ||
    (typeof raw.imageUrl === 'string' && raw.imageUrl.trim() ? raw.imageUrl.trim() : null);
  return { ipAddress, imagePath };
};

const computeBearingDegrees = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const lat1Rad = (lat1 * Math.PI) / 180;
  const lat2Rad = (lat2 * Math.PI) / 180;
  const dLonRad = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLonRad) * Math.cos(lat2Rad);
  const x =
    Math.cos(lat1Rad) * Math.sin(lat2Rad) -
    Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLonRad);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return Math.round((deg + 360) % 360);
};

const renderLegendIcon = (iconName: string, color: string): React.ReactElement => {
  switch (iconName) {
    case 'Truck':
      return <Truck size={14} color={color} />;
    case 'Bike':
      return <Bike size={14} color={color} />;
    case 'CarFront':
      return <CarFront size={14} color={color} />;
    case 'ShieldAlert':
      return <ShieldAlert size={14} color={color} />;
    case 'KeyRound':
      return <KeyRound size={14} color={color} />;
    case 'ShieldCheck':
      return <ShieldCheck size={14} color={color} />;
    case 'AlertOctagon':
      return <AlertOctagon size={14} color={color} />;
    case 'Crosshair':
      return <Crosshair size={14} color={color} />;
    case 'Biohazard':
      return <Biohazard size={14} color={color} />;
    case 'HeartHandshake':
      return <HeartHandshake size={14} color={color} />;
    case 'BriefcaseMedical':
      return <BriefcaseMedical size={14} color={color} />;
    case 'Ambulance':
      return <Ambulance size={14} color={color} />;
    case 'HeartPulse':
      return <HeartPulse size={14} color={color} />;
    case 'Stethoscope':
      return <Stethoscope size={14} color={color} />;
    case 'Skull':
      return <Skull size={14} color={color} />;
    case 'ShieldPlus':
      return <ShieldPlus size={14} color={color} />;
    case 'Flame':
      return <Flame size={14} color={color} />;
    default:
      return <User size={14} color={color} />;
  }
};

export const ResponderNavigationGisScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const params = useLocalSearchParams<{ reportId?: string; dispatchId?: string }>();
  const { session, token, serverUrl } = useSession();
  const { coords, signalQuality, refreshLocation } = useGpsLocation();
  const { showToast } = useToasts();
  const { loadUnitColleagues, submitClosureEvidenceAction, filePoliceBlotterAction } =
    useResponderActions();

  const agency = resolveAgency(session?.unit);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [dutyUnits, setDutyUnits] = useState<DutyUnit[]>([]);
  const [dispatchRequests, setDispatchRequests] = useState<DispatchRequestRecord[]>([]);
  const [hydrants, setHydrants] = useState<HydrantItem[]>([]);
  const [fixtures, setFixtures] = useState<IncidentFixtureItem[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(
    params.reportId || null
  );
  const [pointerPrefs, setPointerPrefs] = useState<PointerPrefs>(DEFAULT_POINTER_PREFS);
  const [sortAgencyOnly, setSortAgencyOnly] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMarkingArrived, setIsMarkingArrived] = useState<boolean>(false);
  const [legendOpen, setLegendOpen] = useState<boolean>(false);
  const [inspectedPin, setInspectedPin] = useState<InspectedPin | null>(null);
  const [closureTarget, setClosureTarget] = useState<ReportItem | null>(null);
  const [blotterOpen, setBlotterOpen] = useState<boolean>(false);
  const [blotterTargetReport, setBlotterTargetReport] = useState<ReportItem | null>(null);
  const [isSendingWarning, setIsSendingWarning] = useState<boolean>(false);
  const [countdownTick, setCountdownTick] = useState<number>(0);

  const persistPointerPrefs = useCallback(async (next: PointerPrefs): Promise<void> => {
    try {
      await SecureStore.setItemAsync(POINTER_PREFS_KEY, JSON.stringify(next));
    } catch {
      // Ignore SecureStore persistence failures on unsupported hosts.
    }
  }, []);

  const handleToggleSortAgencyOnly = useCallback((): void => {
    setSortAgencyOnly((prev) => {
      const nextVal = !prev;
      setPointerPrefs((curr) => {
        const updated = { ...curr, hideNonAgencyOnSort: nextVal };
        void persistPointerPrefs(updated);
        return updated;
      });
      return nextVal;
    });
  }, [persistPointerPrefs]);

  const handleTogglePaleNonMedic = useCallback((): void => {
    setPointerPrefs((curr) => {
      const updated = { ...curr, paleNonAgencyEnabled: !curr.paleNonAgencyEnabled };
      void persistPointerPrefs(updated);
      return updated;
    });
  }, [persistPointerPrefs]);

  const loadPointerPreferences = useCallback(async (): Promise<void> => {
    try {
      const raw = await SecureStore.getItemAsync(POINTER_PREFS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PointerPrefs>;
      const nextPrefs: PointerPrefs = {
        paleNonAgencyEnabled:
          typeof parsed.paleNonAgencyEnabled === 'boolean'
            ? parsed.paleNonAgencyEnabled
            : true,
        hideNonAgencyOnSort:
          typeof parsed.hideNonAgencyOnSort === 'boolean'
            ? parsed.hideNonAgencyOnSort
            : false,
      };
      setPointerPrefs(nextPrefs);
      setSortAgencyOnly(nextPrefs.hideNonAgencyOnSort);
    } catch {
      // Keep default visibility preferences when SecureStore is unavailable.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadPointerPreferences();
    }, [loadPointerPreferences])
  );

  const loadGisTelemetry = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [reportsResult, dispatchesResult, hydrantsResult, rosterResult, fixturesResult] =
        await Promise.allSettled([
          getAgencyReports(agency),
          getDispatchRequests(),
          agency === 'FIRE' ? getNearbyHydrants() : Promise.resolve<HydrantItem[]>([]),
          getDutyRoster(agency),
          getIncidentFixtures(),
        ]);

      const reportsOk = reportsResult.status === 'fulfilled';
      const dispatchesOk = dispatchesResult.status === 'fulfilled';

      if (!reportsOk && !dispatchesOk) {
        const reason =
          reportsResult.status === 'rejected' && reportsResult.reason instanceof Error
            ? reportsResult.reason.message
            : 'Unable to load GIS map telemetry.';
        setLoadError(reason);
        showToast(reason, 'error');
        return;
      }

      const rawReports = reportsOk && Array.isArray(reportsResult.value) ? reportsResult.value : [];
      const nonTerminalReports = rawReports.filter((r) => {
        const st = (r.status || '').trim().toLowerCase();
        return st !== 'resolved' && st !== 'closed' && st !== 'rejected';
      });

      setReports(nonTerminalReports);
      setDispatchRequests(
        dispatchesOk && Array.isArray(dispatchesResult.value) ? dispatchesResult.value : []
      );
      setHydrants(
        hydrantsResult.status === 'fulfilled' && Array.isArray(hydrantsResult.value)
          ? hydrantsResult.value
          : []
      );
      setDutyUnits(
        rosterResult.status === 'fulfilled' && Array.isArray(rosterResult.value)
          ? rosterResult.value
          : []
      );
      setFixtures(
        fixturesResult.status === 'fulfilled' && Array.isArray(fixturesResult.value)
          ? fixturesResult.value
          : []
      );

      if (!selectedReportId && nonTerminalReports.length > 0) {
        const agencyMatched = nonTerminalReports.find((r) =>
          isIncidentVisibleToViewer(
            {
              id: r.id,
              category: r.category,
              title: r.title,
              description: r.note,
              severity: r.severity,
              pointerIconType: r.pointerIconType,
              visibilityScope: r.visibilityScope,
              recommendedAgencyUnit: r.recommendedAgencyUnit,
              dispatchedUnits: r.dispatchedUnits,
            },
            agency
          )
        );
        setSelectedReportId((agencyMatched ?? nonTerminalReports[0]).id);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load GIS map telemetry.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  }, [agency, showToast, selectedReportId]);

  useEffect(() => {
    if (params.reportId) {
      setSelectedReportId(params.reportId);
    }
  }, [params.reportId]);

  useEffect(() => {
    void loadGisTelemetry();
  }, [loadGisTelemetry]);

  useEffect(() => {
    if (inspectedPin?.kind !== 'INCIDENT') return;
    const interval = setInterval(() => {
      setCountdownTick((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [inspectedPin?.kind]);

  const scopedSwitchableReports = useMemo<ReportItem[]>(() => {
    const matchesAgency = (r: ReportItem): boolean =>
      isIncidentVisibleToViewer(
        {
          id: r.id,
          category: r.category,
          title: r.title,
          description: r.note,
          severity: r.severity,
          pointerIconType: r.pointerIconType,
          visibilityScope: r.visibilityScope,
          recommendedAgencyUnit: r.recommendedAgencyUnit,
          dispatchedUnits: r.dispatchedUnits,
        },
        agency
      );

    if (sortAgencyOnly) {
      return reports.filter(matchesAgency);
    }
    return [...reports].sort((a, b) => Number(matchesAgency(b)) - Number(matchesAgency(a)));
  }, [reports, agency, sortAgencyOnly]);

  const activeIncident = useMemo<ReportItem | null>(() => {
    if (scopedSwitchableReports.length === 0) return null;
    if (selectedReportId) {
      return (
        scopedSwitchableReports.find((r) => r.id === selectedReportId) ??
        scopedSwitchableReports[0]
      );
    }
    return scopedSwitchableReports[0];
  }, [scopedSwitchableReports, selectedReportId]);

  const activeDispatch = useMemo<DispatchRequestRecord | null>(() => {
    const activeOrders = dispatchRequests.filter(
      (d) => !isTerminalDispatchStatus(d.status) && classifyDispatchAgency(d) === agency
    );
    if (params.dispatchId) {
      const byId = activeOrders.find((d) => d.id === params.dispatchId);
      if (byId) return byId;
    }
    if (activeIncident) {
      return (
        activeOrders.find(
          (d) =>
            d.incidentId === activeIncident.id ||
            (Boolean(activeIncident.referenceCode) && d.requestCode === activeIncident.referenceCode)
        ) ?? null
      );
    }
    return activeOrders[0] ?? null;
  }, [dispatchRequests, params.dispatchId, activeIncident, agency]);

  const targetLat =
    activeIncident?.currentLatitude ??
    activeIncident?.latitude ??
    activeDispatch?.latitude ??
    KATIPUNAN_BASE_COORDS.latitude;
  const targetLng =
    activeIncident?.currentLongitude ??
    activeIncident?.longitude ??
    activeDispatch?.longitude ??
    KATIPUNAN_BASE_COORDS.longitude;

  const hasTarget =
    Boolean(activeIncident || activeDispatch) &&
    isValidGeoCoords(coords.latitude, coords.longitude) &&
    isValidGeoCoords(targetLat, targetLng);
  const distanceKm = hasTarget
    ? calculateHaversineDistanceKm(coords.latitude, coords.longitude, targetLat, targetLng)
    : 0;
  const etaMinutes = hasTarget ? calculateDynamicEtaMinutes(distanceKm) : 0;
  const bearingSector = hasTarget
    ? calculateBearing(coords.latitude, coords.longitude, targetLat, targetLng)
    : 'N';
  const bearingDegrees = hasTarget
    ? computeBearingDegrees(coords.latitude, coords.longitude, targetLat, targetLng)
    : 0;
  const mapHeight = Math.round(
    Math.min(460, Math.max(230, layout.height * (layout.isLandscape ? 0.4 : 0.34)))
  );

  const handleSendNonIncidentWarning = async (report: ReportItem): Promise<void> => {
    if (isSendingWarning) return;
    setIsSendingWarning(true);
    try {
      const meta = resolvePointerCategory({
        category: report.category,
        title: report.title,
        description: report.note,
        severity: report.severity,
        pointerIconType: report.pointerIconType,
      });
      const res = await sendNonIncidentWarning({
        reason: `Field ${agency} inspection flagged ${report.referenceCode} as non-incident scene.`,
        imageSummary: meta.shortLabel,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      showToast(res.message || 'Non-Incident warning sent to Command & reporter.', 'warning');
      setInspectedPin(null);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to send non-incident warning.',
        'error'
      );
    } finally {
      setIsSendingWarning(false);
    }
  };

  const handleArrivedOnScene = async (): Promise<void> => {
    if (isMarkingArrived) return;
    setIsMarkingArrived(true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try {
      const dispatchStatusUpper = (activeDispatch?.status || '').trim().toUpperCase();
      const canMarkResponded =
        Boolean(activeDispatch) &&
        dispatchStatusUpper !== 'RESPONDED' &&
        (activeDispatch?.direction === 'ADMIN_ORDER' || dispatchStatusUpper !== 'PENDING');

      if (activeDispatch && canMarkResponded) {
        await updateDispatchRequestStatus(activeDispatch.id, 'RESPONDED');
        showToast('Arrival logged: RESPONDED on scene.', 'success');
      } else {
        showToast('On-scene arrival logged locally. Opening Triage.', 'info');
      }
      router.push({
        pathname: '/(responder)/triage',
        params: { reportId: activeIncident?.id ?? '' },
      });
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to log arrival.',
        'error'
      );
    } finally {
      setIsMarkingArrived(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title="NAV / GIS RADAR"
        subtitle={`${agency} LIVE ROUTING`}
        rightElement={
          <View style={styles.headerRightRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle category legend drawer"
              onPress={() => setLegendOpen((prev) => !prev)}
              style={({ pressed }) => [
                styles.legendToggleBtn,
                legendOpen && styles.legendToggleBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Layers size={15} color={legendOpen ? COLORS.onPrimary : COLORS.textOnDark} />
              <Text
                style={[
                  styles.legendToggleText,
                  legendOpen && styles.legendToggleTextActive,
                ]}
              >
                LEGEND
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh GPS and GIS telemetry"
              onPress={() => {
                void refreshLocation();
                void loadGisTelemetry();
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <RefreshCw size={18} color={COLORS.textOnDark} />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.contentWrap,
          buildFluidContainerStyle(layout),
          { paddingBottom: SPACING.xl },
        ]}
      >
        {loadError ? (
          <View style={styles.errorBanner}>
            <AlertTriangle size={16} color={COLORS.error} />
            <Text style={[styles.errorBannerText, { fontSize: layout.fluidXs }]}>
              {loadError}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void loadGisTelemetry()}
              style={({ pressed }) => [styles.retryPill, pressed && styles.pressed]}
            >
              <Text style={styles.retryPillText}>RETRY</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Ivory Turn-by-Turn / Target Telemetry HUD */}
        <ClayCard style={styles.hudCard}>
          <View style={styles.hudTopRow}>
            <View style={styles.hudTargetText}>
              <Text style={[styles.hudEyebrow, { fontSize: layout.fluidXs }]}>
                {activeIncident?.referenceCode || activeDispatch?.requestCode || 'KATIPUNAN SECTOR'}
              </Text>
              <Text
                style={[styles.hudTitle, { fontSize: layout.fluidTitle }]}
                numberOfLines={1}
              >
                {activeIncident?.title || activeDispatch?.title || 'No target selected'}
              </Text>
            </View>
            <StatusPill
              label={signalQuality.toUpperCase()}
              tone={
                signalQuality === 'excellent' || signalQuality === 'good'
                  ? 'success'
                  : 'warning'
              }
              surface="light"
            />
          </View>

          {activeIncident ? (
            <View style={styles.hudQuickInspectRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Inspect active pin details"
                onPress={() => setInspectedPin({ kind: 'INCIDENT', report: activeIncident })}
                style={({ pressed }) => [styles.inspectPinBtn, pressed && styles.pressed]}
              >
                <Crosshair size={14} color={COLORS.ivoryCard} />
                <Text style={[styles.inspectPinBtnText, { fontSize: layout.fluidXs }]}>
                  INSPECT PIN CALLOUT
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.locationLine}>
            <MapPin size={14} color={COLORS.surfaceHigh} />
            <Text
              style={[styles.locationText, { fontSize: layout.fluidSm }]}
              numberOfLines={1}
            >
              {activeIncident?.locationLabel ||
                activeDispatch?.locationLabel ||
                'Katipunan, Zamboanga del Norte'}
            </Text>
          </View>

          <View style={styles.hudMetricsRow}>
            <View
              style={[
                styles.metricCell,
                layout.isCompactPhone && styles.metricCellCompact,
              ]}
            >
              <Text style={[styles.metricLabel, { fontSize: layout.fluidXs }]}>
                DISTANCE
              </Text>
              <Text style={[styles.metricValue, { fontSize: layout.fluidSm }]}>
                {hasTarget ? `${distanceKm.toFixed(2)} km` : '--'}
              </Text>
            </View>
            <View
              style={[
                styles.metricCell,
                layout.isCompactPhone && styles.metricCellCompact,
              ]}
            >
              <Text style={[styles.metricLabel, { fontSize: layout.fluidXs }]}>
                ETA
              </Text>
              <Text style={[styles.metricValue, { fontSize: layout.fluidSm }]}>
                {hasTarget ? `${etaMinutes} min` : '--'}
              </Text>
            </View>
            <View
              style={[
                styles.metricCell,
                layout.isCompactPhone && styles.metricCellCompact,
              ]}
            >
              <Text style={[styles.metricLabel, { fontSize: layout.fluidXs }]}>
                BEARING
              </Text>
              <View style={styles.bearingValueRow}>
                <Compass size={13} color={COLORS.surfaceHigh} />
                <Text style={[styles.metricValue, { fontSize: layout.fluidSm }]}>
                  {hasTarget ? `${bearingSector} ${bearingDegrees}°` : '--'}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.metricCell,
                layout.isCompactPhone && styles.metricCellCompact,
              ]}
            >
              <Text style={[styles.metricLabel, { fontSize: layout.fluidXs }]}>
                SIGNAL
              </Text>
              <View style={styles.bearingValueRow}>
                <Signal size={13} color={COLORS.successDark} />
                <Text style={[styles.metricValue, { fontSize: layout.fluidSm }]}>
                  {coords.accuracy !== null ? `±${Math.round(coords.accuracy)}m` : '--'}
                </Text>
              </View>
            </View>
          </View>

          {agency === 'FIRE' ? (
            <View style={styles.hydrantBadge}>
              <Droplets size={14} color={COLORS.agencyFire} />
              <Text style={[styles.hydrantText, { fontSize: layout.fluidXs }]}>
                BFP Hydrants Indexed: {hydrants.filter((h) => h.isActive !== false).length} active fixtures
              </Text>
            </View>
          ) : null}

          {agency === 'RHU' ? (
            <View style={styles.pointerFilterRow}>
              <Text style={[styles.pointerFilterLabel, { fontSize: layout.fluidXs }]}>
                MEDIC HUD
              </Text>
              <View style={styles.pointerFilterChips}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toggle all categories vs medics only"
                  onPress={handleToggleSortAgencyOnly}
                  style={({ pressed }) => [
                    styles.pointerChip,
                    sortAgencyOnly && styles.pointerChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Filter
                    size={12}
                    color={sortAgencyOnly ? COLORS.ivoryCard : COLORS.ivoryInk}
                  />
                  <Text
                    style={[
                      styles.pointerChipText,
                      sortAgencyOnly && styles.pointerChipTextActive,
                    ]}
                  >
                    {sortAgencyOnly
                      ? `MEDICS ONLY (${MEDIC_ALLOWED_POINTER_CATEGORIES.length})`
                      : `ALL (${RADAR_POINTER_CATEGORIES.length})`}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toggle pale non-medic pointers"
                  onPress={handleTogglePaleNonMedic}
                  style={({ pressed }) => [
                    styles.pointerChip,
                    pointerPrefs.paleNonAgencyEnabled && styles.paleChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  {pointerPrefs.paleNonAgencyEnabled ? (
                    <EyeOff size={12} color={COLORS.warningDark} />
                  ) : (
                    <Eye size={12} color={COLORS.ivoryInk} />
                  )}
                  <Text
                    style={[
                      styles.pointerChipText,
                      pointerPrefs.paleNonAgencyEnabled && styles.paleChipTextActive,
                    ]}
                  >
                    PALE: {pointerPrefs.paleNonAgencyEnabled ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open pointer legend"
                  onPress={() => setLegendOpen((prev) => !prev)}
                  style={({ pressed }) => [
                    styles.pointerChip,
                    legendOpen && styles.pointerChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Layers
                    size={12}
                    color={legendOpen ? COLORS.ivoryCard : COLORS.ivoryInk}
                  />
                  <Text
                    style={[
                      styles.pointerChipText,
                      legendOpen && styles.pointerChipTextActive,
                    ]}
                  >
                    LEGEND
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.pointerFilterRow}>
              <View style={styles.scopeLabelCol}>
                <Text style={[styles.pointerFilterLabel, { fontSize: layout.fluidXs }]}>
                  {agency === 'PNP' ? 'PNP SCOPE' : 'FIRE SCOPE'}
                </Text>
                <Text style={styles.scopeSubLabel}>
                  {agency === 'PNP' ? 'Police Scope' : 'Fire Scope'}
                </Text>
              </View>
              <View style={styles.pointerFilterChips}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Show all radar pointers"
                  onPress={() => {
                    if (sortAgencyOnly) handleToggleSortAgencyOnly();
                  }}
                  style={({ pressed }) => [
                    styles.pointerChip,
                    !sortAgencyOnly && styles.pointerChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.pointerChipText,
                      !sortAgencyOnly && styles.pointerChipTextActive,
                    ]}
                  >
                    ALL
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Show ${agency} only radar pointers`}
                  onPress={() => {
                    if (!sortAgencyOnly) handleToggleSortAgencyOnly();
                  }}
                  style={({ pressed }) => [
                    styles.pointerChip,
                    sortAgencyOnly && styles.pointerChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.pointerChipText,
                      sortAgencyOnly && styles.pointerChipTextActive,
                    ]}
                  >
                    {agency === 'PNP' ? 'PNP ONLY' : 'FIRE ONLY'}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </ClayCard>

        {/* Target Switcher Strip */}
        {scopedSwitchableReports.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.switcherBar}
            contentContainerStyle={styles.switcherContent}
          >
            {scopedSwitchableReports.map((rep) => {
              const active = activeIncident?.id === rep.id;
              return (
                <Pressable
                  key={rep.id}
                  accessibilityRole="button"
                  onPress={() => setSelectedReportId(rep.id)}
                  style={({ pressed }) => [
                    styles.targetChip,
                    { maxWidth: Math.min(260, Math.round(layout.width * 0.65)) },
                    active && styles.targetChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.targetChipText,
                      { fontSize: layout.fluidXs },
                      active && styles.targetChipTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {rep.referenceCode} - {rep.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Category Legend Drawer (17 Canonical Radar Categories) */}
        {legendOpen ? (
          <ClayCard variant="dark" style={styles.legendDrawer}>
            <View style={styles.legendHeader}>
              <View style={styles.legendTitleWrap}>
                <Layers size={15} color={COLORS.primary} />
                <Text style={[styles.legendTitle, { fontSize: layout.fluidSm }]}>
                  Pointer Legend ({RADAR_POINTER_CATEGORIES.length})
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close category legend"
                onPress={() => setLegendOpen(false)}
                style={({ pressed }) => [styles.legendCloseBtn, pressed && styles.pressed]}
              >
                <X size={16} color={COLORS.textOnDark} />
              </Pressable>
            </View>
            <View style={styles.legendGrid}>
              {RADAR_POINTER_CATEGORIES.map((cat) => (
                <View
                  key={cat.code}
                  style={[
                    styles.legendItem,
                    layout.isCompactPhone && styles.legendItemFull,
                  ]}
                >
                  <View style={[styles.legendColorChip, { backgroundColor: cat.color }]}>
                    {renderLegendIcon(cat.iconName, COLORS.onError)}
                  </View>
                  <View style={styles.legendItemTextWrap}>
                    <Text style={[styles.legendItemTitle, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                      {cat.index}. {cat.shortLabel}
                    </Text>
                    <Text style={styles.legendItemMeta} numberOfLines={1}>
                      {cat.agency} · {cat.isMedicAllowed ? 'Medic' : 'Non-Medic'}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </ClayCard>
        ) : null}

        {/* Interactive SVG Tactical Map Panel */}
        <View style={styles.mapContainer}>
          {isLoading && reports.length === 0 ? (
            <View style={[styles.mapLoader, { minHeight: mapHeight }]}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={[styles.mapLoaderText, { fontSize: layout.fluidSm }]}>
                Loading GIS map...
              </Text>
            </View>
          ) : (
            <MapViewPanel
              reports={reports}
              userCoords={{
                latitude: coords.latitude,
                longitude: coords.longitude,
              }}
              userAccuracyMeters={coords.accuracy ?? 24}
              dutyUnits={dutyUnits}
              hydrants={agency === 'FIRE' ? hydrants : []}
              shelters={KATIPUNAN_LANDMARKS}
              fixtures={fixtures}
              pointerFilter={{
                viewerAgency: agency,
                paleNonAgencyEnabled: pointerPrefs.paleNonAgencyEnabled,
                hideNonAgencyOnSort: pointerPrefs.hideNonAgencyOnSort,
                sortAgencyOnly,
              }}
              selectedReportId={activeIncident?.id ?? null}
              onSelectReport={(report) => {
                setSelectedReportId(report.id);
                setInspectedPin({ kind: 'INCIDENT', report });
              }}
              onSelectHydrant={(hydrant) => setInspectedPin({ kind: 'HYDRANT', hydrant })}
              onSelectFixture={(fixture) => setInspectedPin({ kind: 'FIXTURE', fixture })}
              onSelectShelter={(shelter) => setInspectedPin({ kind: 'SHELTER', shelter })}
              height={mapHeight}
              suppressBuiltInCallout={true}
            />
          )}
        </View>

        {/* Bottom Milestone Dock */}
        <View
          style={[
            styles.milestoneDock,
            layout.isCompactPhone && styles.compactColumn,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            disabled={isMarkingArrived}
            onPress={() => void handleArrivedOnScene()}
            style={({ pressed }) => [
              styles.arrivedBtn,
              layout.isCompactPhone && styles.compactFullWidth,
              pressed && styles.pressed,
            ]}
          >
            <CheckCircle2 size={17} color={COLORS.ivoryCard} />
            <Text style={[styles.arrivedBtnText, { fontSize: layout.fluidXs }]}>
              {isMarkingArrived ? 'LOGGING...' : 'ARRIVED ON SCENE'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/(responder)/triage',
                params: { reportId: activeIncident?.id ?? '' },
              })
            }
            style={({ pressed }) => [
              styles.triageBtn,
              layout.isCompactPhone && styles.compactFullWidth,
              pressed && styles.pressed,
            ]}
          >
            <HeartPulse size={17} color={COLORS.ivoryInk} />
            <Text style={[styles.triageBtnText, { fontSize: layout.fluidXs }]}>
              OPEN TRIAGE
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(responder)/duty-roster')}
            style={({ pressed }) => [
              styles.rosterBtn,
              layout.isCompactPhone && styles.compactFullWidth,
              pressed && styles.pressed,
            ]}
          >
            <Users size={17} color={COLORS.textOnDark} />
            <Text style={[styles.rosterBtnText, { fontSize: layout.fluidXs }]}>
              Responders
            </Text>
          </Pressable>
        </View>
      </ScrollView>
      {/* Centered Pin Callout Card / Modal */}
      <Modal
        visible={Boolean(inspectedPin)}
        transparent
        animationType="fade"
        onRequestClose={() => setInspectedPin(null)}
      >
        <View style={styles.calloutBackdrop}>
          <View
            style={[
              styles.calloutCard,
              {
                maxWidth: Math.min(layout.contentMaxWidth, 520),
                width: '100%',
              },
            ]}
          >
            <View style={styles.calloutHeader}>
              <View style={styles.calloutHeaderTextWrap}>
                <Text style={[styles.calloutEyebrow, { fontSize: layout.fluidXs }]}>
                  {inspectedPin?.kind === 'INCIDENT'
                    ? `INCIDENT PIN · ${inspectedPin.report.referenceCode}`
                    : inspectedPin?.kind === 'HYDRANT'
                      ? `BFP HYDRANT · ${inspectedPin.hydrant.fixtureCode}`
                      : inspectedPin?.kind === 'FIXTURE'
                        ? `TACTICAL FIXTURE · ${inspectedPin.fixture.fixtureCode}`
                        : 'KATIPUNAN SAFE ZONE'}
                </Text>
                <Text style={[styles.calloutTitle, { fontSize: layout.fluidTitle }]} numberOfLines={2}>
                  {inspectedPin?.kind === 'INCIDENT'
                    ? inspectedPin.report.title
                    : inspectedPin?.kind === 'HYDRANT'
                      ? inspectedPin.hydrant.title
                      : inspectedPin?.kind === 'FIXTURE'
                        ? inspectedPin.fixture.title
                        : inspectedPin?.shelter.name ?? ''}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close pin callout"
                onPress={() => setInspectedPin(null)}
                style={({ pressed }) => [styles.calloutCloseBtn, pressed && styles.pressed]}
              >
                <X size={18} color={COLORS.ivoryInk} />
              </Pressable>
            </View>

            <ScrollView style={styles.calloutBodyScroll} contentContainerStyle={styles.calloutBodyContent}>
              {inspectedPin?.kind === 'INCIDENT' ? (() => {
                const rep = inspectedPin.report;
                const lat = rep.currentLatitude ?? rep.latitude;
                const lng = rep.currentLongitude ?? rep.longitude;
                const plusCode = isValidGeoCoords(lat, lng) ? encodePlusCode(lat, lng, 11) : 'UNRESOLVED';
                const exchangeInfo = isValidGeoCoords(lat, lng)
                  ? exchangePlusCodeToLandmarkPurok(plusCode, { latitude: lat, longitude: lng })
                  : null;
                const resolvedAddress = resolveDisplayLocationLabel(rep.locationLabel, lat, lng);
                const calloutTelemetry = extractCalloutTelemetry(rep);
                const rawImagePath = calloutTelemetry.imagePath
                  ? calloutTelemetry.imagePath.startsWith('/') ||
                    /^https?:\/\//i.test(calloutTelemetry.imagePath) ||
                    /^data:/i.test(calloutTelemetry.imagePath)
                    ? calloutTelemetry.imagePath
                    : `/api/reports/${encodeURIComponent(rep.id)}/image`
                  : `/api/reports/${encodeURIComponent(rep.id)}/image`;
                const previewImageUri = resolveRemoteImageUri(rawImagePath, serverUrl);
                const contactPhone = rep.reporterContactNumber?.trim() || '';
                const meta = resolvePointerCategory({
                  category: rep.category,
                  title: rep.title,
                  description: rep.note,
                  severity: rep.severity,
                  pointerIconType: rep.pointerIconType,
                });
                const isRhuNonMedic = agency === 'RHU' && !meta.isMedicAllowed;
                const normStatus = (rep.status || '').trim().toLowerCase();
                const isApproved =
                  Boolean(rep.verifiedAt) ||
                  normStatus === 'verified' ||
                  normStatus === 'allocated' ||
                  normStatus === 'dispatched' ||
                  normStatus === 'enroute' ||
                  normStatus === 'onscene' ||
                  normStatus === 'inprogress' ||
                  normStatus === 'responded';
                const closeSeconds =
                  countdownTick >= 0
                    ? getRemainingCloseSeconds(rep.verifiedAt ?? rep.createdAt)
                    : 0;
                const isAgencyDispatched =
                  Boolean(
                    rep.dispatchedUnits?.some(
                      (u) =>
                        !isTerminalDispatchStatus(u.dispatchStatus) &&
                        (resolveFieldAgencyFromText(u.agency) === agency ||
                          resolveFieldAgencyFromText(u.unitCode) === agency)
                    )
                  ) ||
                  Boolean(
                    rep.allocatedUnitCode &&
                      resolveFieldAgencyFromText(rep.allocatedUnitCode) === agency
                  ) ||
                  dispatchRequests.some(
                    (d) =>
                      !isTerminalDispatchStatus(d.status) &&
                      classifyDispatchAgency(d) === agency &&
                      (d.incidentId === rep.id ||
                        (Boolean(rep.referenceCode) && d.requestCode === rep.referenceCode))
                  );

                return (
                  <View style={styles.calloutSectionGap}>
                    <View style={styles.calloutBadgesRow}>
                      <StatusPill
                        label={`${rep.severity.toUpperCase()} · ${rep.status}`}
                        tone={
                          rep.severity === 'Critical'
                            ? 'danger'
                            : rep.severity === 'High'
                              ? 'warning'
                              : 'info'
                        }
                        surface="light"
                      />
                      {isRhuNonMedic ? (
                        <View style={styles.amberLockPill}>
                          <Lock size={12} color={COLORS.warningDark} />
                          <Text style={styles.amberLockPillText}>
                            NON-MEDIC // {meta.agency}
                          </Text>
                        </View>
                      ) : null}
                      {isApproved ? (
                        <View style={styles.countdownPill}>
                          <Clock size={12} color={COLORS.ivoryCard} />
                          <Text style={styles.countdownPillText}>
                            CLOSE WINDOW {formatCountdownMmSs(closeSeconds)}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.calloutTelemetryGrid}>
                      <View style={styles.calloutTelemetryCell}>
                        <View style={styles.calloutIconLabelRow}>
                          <Cpu size={12} color={COLORS.surfaceHigh} />
                          <Text style={styles.calloutInfoLabel}>IP ADDRESS</Text>
                        </View>
                        <Text style={styles.calloutInfoMono}>
                          {calloutTelemetry.ipAddress || 'Direct GPS'}
                        </Text>
                      </View>
                      <View style={styles.calloutTelemetryCell}>
                        <View style={styles.calloutIconLabelRow}>
                          <Crosshair size={12} color={COLORS.successDark} />
                          <Text style={styles.calloutInfoLabel}>EXACT COORDS</Text>
                        </View>
                        <Text style={styles.calloutInfoMono}>
                          {lat.toFixed(6)}, {lng.toFixed(6)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.calloutInfoBox}>
                      <View style={styles.calloutContactRow}>
                        <View style={styles.calloutIconLabelRow}>
                          <Phone size={12} color={COLORS.surfaceHigh} />
                          <Text style={styles.calloutInfoLabel}>Contact No.</Text>
                        </View>
                        {contactPhone ? (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => void openPhoneDialerSafely(contactPhone)}
                            style={({ pressed }) => [pressed && styles.pressed]}
                          >
                            <Text style={styles.calloutContactLink}>{contactPhone}</Text>
                          </Pressable>
                        ) : (
                          <Text style={styles.calloutInfoMono}>Not provided</Text>
                        )}
                      </View>
                    </View>

                    <View style={styles.calloutInfoBox}>
                      <Text style={styles.calloutInfoLabel}>PLUS CODE ADDRESS</Text>
                      <Text style={styles.calloutInfoPrimary}>{resolvedAddress}</Text>
                      <Text style={styles.calloutInfoMono}>
                        {plusCode}
                        {exchangeInfo?.valid && exchangeInfo.landmarkOrPurok
                          ? ` · ${exchangeInfo.landmarkOrPurok}${exchangeInfo.barangay ? ` (${exchangeInfo.barangay})` : ''}`
                          : ''}
                      </Text>
                    </View>

                    <View style={styles.calloutInfoBox}>
                      <View style={styles.calloutIconLabelRow}>
                        <Sparkles size={13} color={COLORS.surfaceHigh} />
                        <Text style={styles.calloutInfoLabel}>AI Scene</Text>
                      </View>
                      {previewImageUri && !previewImageUri.toLowerCase().includes('unsplash.com') ? (
                        <Image
                          source={buildSameOriginImageSource(previewImageUri, token, serverUrl)}
                          style={styles.calloutEvidencePhoto}
                          resizeMode="cover"
                        />
                      ) : null}
                      <Text style={styles.calloutInfoBody}>
                        {rep.claudeSituationSummary ||
                          rep.claudeVisibleHazards ||
                          rep.note ||
                          'Proceed with standard field assessment.'}
                      </Text>
                    </View>

                    <View style={styles.calloutActionsCol}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setInspectedPin(null);
                          setClosureTarget(rep);
                        }}
                        style={({ pressed }) => [
                          styles.calloutPrimaryBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <FileCheck2 size={16} color={COLORS.ivoryCard} />
                        <Text style={styles.calloutPrimaryBtnText}>Close / Evidence</Text>
                      </Pressable>

                      {agency === 'PNP' ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setInspectedPin(null);
                            setBlotterTargetReport(rep);
                            setBlotterOpen(true);
                          }}
                          style={({ pressed }) => [
                            styles.calloutPnpBtn,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Shield size={15} color={COLORS.ivoryCard} />
                          <Text style={styles.calloutPrimaryBtnText}>File Blotter</Text>
                        </Pressable>
                      ) : null}

                      {isAgencyDispatched ? (
                        <View style={styles.alreadyDispatchedPill}>
                          <CheckCircle2 size={15} color={COLORS.successDark} />
                          <Text style={styles.alreadyDispatchedText}>ALREADY DISPATCHED</Text>
                        </View>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setInspectedPin(null);
                            router.push({
                              pathname: '/(responder)/request-deploy',
                              params: { mode: 'backup', reportId: rep.id },
                            });
                          }}
                          style={({ pressed }) => [
                            styles.calloutSecondaryBtn,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Send size={15} color={COLORS.ivoryInk} />
                          <Text style={styles.calloutSecondaryBtnText}>
                            DISPATCH UNIT · Request Deploy
                          </Text>
                        </Pressable>
                      )}

                      <Pressable
                        accessibilityRole="button"
                        disabled={isSendingWarning}
                        onPress={() => void handleSendNonIncidentWarning(rep)}
                        style={({ pressed }) => [
                          styles.calloutWarningBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        {isSendingWarning ? (
                          <ActivityIndicator size="small" color={COLORS.warningDark} />
                        ) : (
                          <AlertTriangle size={15} color={COLORS.warningDark} />
                        )}
                        <Text style={styles.calloutWarningBtnText}>
                          {isSendingWarning ? 'SENDING WARNING...' : 'SEND NON-INCIDENT WARNING'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })() : null}

              {inspectedPin?.kind === 'HYDRANT' ? (() => {
                const hyd = inspectedPin.hydrant;
                const hydPlus = encodePlusCode(hyd.latitude, hyd.longitude, 11) || '----';
                const hydExchange = exchangePlusCodeToLandmarkPurok(hydPlus, {
                  latitude: hyd.latitude,
                  longitude: hyd.longitude,
                });
                return (
                  <View style={styles.calloutSectionGap}>
                    <View style={styles.calloutBadgesRow}>
                      <StatusPill
                        label={hyd.isActive !== false ? 'HYDRANT READY' : 'LOW PRESSURE / CHECK'}
                        tone={hyd.isActive !== false ? 'success' : 'warning'}
                        surface="light"
                      />
                      <View style={styles.hydrantFlowPill}>
                        <Droplets size={14} color={COLORS.agencyRhu} />
                        <Text style={styles.hydrantFlowPillText}>
                          {typeof hyd.flowRateGpm === 'number' ? hyd.flowRateGpm : '--'} GPM ·{' '}
                          {hyd.flowClass || 'Standard Flow'}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.calloutInfoBox}>
                      <Text style={styles.calloutInfoLabel}>HYDRANT SPECIFICATIONS</Text>
                      <Text style={styles.calloutInfoBody}>
                        {hyd.description || 'Pressurized BFP fire hydrant'}
                      </Text>
                    </View>
                    <View style={styles.calloutInfoBox}>
                      <Text style={styles.calloutInfoLabel}>PLUS CODE ADDRESS</Text>
                      <Text style={styles.calloutInfoPrimary}>
                        {hydExchange.valid ? hydExchange.formattedAddress : hydPlus}
                      </Text>
                      <Text style={styles.calloutInfoMono}>
                        {hyd.latitude.toFixed(6)}, {hyd.longitude.toFixed(6)} · {hydPlus}
                      </Text>
                    </View>
                  </View>
                );
              })() : null}

              {inspectedPin?.kind === 'FIXTURE' ? (() => {
                const fix = inspectedPin.fixture;
                const fixPlus = encodePlusCode(fix.latitude, fix.longitude, 11) || '----';
                return (
                  <View style={styles.calloutSectionGap}>
                    <View style={styles.calloutBadgesRow}>
                      <StatusPill
                        label={`UNIT: ${fix.assignedUnitType || 'ALL'}`}
                        tone="warning"
                        surface="light"
                      />
                      <StatusPill label="READ-ONLY FIXTURE" tone="neutral" surface="light" />
                    </View>
                    <View style={styles.calloutInfoBox}>
                      <Text style={styles.calloutInfoLabel}>FIXTURE DETAILS</Text>
                      <Text style={styles.calloutInfoBody}>
                        {fix.description || `${fix.category} (${fix.severity})`}
                      </Text>
                    </View>
                    <View style={styles.calloutInfoBox}>
                      <Text style={styles.calloutInfoLabel}>GPS COORDINATES</Text>
                      <Text style={styles.calloutInfoMono}>
                        {fix.latitude.toFixed(5)}, {fix.longitude.toFixed(5)} · Plus Code: {fixPlus}
                      </Text>
                    </View>
                  </View>
                );
              })() : null}

              {inspectedPin?.kind === 'SHELTER' ? (() => {
                const sh = inspectedPin.shelter;
                const shPlus = encodePlusCode(sh.latitude, sh.longitude, 11) || '----';
                return (
                  <View style={styles.calloutSectionGap}>
                    <StatusPill label={sh.category.toUpperCase()} tone="success" surface="light" />
                    <View style={styles.calloutInfoBox}>
                      <Text style={styles.calloutInfoLabel}>LANDMARK DESCRIPTION</Text>
                      <Text style={styles.calloutInfoBody}>
                        {sh.description || 'Municipal evacuation staging point'}
                      </Text>
                    </View>
                    <View style={styles.calloutInfoBox}>
                      <Text style={styles.calloutInfoLabel}>GPS COORDINATES</Text>
                      <Text style={styles.calloutInfoMono}>
                        {sh.latitude.toFixed(5)}, {sh.longitude.toFixed(5)} · Plus Code: {shPlus}
                      </Text>
                    </View>
                  </View>
                );
              })() : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <ClosureEvidenceModal
        isOpen={Boolean(closureTarget)}
        onClose={() => setClosureTarget(null)}
        incident={closureTarget}
        responderUnit={agency}
        onLoadColleagues={loadUnitColleagues}
        onSubmitEvidence={submitClosureEvidenceAction}
        onSubmitted={() => {
          showToast('Closure evidence submitted for LDRRMO review.', 'success');
          void loadGisTelemetry();
        }}
      />

      {agency === 'PNP' ? (
        <PoliceBlotterModal
          isOpen={blotterOpen}
          onClose={() => setBlotterOpen(false)}
          reportId={(blotterTargetReport ?? activeIncident)?.id}
          defaultLocation={
            (blotterTargetReport ?? activeIncident)?.locationLabel ||
            'Katipunan, Zamboanga del Norte'
          }
          defaultOfficerName={session?.fullName || 'PNP Duty Officer'}
          defaultOfficerBadge={session?.employeeOrResidentId || 'PNP-KAT-01'}
          onSubmitBlotter={filePoliceBlotterAction}
          onSuccess={(entry) => {
            showToast(`Blotter ${entry.blotterNumber} cryptographically sealed.`, 'success');
          }}
        />
      ) : null}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  iconBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  legendToggleBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  legendToggleBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  legendToggleText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.textOnDark,
    letterSpacing: 0.4,
  },
  legendToggleTextActive: {
    color: COLORS.onPrimary,
  },
  hudQuickInspectRow: {
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  inspectPinBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  inspectPinBtnText: {
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.4,
  },
  legendDrawer: {
    gap: SPACING.sm,
  },
  legendHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  legendTitleWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendTitle: {
    fontWeight: '900',
    color: COLORS.textOnDark,
    letterSpacing: 0.4,
  },
  legendCloseBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  legendItem: {
    width: '48.5%',
    minHeight: TOUCH_MIN,
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    paddingHorizontal: SPACING.xs + 2,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendItemFull: {
    width: '100%',
  },
  legendColorChip: {
    width: 26,
    height: 26,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendItemTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  legendItemTitle: {
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  legendItemMeta: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.textMutedOnDark,
  },
  calloutBackdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  calloutCard: {
    maxHeight: '86%',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryBeige,
    overflow: 'hidden',
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.32,
    shadowRadius: 18,
    elevation: 10,
  },
  calloutHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    padding: SPACING.md,
  },
  calloutHeaderTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  calloutEyebrow: {
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  calloutTitle: {
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  calloutCloseBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutBodyScroll: {
    flexGrow: 0,
  },
  calloutBodyContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.lg,
  },
  calloutSectionGap: {
    gap: SPACING.sm,
  },
  calloutBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  amberLockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.lightAmberBg,
    borderWidth: 1,
    borderColor: COLORS.warning,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  amberLockPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.warningDark,
  },
  countdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceHigh,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  countdownPillText: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.ivoryCard,
  },
  calloutInfoBox: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 3,
  },
  calloutInfoLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.4,
  },
  calloutInfoPrimary: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  calloutInfoMono: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  calloutInfoBody: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.ivoryInk,
  },
  calloutActionsCol: {
    gap: SPACING.xs,
    paddingTop: 2,
  },
  calloutPrimaryBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.successDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
  },
  calloutPrimaryBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  calloutPnpBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
  },
  calloutTelemetryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  calloutTelemetryCell: {
    flex: 1,
    minWidth: 140,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 3,
  },
  calloutIconLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  calloutContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  calloutContactLink: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
    textDecorationLine: 'underline',
  },
  calloutEvidencePhoto: {
    width: '100%',
    height: 150,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceLowest,
    marginVertical: 4,
  },
  calloutSecondaryBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1.5,
    borderColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
  },
  calloutSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  alreadyDispatchedPill: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.lightSuccessBg,
    borderWidth: 1,
    borderColor: COLORS.lightSuccessBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
  },
  alreadyDispatchedText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.successDark,
  },
  calloutWarningBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.lightAmberBg,
    borderWidth: 1,
    borderColor: COLORS.warning,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
  },
  calloutWarningBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.warningDark,
  },
  hydrantFlowPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.lightSkyBg,
    borderWidth: 1,
    borderColor: COLORS.lightSkyBorder,
    borderRadius: RADII.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  hydrantFlowPillText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.agencyRhu,
  },
  contentWrap: {
    flexGrow: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.errorContainer,
    borderWidth: 1,
    borderColor: COLORS.error,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  errorBannerText: {
    flex: 1,
    minWidth: 0,
    color: COLORS.ivoryCard,
    fontWeight: '700',
  },
  retryPill: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryPillText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.primary,
  },
  hudCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  hudTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  hudTargetText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  hudEyebrow: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
  },
  hudTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  locationLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  locationText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  hudMetricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: 4,
  },
  metricCell: {
    flex: 1,
    minWidth: 0,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  metricCellCompact: {
    minWidth: '46%',
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivorySubtleInk,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  bearingValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  hydrantBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.lightAmberBg,
    borderWidth: 1,
    borderColor: COLORS.agencyFireLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.sm,
    marginTop: 2,
  },
  hydrantText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.agencyFire,
  },
  pointerFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.ivoryBeige,
  },
  pointerFilterLabel: {
    fontWeight: '800',
    color: COLORS.ivorySubtleInk,
    letterSpacing: 0.4,
  },
  pointerFilterChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  scopeLabelCol: {
    gap: 1,
  },
  scopeSubLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.surfaceHigh,
  },
  pointerChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  paleChipActive: {
    backgroundColor: COLORS.lightAmberBg,
    borderColor: COLORS.warning,
  },
  paleChipTextActive: {
    color: COLORS.warningDark,
  },
  pointerChipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  pointerChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  pointerChipTextActive: {
    color: COLORS.ivoryCard,
  },
  switcherBar: {
    maxHeight: TOUCH_MIN + 4,
  },
  switcherContent: {
    gap: SPACING.xs,
    alignItems: 'center',
  },
  targetChip: {
    minHeight: TOUCH_MIN,
    maxWidth: 220,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceContainer,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    justifyContent: 'center',
  },
  targetChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  targetChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  targetChipTextActive: {
    color: COLORS.onPrimary,
  },
  mapContainer: {
    borderRadius: RADII.lg,
    backgroundColor: COLORS.surfaceLowest,
  },
  mapLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
  },
  mapLoaderText: {
    fontSize: 13,
    color: COLORS.textMutedOnDark,
  },
  milestoneDock: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  compactColumn: {
    flexDirection: 'column',
  },
  compactFullWidth: {
    flex: 0,
    width: '100%',
  },
  arrivedBtn: {
    flex: 1.3,
    minWidth: 0,
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.successDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  arrivedBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.ivoryCard,
    flexShrink: 1,
  },
  triageBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm,
  },
  triageBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.ivoryInk,
    flexShrink: 1,
  },
  rosterBtn: {
    minHeight: TOUCH_MIN + 4,
    minWidth: 74,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm,
  },
  rosterBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.textOnDark,
  },
  pressed: {
    opacity: 0.8,
  },
});

export default ResponderNavigationGisScreen;
