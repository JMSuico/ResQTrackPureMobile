// [Layer: App/Civilian]
// Civilian Tactical Home: One-Tap SOS Live Camera, optional text-only Personal Contact No.,
// Evacuation Safe Zones Mini-Map, GPS/PlusCode chip, 1-BPM Distress Beacon card,
// pending offline outbox badge, and latest report 4-stage progression bar.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  Building2,
  Camera,
  Compass,
  Crosshair,
  FileText,
  MapPin,
  Maximize2,
  Phone,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react-native';
import {
  analyzeIncidentImage,
  createReport,
  getIncidentFixtures,
  getMyReports,
  type AnalyzeIncidentImagePayload,
} from '@/Endpoints/reportsApi';
import { ClayButton } from '@/Shared/ClayButton';
import { ClayCard } from '@/Shared/ClayCard';
import { MapViewPanel } from '@/Shared/MapViewPanel';
import { StatusPill } from '@/Shared/StatusPill';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import {
  AntiSpoofIncidentCamera,
  type AntiSpoofIncidentCaptureResult,
} from '@/Shared/Vision/AntiSpoofIncidentCamera';
import { useDistressBeacon } from '@/Hooks/useDistressBeacon';
import { useGpsLocation } from '@/Hooks/useGpsLocation';
import { useSession } from '@/Hooks/useSession';
import { useToasts } from '@/Hooks/useToasts';
import { enqueueOutboxItem, generateClientRequestId } from '@/Libs/Services/outboxQueue';
import {
  exchangePlusCodeToLandmarkPurok,
  resolveDisplayLocationLabel,
} from '@/Libs/Domain/addressResolver';
import {
  isValidGeoCoords,
  isWithinKatipunanBounds,
  KATIPUNAN_LANDMARKS,
  type LandmarkReference,
} from '@/Libs/Domain/mapAccuracy';
import { formatLocationPlusCode } from '@/Libs/Domain/plusCode';
import { getReportStatusProgression } from '@/Libs/Domain/reportStatusProgression';
import { sortItemsDescendingByDate } from '@/Libs/Domain/pagination';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/LayoutStyles/tokens';
import type {
  AnalyzeIncidentImageResponse,
  CreateReportPayload,
  IncidentCategory,
  IncidentFixtureItem,
  IncidentSeverity,
  MobileIncidentSummary,
  ReportItem,
} from '@/Types/contracts';

const TERMINAL_STATUSES = new Set(['Resolved', 'Closed', 'Rejected']);
const REPORTER_CONTACT_STORE_KEY = 'resqtrack_reporter_contact_number';

const normalizeCategory = (raw?: string | null): IncidentCategory => {
  const upper = (raw || '').toUpperCase();
  if (upper.includes('FIRE')) return 'StructuralFire';
  if (upper.includes('MED')) return 'MedicalEmergency';
  if (upper.includes('CRIME') || upper.includes('SEC')) return 'CrimeOrSecurity';
  return 'VehicularAccident';
};

const normalizeSeverity = (raw?: string | null): IncidentSeverity => {
  const upper = (raw || '').toUpperCase();
  if (upper.includes('CRIT')) return 'Critical';
  if (upper.includes('HIGH')) return 'High';
  if (upper.includes('LOW')) return 'Low';
  return 'Medium';
};

const mapFixtureCategory = (rawCategory: string, unitType: string): LandmarkReference['category'] => {
  const combined = `${rawCategory} ${unitType}`.toUpperCase();
  if (combined.includes('RHU') || combined.includes('HEALTH') || combined.includes('MED')) {
    return 'health';
  }
  if (combined.includes('FIRE') || combined.includes('BFP')) return 'fire';
  if (combined.includes('PNP') || combined.includes('POLICE')) return 'police';
  if (combined.includes('BARANGAY') || combined.includes('EVAC') || combined.includes('SHELTER')) {
    return 'barangay';
  }
  return 'government';
};

const fixtureToLandmark = (fixture: IncidentFixtureItem): LandmarkReference => ({
  id: `fixture-${fixture.id || fixture.fixtureCode}`,
  name: fixture.title || fixture.fixtureCode || 'Safe Zone',
  category: mapFixtureCategory(fixture.category, fixture.assignedUnitType),
  latitude: fixture.latitude,
  longitude: fixture.longitude,
  description: fixture.description,
});

const isFullReportItem = (report: MobileIncidentSummary | ReportItem): report is ReportItem =>
  'reporterRole' in report;

const toMapReportItem = (report: MobileIncidentSummary | ReportItem): ReportItem => {
  if (isFullReportItem(report)) return report;
  return {
    ...report,
    reporterRole: 'Civilian',
    imageCapturePath: report.imageUrl ?? null,
    isHardwareGeolocated: false,
    isBlurry: false,
    requiresManualVerification: false,
  };
};

const CivilianHomeScreen: React.FC = () => {
  const layout = useResponsiveLayout();
  const router = useRouter();
  const { bootstrap, pendingOutboxCount, refreshBootstrap, refreshOutboxCount } = useSession();
  const {
    coords,
    isHardwareLocked,
    locationLabel,
    streetAddress,
    plusCode,
    refreshLocation,
  } = useGpsLocation();
  const { showToast } = useToasts();

  const [reports, setReports] = useState<(MobileIncidentSummary | ReportItem)[]>(
    bootstrap?.activeReports ?? []
  );
  const [fixtures, setFixtures] = useState<IncidentFixtureItem[]>([]);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [beaconMuted, setBeaconMuted] = useState<boolean>(false);

  const [includePersonalContact, setIncludePersonalContact] = useState<boolean>(false);
  const [reporterContactNumber, setReporterContactNumber] = useState<string>('');

  const [sosCameraOpen, setSosCameraOpen] = useState<boolean>(false);
  const [sosCapture, setSosCapture] = useState<AntiSpoofIncidentCaptureResult | null>(null);
  const [sosAiPreview, setSosAiPreview] = useState<AnalyzeIncidentImageResponse | null>(null);
  const [sosAiLoading, setSosAiLoading] = useState<boolean>(false);
  const [sosNote, setSosNote] = useState<string>('');
  const [sosSubmitting, setSosSubmitting] = useState<boolean>(false);
  const contactPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sosCaptureSessionRef = useRef<number>(0);
  const sosAiPromiseRef = useRef<Promise<AnalyzeIncidentImageResponse | null> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void SecureStore.getItemAsync(REPORTER_CONTACT_STORE_KEY)
      .then((stored) => {
        if (cancelled || !stored) return;
        const trimmed = stored.trim();
        if (trimmed.length > 0) {
          setReporterContactNumber(trimmed);
          setIncludePersonalContact(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (contactPersistTimerRef.current) {
        clearTimeout(contactPersistTimerRef.current);
        contactPersistTimerRef.current = null;
      }
    };
  }, []);

  const persistContactNumber = useCallback(async (nextValue: string): Promise<void> => {
    const trimmed = nextValue.trim();
    try {
      if (trimmed.length > 0) {
        await SecureStore.setItemAsync(REPORTER_CONTACT_STORE_KEY, trimmed);
      } else {
        await SecureStore.deleteItemAsync(REPORTER_CONTACT_STORE_KEY);
      }
    } catch {
      // Ignore secure store persistence errors in restricted environments.
    }
  }, []);

  const schedulePersistContactNumber = useCallback(
    (nextValue: string): void => {
      if (contactPersistTimerRef.current) {
        clearTimeout(contactPersistTimerRef.current);
      }
      contactPersistTimerRef.current = setTimeout(() => {
        contactPersistTimerRef.current = null;
        void persistContactNumber(nextValue);
      }, 400);
    },
    [persistContactNumber]
  );

  const handleContactChange = (text: string): void => {
    setReporterContactNumber(text);
    schedulePersistContactNumber(text);
  };

  const handleToggleContact = (enabled: boolean): void => {
    setIncludePersonalContact(enabled);
    if (!enabled) {
      if (contactPersistTimerRef.current) {
        clearTimeout(contactPersistTimerRef.current);
        contactPersistTimerRef.current = null;
      }
      void SecureStore.deleteItemAsync(REPORTER_CONTACT_STORE_KEY).catch(() => undefined);
    } else if (reporterContactNumber.trim().length > 0) {
      schedulePersistContactNumber(reporterContactNumber);
    }
  };

  const displayLocationLabel = useMemo(
    () => resolveDisplayLocationLabel(streetAddress, coords.latitude, coords.longitude),
    [streetAddress, coords.latitude, coords.longitude]
  );

  const gpsExchangePreview = useMemo(
    () => exchangePlusCodeToLandmarkPurok(plusCode, coords),
    [plusCode, coords]
  );

  const latestReport = useMemo<MobileIncidentSummary | ReportItem | null>(() => {
    if (reports.length === 0) return null;
    const sorted = sortItemsDescendingByDate(reports, (item) => item.createdAt);
    return sorted[0] ?? null;
  }, [reports]);

  const activeReport = useMemo<MobileIncidentSummary | ReportItem | null>(
    () => reports.find((item) => !TERMINAL_STATUSES.has(item.status)) ?? null,
    [reports]
  );

  const activeMapReports = useMemo<ReportItem[]>(
    () => reports.filter((r) => !TERMINAL_STATUSES.has(r.status)).map(toMapReportItem),
    [reports]
  );

  const mergedShelters = useMemo<LandmarkReference[]>(() => {
    const seen = new Set<string>(KATIPUNAN_LANDMARKS.map((l) => l.id));
    const converted = fixtures
      .filter((f) => f.isActive && isValidGeoCoords(f.latitude, f.longitude))
      .map(fixtureToLandmark)
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
    return [...KATIPUNAN_LANDMARKS, ...converted];
  }, [fixtures]);

  const { isActive, beaconCount, lastBeaconAt, startBeacon, stopBeacon, pingNow } =
    useDistressBeacon({
      activeIncidentId: activeReport?.id ?? null,
      enabled: Boolean(activeReport?.id) && !beaconMuted,
    });

  const loadReportsAndFixtures = useCallback(async (): Promise<void> => {
    const [mineRes, fixturesRes] = await Promise.allSettled([
      getMyReports(),
      getIncidentFixtures(),
    ]);

    if (mineRes.status === 'fulfilled') {
      setReports(mineRes.value);
    } else if (bootstrap?.activeReports) {
      setReports(bootstrap.activeReports);
    }

    if (fixturesRes.status === 'fulfilled' && Array.isArray(fixturesRes.value)) {
      setFixtures(fixturesRes.value);
    }
  }, [bootstrap?.activeReports]);

  useEffect(() => {
    void loadReportsAndFixtures();
  }, [loadReportsAndFixtures]);

  const handleRefresh = async (): Promise<void> => {
    setRefreshing(true);
    await Promise.all([
      refreshLocation(),
      refreshBootstrap(),
      loadReportsAndFixtures(),
      refreshOutboxCount(),
    ]);
    setRefreshing(false);
  };

  const buildSosAnalysisPayload = useCallback(
    (captureResult: AntiSpoofIncidentCaptureResult): AnalyzeIncidentImagePayload => {
      const sosLat = isValidGeoCoords(captureResult.latitude, captureResult.longitude)
        ? captureResult.latitude
        : coords.latitude;
      const sosLng = isValidGeoCoords(captureResult.latitude, captureResult.longitude)
        ? captureResult.longitude
        : coords.longitude;
      const hasValidCoords = isValidGeoCoords(sosLat, sosLng);
      const computedPlusCode = hasValidCoords
        ? formatLocationPlusCode(sosLat, sosLng, isWithinKatipunanBounds(sosLat, sosLng))
        : plusCode || '';
      const resolvedLabel = resolveDisplayLocationLabel(
        captureResult.locationLabel || streetAddress,
        sosLat,
        sosLng
      );

      return {
        imageDataUrl: captureResult.dataUrl,
        captureSource: 'LIVE_CAMERA' as const,
        isBlurry: captureResult.isBlurry,
        latitude: hasValidCoords ? sosLat : undefined,
        longitude: hasValidCoords ? sosLng : undefined,
        gpsAccuracyMeters: captureResult.accuracy ?? coords.accuracy ?? null,
        plusCode: computedPlusCode || undefined,
        locationLabel: resolvedLabel || undefined,
        cameraFovMode: captureResult.cameraFovMode ?? ('WIDE_ANGLE' as const),
      };
    },
    [coords.accuracy, coords.latitude, coords.longitude, plusCode, streetAddress]
  );

  const handleCloseSosModal = (): void => {
    sosCaptureSessionRef.current += 1;
    sosAiPromiseRef.current = null;
    setSosCapture(null);
    setSosAiPreview(null);
    setSosAiLoading(false);
  };

  const handleSosCaptured = (result: AntiSpoofIncidentCaptureResult): void => {
    const sessionToken = sosCaptureSessionRef.current + 1;
    sosCaptureSessionRef.current = sessionToken;
    setSosCameraOpen(false);
    setSosCapture(result);
    setSosAiPreview(null);
    setSosAiLoading(true);

    const runPreAnalysis = async (): Promise<AnalyzeIncidentImageResponse | null> => {
      try {
        const net = await NetInfo.fetch();
        const isOnline = Boolean(net.isConnected) && net.isInternetReachable !== false;
        if (!isOnline) return null;

        const ai = await analyzeIncidentImage(buildSosAnalysisPayload(result));
        if (sosCaptureSessionRef.current === sessionToken) {
          setSosAiPreview(ai);
        }
        return ai;
      } catch {
        return null;
      } finally {
        if (sosCaptureSessionRef.current === sessionToken) {
          setSosAiLoading(false);
        }
      }
    };

    sosAiPromiseRef.current = runPreAnalysis();
  };

  const handleDispatchOneTapSos = async (): Promise<void> => {
    if (!sosCapture) return;
    setSosSubmitting(true);

    const clientRequestId = generateClientRequestId();
    let category: IncidentCategory = 'MedicalEmergency';
    let severity: IncidentSeverity = 'High';
    let title = 'One-Tap Mobile SOS Emergency';
    let summary = sosNote.trim() || 'Civilian live camera SOS distress capture.';
    let analyzedAi: AnalyzeIncidentImageResponse | null = null;
    let aiFields: Partial<CreateReportPayload> = {};
    const optionalContact =
      includePersonalContact && reporterContactNumber.trim().length > 0
        ? reporterContactNumber.trim()
        : undefined;

    try {
      const net = await NetInfo.fetch();
      const isOnline = Boolean(net.isConnected) && net.isInternetReachable !== false;

      if (isOnline) {
        try {
          const ai =
            sosAiPreview ??
            (sosAiPromiseRef.current ? await sosAiPromiseRef.current : null) ??
            (await analyzeIncidentImage(buildSosAnalysisPayload(sosCapture)));
          if (ai) {
            analyzedAi = ai;
            category = normalizeCategory(ai.detectedCategory);
            severity = normalizeSeverity(ai.recommendedSeverity);
            if (ai.situationDescription) {
              summary = sosNote.trim()
                ? `${sosNote.trim()} | AI: ${ai.situationDescription}`
                : ai.situationDescription;
            }
            title = `SOS: ${category}`;
          }
        } catch {
          // Proceed with SOS dispatch even if AI pre-analysis times out.
        }
      }

      aiFields = {
        roboflowModelId: analyzedAi?.roboflowModelId ?? undefined,
        roboflowPrediction: analyzedAi?.roboflowPrediction ?? undefined,
        roboflowConfidence: analyzedAi?.roboflowConfidence ?? undefined,
        roboflowNeedsReview: analyzedAi?.roboflowNeedsReview ?? undefined,
        claudeModelUsed: analyzedAi?.claudeModelUsed ?? undefined,
        claudeIncidentCategory: analyzedAi?.detectedCategory ?? undefined,
        claudeSituationSummary: analyzedAi?.situationDescription ?? undefined,
        claudeVisibleHazards: analyzedAi?.visibleHazards ?? undefined,
        claudeUncertaintyNotes: analyzedAi?.uncertaintyNotes ?? undefined,
        pointerIconType: analyzedAi?.pointerIconType ?? undefined,
      };

      const payload: CreateReportPayload = {
        title,
        note: summary,
        category,
        severity,
        latitude: sosCapture.latitude,
        longitude: sosCapture.longitude,
        gpsAccuracyMeters: sosCapture.accuracy,
        isHardwareGeolocated: isHardwareLocked,
        isBlurry: sosCapture.isBlurry,
        requiresManualVerification:
          sosCapture.isBlurry || Boolean(analyzedAi?.requiresManualVerification),
        locationLabel: resolveDisplayLocationLabel(
          sosCapture.locationLabel || streetAddress,
          sosCapture.latitude,
          sosCapture.longitude
        ),
        imageDataUrl: sosCapture.dataUrl,
        reporterContactNumber: optionalContact,
        captureSource: 'LIVE_CAMERA',
        ...aiFields,
        clientRequestId,
      };

      if (!isOnline) {
        await enqueueOutboxItem('CREATE_REPORT', payload, clientRequestId);
        await refreshOutboxCount();
        handleCloseSosModal();
        setSosNote('');
        showToast('Queued offline for auto-sync', 'warning');
        return;
      }

      const created = await createReport(payload);
      handleCloseSosModal();
      setSosNote('');
      setBeaconMuted(false);
      await Promise.all([loadReportsAndFixtures(), refreshBootstrap()]);
      await startBeacon(created.report.id);
      showToast(`SOS Dispatched (${created.report.referenceCode}). 1-BPM Beacon ON.`, 'success');
    } catch {
      const fallbackPayload: CreateReportPayload = {
        title,
        note: summary,
        category,
        severity,
        latitude: sosCapture.latitude,
        longitude: sosCapture.longitude,
        gpsAccuracyMeters: sosCapture.accuracy,
        isHardwareGeolocated: isHardwareLocked,
        isBlurry: sosCapture.isBlurry,
        requiresManualVerification: true,
        locationLabel: resolveDisplayLocationLabel(
          sosCapture.locationLabel || streetAddress,
          sosCapture.latitude,
          sosCapture.longitude
        ),
        imageDataUrl: sosCapture.dataUrl,
        reporterContactNumber: optionalContact,
        captureSource: 'LIVE_CAMERA',
        ...aiFields,
        clientRequestId,
      };
      await enqueueOutboxItem('CREATE_REPORT', fallbackPayload, clientRequestId);
      await refreshOutboxCount();
      handleCloseSosModal();
      setSosNote('');
      showToast('Offline — queued for auto-sync', 'warning');
    } finally {
      setSosSubmitting(false);
    }
  };

  const latestProgression = latestReport ? getReportStatusProgression(latestReport) : null;

  return (
    <View style={styles.root}>
      <TacticalHeader
        title="Civilian Safety Command"
        subtitle="Resident Portal"
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          buildFluidContainerStyle(layout),
          { paddingBottom: SPACING.xl },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={COLORS.primary}
          />
        }
      >
        <ClayCard variant="ivory" style={styles.heroCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reports Incident"
            onPress={() => router.push('/(civilian)/report')}
            style={({ pressed }) => [styles.heroHeaderPressable, pressed && styles.pressed]}
          >
            <View style={styles.heroHeader}>
              <View style={styles.heroBadge}>
                <ShieldAlert size={22} color={COLORS.cherry} />
              </View>
              <View style={styles.heroCopy}>
                <Text style={[styles.heroEyebrow, { fontSize: layout.fluidXs }]}>
                  LIVE SOS DISPATCH
                </Text>
                <Text style={[styles.heroTitle, { fontSize: layout.fluidTitle }]}>
                  Reports Incident
                </Text>
              </View>
            </View>

            <Text style={styles.heroSub}>
              Live camera GPS snapshot
            </Text>
          </Pressable>

          <View style={styles.heroActions}>
            <ClayButton
              title="One-Tap Incident"
              variant="cherry"
              icon={<Camera size={19} color={COLORS.textOnDark} />}
              onPress={() => setSosCameraOpen(true)}
            />
            <ClayButton
              title="Detailed Report"
              variant="ivory"
              icon={<FileText size={18} color={COLORS.cherry} />}
              onPress={() => router.push('/(civilian)/report')}
              style={styles.detailedReportBtn}
            />
          </View>
        </ClayCard>

        {/* Contact Number (Optional) */}
        <ClayCard variant="ivory" style={styles.contactCard}>
          <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
            <View style={styles.rowIcon}>
              <Phone size={17} color={COLORS.cherry} />
              <Text style={[styles.ivoryHeading, styles.flexShrinkText]}>
                Contact Number (Optional)
              </Text>
            </View>
            <Switch
              value={includePersonalContact}
              onValueChange={handleToggleContact}
              trackColor={{ false: COLORS.ivoryBeige, true: COLORS.cherry }}
              thumbColor={COLORS.ivoryCard}
            />
          </View>

          {includePersonalContact ? (
            <View style={styles.contactInputWrap}>
              <TextInput
                value={reporterContactNumber}
                onChangeText={handleContactChange}
                placeholder="Enter callback phone number"
                placeholderTextColor={COLORS.ivorySubtleInk}
                keyboardType="phone-pad"
                style={[styles.contactInput, { fontSize: layout.fluidBase }]}
              />
              <Text style={[styles.contactHint, { fontSize: layout.fluidXs }]}>
                Attached to SOS dispatches
              </Text>
            </View>
          ) : (
            <Text style={[styles.contactHint, { fontSize: layout.fluidXs }]}>
              Optional callback number
            </Text>
          )}
        </ClayCard>

        {/* Evacuation Safe Zones */}
        <ClayCard variant="ivory" style={styles.miniMapCard}>
          <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
            <View style={styles.rowIcon}>
              <Building2 size={18} color={COLORS.cherry} />
              <Text style={[styles.ivoryHeading, styles.flexShrinkText]}>
                Evacuation Safe Zones
              </Text>
            </View>
            <StatusPill
              label={`Safe Zones (${mergedShelters.length})`}
              tone="success"
              surface="light"
            />
          </View>

          <View style={styles.mapLegendRow}>
            <View style={styles.mapLegendItem}>
              <View style={[styles.legendDot, { backgroundColor: COLORS.successDark }]} />
              <Text style={[styles.mapLegendText, { fontSize: layout.fluidXs }]}>
                Your Position
              </Text>
            </View>
            <View style={styles.mapLegendItem}>
              <View style={[styles.legendDot, { backgroundColor: COLORS.agencyRhu }]} />
              <Text style={[styles.mapLegendText, { fontSize: layout.fluidXs }]}>
                {`Safe Zones (${mergedShelters.length})`}
              </Text>
            </View>
            <View style={styles.mapLegendItem}>
              <View style={[styles.legendDot, { backgroundColor: COLORS.cherry }]} />
              <Text style={[styles.mapLegendText, { fontSize: layout.fluidXs }]}>
                {`My Reports (${reports.length})`}
              </Text>
            </View>
          </View>

          <MapViewPanel
            reports={activeMapReports}
            userCoords={coords}
            userAccuracyMeters={coords.accuracy ?? 24}
            shelters={mergedShelters}
            height={175}
          />

          <ClayButton
            title="ENLARGE TO REDIRECT"
            variant="cherry"
            icon={<Maximize2 size={16} color={COLORS.textOnDark} />}
            onPress={() => router.push('/(civilian)/live-map')}
          />
        </ClayCard>

        <ClayCard variant="ivory" style={styles.gpsCard}>
          <View style={styles.rowBetween}>
            <View style={styles.rowIcon}>
              <Crosshair size={18} color={COLORS.cherry} />
              <Text style={styles.ivoryHeading}>GPS Lock</Text>
            </View>
            <StatusPill
              label={isHardwareLocked ? 'GPS Active' : 'Locating GPS'}
              tone={isHardwareLocked ? 'success' : 'warning'}
              surface="light"
            />
          </View>

          <View style={styles.plusCodeChip}>
            <MapPin size={16} color={COLORS.cherry} />
            <Text style={styles.plusCodeText}>
              {plusCode || locationLabel || 'Locating sector...'}
            </Text>
          </View>

          <Text style={styles.gpsCoords}>
            {coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)} • {displayLocationLabel}
          </Text>

          {gpsExchangePreview.valid && gpsExchangePreview.landmarkOrPurok ? (
            <Text style={[styles.landmarkPreviewText, { fontSize: layout.fluidXs }]}>
              {gpsExchangePreview.landmarkOrPurok} • {gpsExchangePreview.barangay}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => void refreshLocation()}
            style={styles.refreshChip}
          >
            <RefreshCw size={14} color={COLORS.cherry} />
            <Text style={styles.refreshChipText}>Re-sync</Text>
          </Pressable>
        </ClayCard>

        {pendingOutboxCount > 0 ? (
          <ClayCard variant="dark" style={styles.outboxCard}>
            <View style={styles.rowBetween}>
              <View style={styles.rowIcon}>
                <WifiOff size={18} color={COLORS.warning} />
                <Text style={styles.darkHeading}>Offline Outbox</Text>
              </View>
              <StatusPill label={`${pendingOutboxCount} PENDING`} tone="warning" />
            </View>
            <Text style={styles.darkSub}>
              Auto-syncs when online
            </Text>
          </ClayCard>
        ) : null}

        <ClayCard variant="ivory" style={styles.beaconCard}>
          <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
            <View style={styles.rowIcon}>
              <Radio size={18} color={isActive ? COLORS.lightRoseInk : COLORS.cherry} />
              <Text style={[styles.ivoryHeading, styles.flexShrinkText]}>
                1-BPM Distress Beacon
              </Text>
            </View>
            <StatusPill
              label={isActive ? 'ACTIVE 60s' : activeReport ? 'PAUSED' : 'STANDBY'}
              tone={isActive ? 'danger' : activeReport ? 'warning' : 'neutral'}
              surface="light"
            />
          </View>

          <View style={styles.beaconTelemetryWell}>
            <Text style={styles.beaconTelemetryText}>
              {activeReport
                ? `Tracking ${activeReport.referenceCode} • Pings: ${beaconCount}${
                    lastBeaconAt ? ` • ${new Date(lastBeaconAt).toLocaleTimeString()}` : ''
                  }`
                : 'Auto 60s GPS tracking'}
            </Text>
          </View>

          {activeReport ? (
            <View style={styles.beaconActions}>
              {isActive ? (
                <>
                  <ClayButton
                    title="Ping Now"
                    variant="cherry"
                    onPress={() => void pingNow(activeReport.id)}
                    style={styles.flexBtn}
                  />
                  <ClayButton
                    title="Stop Beacon"
                    variant="ivory"
                    onPress={() => {
                      setBeaconMuted(true);
                      void stopBeacon();
                    }}
                    style={[styles.flexBtn, styles.wellSecondaryBtn]}
                  />
                </>
              ) : (
                <ClayButton
                  title="Resume 1-BPM Beacon"
                  variant="cherry"
                  onPress={() => {
                    setBeaconMuted(false);
                    void startBeacon(activeReport.id);
                  }}
                  style={styles.flexBtn}
                />
              )}
            </View>
          ) : null}
        </ClayCard>

        {latestReport && latestProgression ? (
          <ClayCard variant="ivory" style={styles.progressionCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.ivoryHeading}>Report Status</Text>
              <StatusPill
                label={latestProgression.pillLabel}
                tone={
                  latestProgression.normalizedStatus === 'Done'
                    ? 'success'
                    : latestProgression.normalizedStatus === 'Rejected'
                      ? 'danger'
                      : 'info'
                }
                surface="light"
              />
            </View>

            <Text style={styles.reportRef}>
              {latestReport.referenceCode} — {latestReport.title}
            </Text>
            <Text style={styles.stageSub}>{latestProgression.stageSubtext}</Text>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${latestProgression.progressPercent}%`,
                    backgroundColor: latestProgression.progressColor,
                  },
                ]}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(civilian)/my-reports')}
              style={styles.refreshChip}
            >
              <Text style={styles.refreshChipText}>{`My Reports (${reports.length})`}</Text>
            </Pressable>
          </ClayCard>
        ) : null}
      </ScrollView>

      <AntiSpoofIncidentCamera
        visible={sosCameraOpen}
        onClose={() => setSosCameraOpen(false)}
        onCapture={handleSosCaptured}
      />

      <Modal
        visible={Boolean(sosCapture)}
        transparent
        animationType="slide"
        onRequestClose={handleCloseSosModal}
      >
        <View style={styles.modalBackdrop}>
          <ClayCard variant="ivory" style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <View style={styles.rowIcon}>
                <AlertTriangle size={18} color={COLORS.cherry} />
                <Text style={styles.ivoryHeading}>Confirm SOS Dispatch</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close SOS confirmation"
                onPress={handleCloseSosModal}
                style={styles.closeBtn}
              >
                <X size={20} color={COLORS.cherry} />
              </Pressable>
            </View>

            {sosCapture ? (
              <View style={styles.modalWell}>
                <Text style={styles.modalWellText}>
                  GPS Locked: {sosCapture.latitude.toFixed(5)}, {sosCapture.longitude.toFixed(5)} •{' '}
                  Clarity: {sosCapture.clarityScore}/100
                  {sosCapture.cameraFovMode === 'WIDE_ANGLE' ? ' • Wide 4:3' : ''}
                </Text>
                {includePersonalContact && reporterContactNumber.trim().length > 0 ? (
                  <Text style={styles.modalWellSub}>
                    Contact: {reporterContactNumber.trim()}
                  </Text>
                ) : null}
                {sosAiLoading ? (
                  <Text style={styles.modalWellSub}>
                    Analyzing surroundings & GPS location...
                  </Text>
                ) : null}
                {sosAiPreview &&
                (sosAiPreview.visibleLandmarks ||
                  sosAiPreview.roadContext ||
                  sosAiPreview.locationContextUsed) ? (
                  <View style={styles.aiSurroundingsBox}>
                    <View style={styles.aiSurroundingsHeader}>
                      <Compass size={13} color={COLORS.cherry} />
                      <Text style={styles.aiSurroundingsTitle}>AI Surroundings & Location</Text>
                    </View>
                    {sosAiPreview.visibleLandmarks ? (
                      <Text style={styles.aiSurroundingsText}>
                        <Text style={styles.aiSurroundingsKey}>Landmarks: </Text>
                        {sosAiPreview.visibleLandmarks}
                      </Text>
                    ) : null}
                    {sosAiPreview.roadContext ? (
                      <Text style={styles.aiSurroundingsText}>
                        <Text style={styles.aiSurroundingsKey}>Road Context: </Text>
                        {sosAiPreview.roadContext}
                      </Text>
                    ) : null}
                    {sosAiPreview.locationContextUsed ? (
                      <Text style={styles.aiSurroundingsText}>
                        <Text style={styles.aiSurroundingsKey}>GPS Grounding: </Text>
                        {sosAiPreview.locationContextUsed}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}

            <TextInput
              value={sosNote}
              onChangeText={setSosNote}
              placeholder="Optional emergency note..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              multiline
              style={styles.sosNoteInput}
            />

            <ClayButton
              title="Send SOS Now"
              variant="cherry"
              loading={sosSubmitting}
              icon={<Send size={17} color={COLORS.textOnDark} />}
              onPress={() => void handleDispatchOneTapSos()}
            />
          </ClayCard>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  heroCard: {
    gap: SPACING.sm + 4,
  },
  heroHeaderPressable: {
    minHeight: TOUCH_MIN,
    gap: SPACING.xs + 2,
    borderRadius: RADII.md,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 4,
  },
  heroBadge: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopy: {
    flex: 1,
  },
  heroEyebrow: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.mutedCherry,
    letterSpacing: 0.4,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  heroSub: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.ivorySubtleInk,
  },
  heroActions: {
    gap: SPACING.sm,
  },
  detailedReportBtn: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryBeige,
  },
  wellSecondaryBtn: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryBeige,
  },
  contactCard: {
    gap: SPACING.sm,
  },
  contactInputWrap: {
    gap: SPACING.xs + 2,
  },
  contactInput: {
    minHeight: TOUCH_MIN,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  contactHint: {
    color: COLORS.ivorySubtleInk,
    lineHeight: 17,
  },
  miniMapCard: {
    gap: SPACING.sm,
  },
  mapLegendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
  },
  mapLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: RADII.full,
  },
  mapLegendText: {
    fontWeight: '700',
    color: COLORS.cherry,
  },
  gpsCard: {
    gap: SPACING.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  rowWrap: {
    flexWrap: 'wrap',
  },
  flexShrinkText: {
    minWidth: 0,
    flexShrink: 1,
  },
  rowIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  ivoryHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  darkHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  darkSub: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textMutedOnDark,
  },
  plusCodeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  plusCodeText: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  gpsCoords: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  landmarkPreviewText: {
    fontWeight: '700',
    color: COLORS.cherry,
  },
  pressed: {
    opacity: 0.82,
  },
  refreshChip: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  refreshChipText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  outboxCard: {
    gap: SPACING.xs + 2,
    borderColor: COLORS.warning,
  },
  beaconCard: {
    gap: SPACING.sm,
  },
  beaconTelemetryWell: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  beaconTelemetryText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  beaconActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
  progressionCard: {
    gap: SPACING.sm,
  },
  reportRef: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  stageSub: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  progressTrack: {
    height: 10,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.full,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'flex-end',
    padding: SPACING.md,
  },
  modalCard: {
    gap: SPACING.md,
    borderColor: COLORS.cherry,
  },
  modalWell: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  modalWellText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  modalWellSub: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  aiSurroundingsBox: {
    marginTop: 4,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.sm,
    padding: SPACING.xs + 4,
    gap: 3,
  },
  aiSurroundingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  aiSurroundingsTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.cherry,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  aiSurroundingsText: {
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.ivoryInk,
  },
  aiSurroundingsKey: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  closeBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosNoteInput: {
    minHeight: 88,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    padding: SPACING.md,
    color: COLORS.ivoryInk,
    fontSize: 13,
    textAlignVertical: 'top',
  },
});

export default CivilianHomeScreen;
