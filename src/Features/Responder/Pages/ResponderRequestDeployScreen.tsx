// [Layer: App/Responder]
// request-deploy.tsx -- Full Dispatch Requests & Admin Orders screen (Accept/Decline/Arrived/Request Backup).
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  CornerUpLeft,
  Crosshair,
  Eye,
  Flame,
  LayoutGrid,
  MapPin,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Shield,
  Table2,
  X,
  XCircle,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import { ClayCard } from '@/Shared/ClayCard';
import { StatusPill, type StatusPillTone } from '@/Shared/StatusPill';
import { PaginationBar } from '@/Shared/PaginationBar';
import { DispatchOrderCard } from '@/Features/Tactical/Components/DispatchOrderCard';
import {
  DeclineDispatchModal,
  type DeclineDispatchConfirmPayload,
} from '@/Features/Tactical/Components/DeclineDispatchModal';
import { ClosureEvidenceModal } from '@/Features/Tactical/Components/ClosureEvidenceModal';
import {
  AntiSpoofIncidentCamera,
  type AntiSpoofIncidentCaptureResult,
} from '@/Shared/Vision/AntiSpoofIncidentCamera';
import { useSession } from '@/Hooks/useSession';
import { useGpsLocation } from '@/Hooks/useGpsLocation';
import { useResponderActions } from '@/Features/Responder/Hooks/useResponderActions';
import { usePagination } from '@/Hooks/usePagination';
import { useToasts } from '@/Hooks/useToasts';
import { getAgencyReports, uploadReportEvidence } from '@/Endpoints/reportsApi';
import {
  createMedicDispatchRequest,
  getDispatchRequests,
  respondToAdminDeployOrder,
  updateDispatchRequestStatus,
} from '@/Features/Responder/Endpoints/responderOpsApi';
import {
  buildLocationPayloadWithLandmarkPurok,
  exchangeLandmarkPurokToPlusCode,
  exchangePlusCodeToLandmarkPurok,
  type PlusCodeLandmarkExchangeResult,
} from '@/Libs/Domain/addressResolver';
import { encodePlusCode, extractLeadingPlusCode } from '@/Libs/Domain/plusCode';
import { KATIPUNAN_BASE_COORDS } from '@/Libs/Domain/mapAccuracy';
import {
  isActiveDispatchRecord,
  isTerminalDispatchStatus,
  resolveFieldAgencyFromText,
} from '@/Libs/Domain/dispatchStateHelpers';
import { PAGE_SIZE_OPTIONS, sortItemsDescendingByDate } from '@/Libs/Domain/pagination';
import { resolveAgency } from '@/Libs/Domain/uiSecurityHelpers';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import type {
  DispatchRequestRecord,
  IncidentCategory,
  IncidentSeverity,
  ReportItem,
} from '@/Types/contracts';

type FilterTab = 'ACTIVE' | 'UNIT_REQUESTS' | 'ADMIN_ORDERS' | 'HISTORY';
type AgencyCode = 'RHU' | 'FIRE' | 'PNP';
type DispatchViewMode = 'card' | 'table';

const AGENCY_UI_META: Record<
  AgencyCode,
  {
    label: string;
    shortUnit: string;
    defaultCategory: string;
    codePrefix: string;
    requestBadge: string;
  }
> = {
  RHU: {
    label: 'RHU EMS',
    shortUnit: 'RHU Medical Unit',
    defaultCategory: 'Medical / Trauma',
    codePrefix: 'RHU',
    requestBadge: 'RHU UNIT REQUEST',
  },
  FIRE: {
    label: 'BFP FIRE',
    shortUnit: 'BFP Fire Rescue',
    defaultCategory: 'Fire / Rescue',
    codePrefix: 'FIRE',
    requestBadge: 'FIRE UNIT REQUEST',
  },
  PNP: {
    label: 'PNP POLICE',
    shortUnit: 'PNP Tactical Patrol',
    defaultCategory: 'Police / Security',
    codePrefix: 'PNP',
    requestBadge: 'PNP UNIT REQUEST',
  },
};

const ALL_SEVERITIES: readonly IncidentSeverity[] = ['Critical', 'High', 'Medium', 'Low'];

const parseCoordinatesInput = (
  raw: string
): { latitude: number; longitude: number } | null => {
  const matches = raw.match(/-?\d+(?:\.\d+)?/g);
  if (!matches || matches.length < 2) return null;
  const lat = Number(matches[0]);
  const lng = Number(matches[1]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return null;
  }
  return { latitude: lat, longitude: lng };
};

const resolveStatusTone = (status?: string | null): StatusPillTone => {
  const upper = (status || '').trim().toUpperCase();
  if (upper === 'DEPLOY' || upper === 'DISPATCHED' || upper === 'ACCEPTED') return 'info';
  if (upper === 'RESPONDED' || upper === 'CLOSED') return 'success';
  if (upper === 'DECLINED' || upper === 'CANCELLED') return 'danger';
  if (upper === 'TO BE DEPLOYED' || upper === 'APPROVED') return 'warning';
  return 'neutral';
};

const doesDispatchBelongToAgency = (
  record: DispatchRequestRecord,
  agency: AgencyCode
): boolean => {
  const targetAgency = resolveFieldAgencyFromText(record.targetUnit);
  const originAgency = resolveFieldAgencyFromText(record.originUnit);
  if (targetAgency === agency || originAgency === agency) {
    return true;
  }
  if (targetAgency !== null || originAgency !== null) {
    return false;
  }
  const fallbackText = `${record.allocatedUnitId || ''} ${record.category || ''} ${record.title || ''} ${record.description || ''}`;
  const classified = resolveFieldAgencyFromText(fallbackText) ?? 'RHU';
  return classified === agency;
};

const toIncidentCategory = (raw?: string | null): IncidentCategory => {
  const lower = (raw || '').trim().toLowerCase();
  if (lower.includes('fire')) return 'StructuralFire';
  if (lower.includes('crime') || lower.includes('security') || lower.includes('pnp')) {
    return 'CrimeOrSecurity';
  }
  if (lower.includes('vehic') || lower.includes('motor') || lower.includes('traffic')) {
    return 'VehicularAccident';
  }
  return 'MedicalEmergency';
};

const toIncidentSeverity = (raw?: string | null): IncidentSeverity => {
  const lower = (raw || '').trim().toLowerCase();
  if (lower === 'critical') return 'Critical';
  if (lower === 'high') return 'High';
  if (lower === 'low') return 'Low';
  return 'Medium';
};

export const ResponderRequestDeployScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const params = useLocalSearchParams<{ mode?: string; reportId?: string }>();
  const { session } = useSession();
  const { coords, locationLabel } = useGpsLocation();
  const { showToast } = useToasts();
  const { loadUnitColleagues, submitClosureEvidenceAction } = useResponderActions();

  const agency = resolveAgency(session?.unit);
  const agencyMeta = AGENCY_UI_META[agency];
  const [records, setRecords] = useState<DispatchRequestRecord[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [filterTab, setFilterTab] = useState<FilterTab>('ACTIVE');
  const [viewMode, setViewMode] = useState<DispatchViewMode>('card');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [backupModalOpen, setBackupModalOpen] = useState<boolean>(
    params.mode === 'backup'
  );
  const [linkedReportId, setLinkedReportId] = useState<string | null>(
    params.mode === 'backup' && params.reportId ? params.reportId : null
  );
  const [backupTitle, setBackupTitle] = useState<string>('');
  const [backupCode, setBackupCode] = useState<string>('');
  const [backupLocation, setBackupLocation] = useState<string>('');
  const [backupCoordinates, setBackupCoordinates] = useState<string>('');
  const [exchangePreview, setExchangePreview] =
    useState<PlusCodeLandmarkExchangeResult | null>(null);
  const [backupTargetUnit, setBackupTargetUnit] = useState<string>('LDRRMO');
  const [backupSeverity, setBackupSeverity] = useState<IncidentSeverity>('Critical');
  const [backupNotes, setBackupNotes] = useState<string>('');
  const [isSubmittingBackup, setIsSubmittingBackup] = useState<boolean>(false);
  const prefilledReportIdRef = useRef<string | null>(null);
  const didInitBackupDefaultsRef = useRef<boolean>(false);

  const [inspectedRecord, setInspectedRecord] = useState<DispatchRequestRecord | null>(null);
  const [declineTarget, setDeclineTarget] = useState<DispatchRequestRecord | null>(null);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const [isSubmittingDecline, setIsSubmittingDecline] = useState<boolean>(false);
  const [evidenceTarget, setEvidenceTarget] = useState<DispatchRequestRecord | null>(null);
  const [isUploadingEvidence, setIsUploadingEvidence] = useState<boolean>(false);
  const [closureTarget, setClosureTarget] = useState<ReportItem | null>(null);

  const loadData = useCallback(async (quiet = false): Promise<void> => {
    if (!quiet) setIsLoading(true);
    setLoadError(null);
    try {
      const [dispatchRes, reportsRes] = await Promise.allSettled([
        getDispatchRequests(),
        getAgencyReports(agency),
      ]);

      const dispatchOk = dispatchRes.status === 'fulfilled';
      const reportsOk = reportsRes.status === 'fulfilled';

      if (!dispatchOk) {
        const message =
          dispatchRes.reason instanceof Error
            ? dispatchRes.reason.message
            : 'Unable to load dispatch ledger.';
        setLoadError(message);
        showToast(message, 'error');
      }

      if (dispatchOk) {
        setRecords(Array.isArray(dispatchRes.value) ? dispatchRes.value : []);
      }
      if (reportsOk) {
        setReports(Array.isArray(reportsRes.value) ? reportsRes.value : []);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load dispatch ledger.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [agency, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (params.mode === 'backup') {
      setLinkedReportId(params.reportId ? params.reportId : null);
      didInitBackupDefaultsRef.current = false;
      setBackupModalOpen(true);
    }
  }, [params.mode, params.reportId]);

  useEffect(() => {
    if (!backupModalOpen) return;
    if (linkedReportId && prefilledReportIdRef.current !== linkedReportId) {
      const linkedReport = reports.find((r) => r.id === linkedReportId);
      if (linkedReport) {
        setBackupTitle((prev) =>
          prev.trim() ? prev : `Backup for ${linkedReport.referenceCode}: ${linkedReport.title}`
        );
        setBackupCode((prev) => (prev.trim() ? prev : linkedReport.referenceCode));
        setBackupLocation((prev) =>
          prev.trim()
            ? prev
            : buildLocationPayloadWithLandmarkPurok({
                plusCode: encodePlusCode(linkedReport.latitude, linkedReport.longitude, 11),
                landmarkOrPurok: linkedReport.locationLabel,
                latitude: linkedReport.latitude,
                longitude: linkedReport.longitude,
              })
        );
        setBackupCoordinates((prev) =>
          prev.trim()
            ? prev
            : `${linkedReport.latitude.toFixed(6)}, ${linkedReport.longitude.toFixed(6)}`
        );
        setBackupSeverity(linkedReport.severity);
        prefilledReportIdRef.current = linkedReportId;
        didInitBackupDefaultsRef.current = true;
        return;
      }
    }
    if (didInitBackupDefaultsRef.current) return;
    const defaultLoc = buildLocationPayloadWithLandmarkPurok({
      plusCode: encodePlusCode(coords.latitude, coords.longitude, 11),
      landmarkOrPurok: locationLabel,
      latitude: coords.latitude,
      longitude: coords.longitude,
    });
    setBackupLocation((prev) => (prev.trim() ? prev : defaultLoc));
    setBackupCoordinates((prev) =>
      prev.trim() ? prev : `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`
    );
    didInitBackupDefaultsRef.current = true;
  }, [
    backupModalOpen,
    linkedReportId,
    reports,
    coords.latitude,
    coords.longitude,
    locationLabel,
  ]);

  const agencyRecords = useMemo<DispatchRequestRecord[]>(
    () =>
      [...records]
        .filter((r) => doesDispatchBelongToAgency(r, agency))
        .sort(
          (a, b) =>
            (Date.parse(b.updatedAtUtc || '') || 0) -
            (Date.parse(a.updatedAtUtc || '') || 0)
        ),
    [records, agency]
  );

  const kpiCounts = useMemo(() => {
    const submittedRequests = agencyRecords.filter(
      (r) => r.direction === 'MEDIC_REQUEST' && (r.status || '').trim().toUpperCase() === 'PENDING'
    ).length;
    const deployOrders = agencyRecords.filter(
      (r) => (r.status || '').trim().toUpperCase() === 'TO BE DEPLOYED'
    ).length;
    const activeDeployments = agencyRecords.filter((r) => {
      const upper = (r.status || '').trim().toUpperCase();
      return upper === 'DEPLOY' || upper === 'DISPATCHED' || upper === 'ACCEPTED';
    }).length;
    const declined = agencyRecords.filter(
      (r) => (r.status || '').trim().toUpperCase() === 'DECLINED'
    ).length;
    return {
      submittedRequests,
      deployOrders,
      activeDeployments,
      declined,
    };
  }, [agencyRecords]);

  const filteredRecords = useMemo<DispatchRequestRecord[]>(() => {
    const byTab =
      filterTab === 'ADMIN_ORDERS'
        ? agencyRecords.filter(
            (r) =>
              (r.direction === 'ADMIN_ORDER' ||
                (r.status || '').trim().toUpperCase() === 'TO BE DEPLOYED') &&
              !isTerminalDispatchStatus(r.status)
          )
        : filterTab === 'UNIT_REQUESTS'
          ? agencyRecords.filter(
              (r) => r.direction === 'MEDIC_REQUEST' && !isTerminalDispatchStatus(r.status)
            )
          : filterTab === 'HISTORY'
            ? agencyRecords.filter((r) => isTerminalDispatchStatus(r.status))
            : agencyRecords.filter(
                (r) => !isTerminalDispatchStatus(r.status) && isActiveDispatchRecord(r)
              );

    const q = searchQuery.trim().toLowerCase();
    if (!q) return byTab;

    return byTab.filter((r) => {
      const gpsText = `${r.latitude ?? ''}, ${r.longitude ?? ''}`.toLowerCase();
      return (
        String(r.id ?? '').toLowerCase().includes(q) ||
        String(r.requestCode ?? '').toLowerCase().includes(q) ||
        String(r.title ?? '').toLowerCase().includes(q) ||
        String(r.locationLabel ?? '').toLowerCase().includes(q) ||
        gpsText.includes(q) ||
        String(r.status ?? '').toLowerCase().includes(q) ||
        String(r.requestedByName ?? '').toLowerCase().includes(q)
      );
    });
  }, [agencyRecords, filterTab, searchQuery]);

  const sortedFilteredRecords = useMemo<DispatchRequestRecord[]>(
    () => sortItemsDescendingByDate(filteredRecords, (r) => r.updatedAtUtc || r.createdAtUtc),
    [filteredRecords]
  );

  const pagination = usePagination(sortedFilteredRecords, {
    initialPage: 1,
    initialPageSize: 10,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
  });

  const handleAccept = async (record: DispatchRequestRecord): Promise<void> => {
    setBusyId(record.id);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    try {
      await respondToAdminDeployOrder(record.id, 'ACCEPT');
      showToast(`Accepted ${record.requestCode}. Unit DEPLOYED.`, 'success');
      void loadData(true);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to accept admin order.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRequestDecline = (record: DispatchRequestRecord): void => {
    void Haptics.selectionAsync();
    setDeclineError(null);
    setDeclineTarget(record);
  };

  const handleCancelDecline = (): void => {
    if (isSubmittingDecline) return;
    setDeclineTarget(null);
    setDeclineError(null);
  };

  const handleConfirmDecline = async (
    payload: DeclineDispatchConfirmPayload
  ): Promise<void> => {
    if (!declineTarget) return;
    const target = declineTarget;
    setIsSubmittingDecline(true);
    setBusyId(target.id);
    setDeclineError(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    try {
      const updated = await respondToAdminDeployOrder(target.id, 'DECLINE', {
        declineReason: payload.declineReason,
        isAutoDeclined: payload.isAutoDeclined,
        respondedByName: session?.fullName || agencyMeta.shortUnit,
      });
      setDeclineTarget(null);
      setDeclineError(null);
      setInspectedRecord((prev) => (prev && prev.id === updated.id ? updated : prev));
      showToast(
        payload.isAutoDeclined
          ? `Auto-declined ${target.requestCode} and notified Admin for rerouting.`
          : `Declined ${target.requestCode}. Reason logged for reassignment.`,
        'info'
      );
      void loadData(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to decline order.';
      setDeclineError(msg);
      showToast(msg, 'error');
    } finally {
      setIsSubmittingDecline(false);
      setBusyId(null);
    }
  };

  const handleMarkArrived = async (record: DispatchRequestRecord): Promise<void> => {
    setBusyId(record.id);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try {
      await updateDispatchRequestStatus(record.id, 'RESPONDED');
      showToast(`Marked ${record.requestCode} as RESPONDED on scene.`, 'success');
      void loadData(true);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update arrival status.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenClosure = (record: DispatchRequestRecord): void => {
    const matched =
      reports.find(
        (rep) =>
          rep.id === record.incidentId ||
          (Boolean(record.requestCode) && rep.referenceCode === record.requestCode)
      ) ?? null;
    if (matched) {
      setClosureTarget(matched);
      return;
    }
    if (record.incidentId) {
      const syntheticReport: ReportItem = {
        id: record.incidentId,
        referenceCode: record.requestCode || record.incidentId,
        reporterId: '',
        reporterName: record.requestedByName || 'Dispatch Command',
        reporterRole: 'Responder',
        title: record.title || 'Dispatched Incident',
        note: record.description || '',
        category: toIncidentCategory(record.category),
        severity: toIncidentSeverity(record.severity),
        status: 'Allocated',
        latitude: Number.isFinite(record.latitude) ? record.latitude : KATIPUNAN_BASE_COORDS.latitude,
        longitude: Number.isFinite(record.longitude) ? record.longitude : KATIPUNAN_BASE_COORDS.longitude,
        beaconCount: 0,
        locationLabel: record.locationLabel || 'Katipunan Municipal Sector',
        isHardwareGeolocated: false,
        isBlurry: false,
        requiresManualVerification: false,
        allocatedUnitId: record.allocatedUnitId ?? null,
        allocatedUnitCode: record.targetUnit || null,
        createdAt: record.createdAtUtc || new Date().toISOString(),
      };
      setClosureTarget(syntheticReport);
      return;
    }
    showToast('Select or link an active incident case before submitting closure.', 'warning');
  };

  const handleExchangeLocation = (): void => {
    void Haptics.selectionAsync();
    const raw = backupLocation.trim();
    if (!raw) {
      const plusFromGps = encodePlusCode(coords.latitude, coords.longitude, 11);
      const fromGps = exchangePlusCodeToLandmarkPurok(plusFromGps, coords);
      setExchangePreview(fromGps);
      setBackupLocation(fromGps.formattedAddress);
      setBackupCoordinates(`${fromGps.latitude.toFixed(6)}, ${fromGps.longitude.toFixed(6)}`);
      showToast('Resolved current GPS to Plus Code & Barangay.', 'info');
      return;
    }

    const leadingPlus = extractLeadingPlusCode(raw);
    const exchanged = leadingPlus
      ? exchangePlusCodeToLandmarkPurok(leadingPlus, coords)
      : exchangeLandmarkPurokToPlusCode(raw);

    if (exchanged.valid) {
      setExchangePreview(exchanged);
      setBackupLocation(exchanged.formattedAddress);
      setBackupCoordinates(`${exchanged.latitude.toFixed(6)}, ${exchanged.longitude.toFixed(6)}`);
      showToast(
        `Resolved: ${exchanged.shortPlusCode} (${exchanged.landmarkOrPurok})`,
        'success'
      );
    } else {
      setExchangePreview(null);
      showToast(
        'Enter a Katipunan Plus Code (e.g. G77M+VMP), Purok 1-7, or Barangay/Landmark.',
        'warning'
      );
    }
  };

  const handleEvidenceCaptured = async (
    capture: AntiSpoofIncidentCaptureResult
  ): Promise<void> => {
    const target = evidenceTarget;
    setEvidenceTarget(null);
    if (!target?.incidentId) {
      showToast('Missing linked incident ID for evidence upload.', 'warning');
      return;
    }
    setIsUploadingEvidence(true);
    try {
      await uploadReportEvidence(
        target.incidentId,
        capture.dataUrl,
        `${agency} scene evidence (${target.requestCode})`
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(`Evidence uploaded for ${target.requestCode}.`, 'success');
      void loadData(true);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to upload evidence photo.',
        'error'
      );
    } finally {
      setIsUploadingEvidence(false);
    }
  };

  const handleCloseBackupModal = (): void => {
    setBackupModalOpen(false);
    didInitBackupDefaultsRef.current = false;
  };

  const handleOpenFreshBackupModal = (): void => {
    setLinkedReportId(null);
    prefilledReportIdRef.current = null;
    didInitBackupDefaultsRef.current = false;
    setBackupTitle('');
    setBackupCode('');
    setBackupLocation('');
    setBackupCoordinates('');
    setExchangePreview(null);
    setBackupSeverity('Critical');
    setBackupNotes('');
    setBackupModalOpen(true);
  };

  const handleCreateBackup = async (): Promise<void> => {
    if (!backupTitle.trim() || !backupLocation.trim()) {
      showToast('Provide Incident Title and Plus Code / Barangay Location.', 'warning');
      return;
    }
    setIsSubmittingBackup(true);
    try {
      const linkedReport = linkedReportId
        ? reports.find((r) => r.id === linkedReportId)
        : undefined;

      const parsedCoords = parseCoordinatesInput(backupCoordinates);
      const leadingPlus = extractLeadingPlusCode(backupLocation.trim());
      const exchanged = leadingPlus
        ? exchangePlusCodeToLandmarkPurok(leadingPlus, coords)
        : exchangeLandmarkPurokToPlusCode(backupLocation.trim());

      const finalLat =
        parsedCoords?.latitude ??
        (exchanged.valid ? exchanged.latitude : undefined) ??
        linkedReport?.currentLatitude ??
        linkedReport?.latitude ??
        coords.latitude;
      const finalLng =
        parsedCoords?.longitude ??
        (exchanged.valid ? exchanged.longitude : undefined) ??
        linkedReport?.currentLongitude ??
        linkedReport?.longitude ??
        coords.longitude;

      const resolvedLocation = buildLocationPayloadWithLandmarkPurok({
        plusCode:
          exchanged.valid
            ? exchanged.shortPlusCode
            : encodePlusCode(finalLat, finalLng, 11),
        landmarkOrPurok: exchanged.valid ? exchanged.landmarkOrPurok : backupLocation.trim(),
        barangay: exchanged.valid ? exchanged.barangay : undefined,
        latitude: finalLat,
        longitude: finalLng,
      });

      const resolvedCode =
        backupCode.trim() ||
        `${agencyMeta.codePrefix}-${Date.now().toString().slice(-6)}`;

      await createMedicDispatchRequest({
        incidentId: linkedReport?.id,
        incidentCode: resolvedCode,
        incidentTitle: backupTitle.trim(),
        category: linkedReport?.category || agencyMeta.defaultCategory,
        severity: backupSeverity,
        location: resolvedLocation,
        latitude: finalLat,
        longitude: finalLng,
        originUnit: agency,
        targetUnit: backupTargetUnit,
        responderName: session?.fullName || `${agencyMeta.shortUnit}`,
        direction: 'MEDIC_REQUEST',
        status: 'PENDING',
        notes: backupNotes.trim() || 'Field backup unit requested.',
      });

      setBackupModalOpen(false);
      setLinkedReportId(null);
      setBackupTitle('');
      setBackupCode('');
      setBackupLocation('');
      setBackupCoordinates('');
      setExchangePreview(null);
      setBackupNotes('');
      prefilledReportIdRef.current = null;
      didInitBackupDefaultsRef.current = false;
      showToast('Backup dispatch request submitted to LDRRMO.', 'success');
      void loadData(true);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to create backup request.',
        'error'
      );
    } finally {
      setIsSubmittingBackup(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title="Request & Deploy"
        subtitle={`${agencyMeta.label} · ${agencyMeta.shortUnit}`}
        rightElement={
          <View style={styles.headerRight}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to incidents"
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace('/(responder)/incidents')
              }
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={18} color={COLORS.textOnDark} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Request backup unit"
              onPress={handleOpenFreshBackupModal}
              style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
            >
              <Plus size={18} color={COLORS.onPrimary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh dispatch requests"
              onPress={() => {
                setIsRefreshing(true);
                void loadData(true);
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <RefreshCw size={18} color={COLORS.textOnDark} />
            </Pressable>
          </View>
        }
      />

      {/* Filter Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[
          styles.filterBar,
          {
            maxWidth: layout.contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: layout.fluidPad,
          },
        ]}
        contentContainerStyle={styles.filterContent}
      >
        {(
          [
            { key: 'ACTIVE', label: `All ${agency} (${agencyRecords.length})` },
            { key: 'UNIT_REQUESTS', label: `My ${agency} Requests` },
            { key: 'ADMIN_ORDERS', label: 'Admin Deploy Orders' },
            { key: 'HISTORY', label: 'History' },
          ] as const
        ).map((tab) => {
          const active = filterTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="button"
              onPress={() => setFilterTab(tab.key)}
              style={({ pressed }) => [
                styles.filterChip,
                active && styles.filterChipActive,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { fontSize: layout.fluidXs },
                  active && styles.filterChipTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          buildFluidContainerStyle(layout),
          { paddingBottom: SPACING.xl },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              void loadData(true);
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Agency Badge & 4 KPI Summary Cards matching Web RequestDeployPage */}
        <ClayCard style={styles.agencyHeaderCard}>
          <View style={styles.agencyBadgeRow}>
            <View style={styles.agencyBadgePill}>
              {agency === 'FIRE' ? (
                <Flame size={15} color={COLORS.agencyFire} />
              ) : agency === 'PNP' ? (
                <Shield size={15} color={COLORS.agencyPnp} />
              ) : (
                <Ambulance size={15} color={COLORS.agencyRhu} />
              )}
              <Text style={[styles.agencyBadgeText, { fontSize: layout.fluidXs }]}>
                {agencyMeta.label}
              </Text>
            </View>
            <Text style={[styles.agencyUnitSub, { fontSize: layout.fluidXs }]}>
              {agencyMeta.shortUnit}
            </Text>
          </View>
        </ClayCard>

        <View style={styles.kpiGrid}>
          {(
            [
              {
                key: 'submitted',
                label: 'Submitted Requests',
                value: kpiCounts.submittedRequests,
                icon: <Clock size={16} color={COLORS.surfaceHigh} />,
                color: COLORS.surfaceHigh,
              },
              {
                key: 'orders',
                label: 'Deploy Orders',
                value: kpiCounts.deployOrders,
                icon: <Radio size={16} color={COLORS.agencyPnp} />,
                color: COLORS.surfaceHigh,
              },
              {
                key: 'active',
                label: 'Active Deployments',
                value: kpiCounts.activeDeployments,
                icon: <CheckCircle2 size={16} color={COLORS.successDark} />,
                color: COLORS.successDark,
              },
              {
                key: 'declined',
                label: 'Declined',
                value: kpiCounts.declined,
                icon: <XCircle size={16} color={COLORS.errorContainer} />,
                color: COLORS.errorContainer,
              },
            ] as const
          ).map((kpi) => (
            <ClayCard
              key={kpi.key}
              variant="ivory"
              style={[
                styles.kpiCard,
                layout.isTablet ? styles.kpiCardQuarter : styles.kpiCardHalf,
              ]}
            >
              <View style={styles.kpiTopRow}>
                <Text style={[styles.kpiLabel, { fontSize: layout.fluidXs }]} numberOfLines={2}>
                  {kpi.label}
                </Text>
                <View style={styles.kpiIconBox}>{kpi.icon}</View>
              </View>
              <Text style={[styles.kpiValue, { fontSize: layout.fluidHeader, color: kpi.color }]}>
                {kpi.value}
              </Text>
            </ClayCard>
          ))}
        </View>

        {/* Search Bar & View Toggle */}
        <View
          style={[
            styles.searchToolbarRow,
            layout.isCompactPhone && styles.searchToolbarColumn,
          ]}
        >
          <View style={[styles.searchBar, layout.isCompactPhone && styles.searchBarCompact]}>
            <Search size={16} color={COLORS.ivorySubtleInk} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search code, title, location, GPS, status..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              style={[styles.searchInput, { fontSize: layout.fluidSm }]}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setSearchQuery('')}
                style={styles.clearSearchBtn}
              >
                <X size={15} color={COLORS.surfaceHigh} />
              </Pressable>
            )}
          </View>

          <View style={styles.viewToggleGroup}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: viewMode === 'card' }}
              onPress={() => {
                void Haptics.selectionAsync();
                setViewMode('card');
              }}
              style={({ pressed }) => [
                styles.viewToggleBtn,
                viewMode === 'card' && styles.viewToggleBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <LayoutGrid
                size={14}
                color={viewMode === 'card' ? COLORS.ivoryCard : COLORS.surfaceHigh}
              />
              <Text
                style={[
                  styles.viewToggleText,
                  { fontSize: layout.fluidXs },
                  viewMode === 'card' && styles.viewToggleTextActive,
                ]}
              >
                Card
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: viewMode === 'table' }}
              onPress={() => {
                void Haptics.selectionAsync();
                setViewMode('table');
              }}
              style={({ pressed }) => [
                styles.viewToggleBtn,
                viewMode === 'table' && styles.viewToggleBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Table2
                size={14}
                color={viewMode === 'table' ? COLORS.ivoryCard : COLORS.surfaceHigh}
              />
              <Text
                style={[
                  styles.viewToggleText,
                  { fontSize: layout.fluidXs },
                  viewMode === 'table' && styles.viewToggleTextActive,
                ]}
              >
                Table
              </Text>
            </Pressable>
          </View>
        </View>

        {loadError ? (
          <ClayCard style={styles.errorCard}>
            <View style={styles.errorRow}>
              <AlertTriangle size={18} color={COLORS.errorContainer} />
              <Text style={[styles.errorTitle, { fontSize: layout.fluidSm }]}>
                {loadError}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void loadData()}
                style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.retryBtnText}>RETRY</Text>
              </Pressable>
            </View>
          </ClayCard>
        ) : null}

        {isLoading ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={[styles.loaderText, { fontSize: layout.fluidSm }]}>
              Syncing dispatch ledger...
            </Text>
          </View>
        ) : filteredRecords.length === 0 ? (
          <ClayCard style={styles.emptyCard}>
            <Text style={[styles.emptyTitle, { fontSize: layout.fluidBase }]}>
              {loadError ? 'Dispatch ledger unavailable' : 'No dispatch records'}
            </Text>
            <Text style={[styles.emptySub, { fontSize: layout.fluidSm }]}>
              Tap + for backup
            </Text>
          </ClayCard>
        ) : viewMode === 'table' ? (
          <ClayCard variant="ivory" style={styles.tableCard}>
            <View style={styles.tableHeaderRow}>
              <Text style={[styles.tableTh, styles.colRef, { fontSize: layout.fluidXs }]}>
                Ref
              </Text>
              <Text style={[styles.tableTh, styles.colTitle, { fontSize: layout.fluidXs }]}>
                Title
              </Text>
              <Text style={[styles.tableTh, styles.colStatus, { fontSize: layout.fluidXs }]}>
                Status
              </Text>
              <Text style={[styles.tableTh, styles.colAction, { fontSize: layout.fluidXs }]}>
                Action
              </Text>
            </View>
            {pagination.paginatedItems.map((record) => {
              const upperStatus = (record.status || '').trim().toUpperCase();
              const isAdminOrder = record.direction === 'ADMIN_ORDER';
              const canRespond =
                isAdminOrder &&
                (upperStatus === 'TO BE DEPLOYED' ||
                  upperStatus === 'PENDING' ||
                  upperStatus === 'APPROVED');
              const isEnRoute =
                upperStatus === 'DEPLOY' ||
                upperStatus === 'DISPATCHED' ||
                upperStatus === 'ACCEPTED';
              const isOnScene = upperStatus === 'RESPONDED';
              const busy = busyId === record.id;
              const statusLabel =
                upperStatus === 'PENDING' ? 'SUBMITTED' : upperStatus || 'PENDING';

              return (
                <View key={record.id} style={styles.tableRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setInspectedRecord(record)}
                    style={({ pressed }) => [styles.tableRowPressArea, pressed && styles.pressed]}
                  >
                    <View style={[styles.tableTd, styles.colRef]}>
                      <Text
                        style={[styles.tableRefText, { fontSize: layout.fluidXs }]}
                        numberOfLines={1}
                      >
                        {record.requestCode || record.id}
                      </Text>
                      <Text
                        style={[styles.tableSubText, { fontSize: layout.fluidXs }]}
                        numberOfLines={1}
                      >
                        {isAdminOrder ? 'ORDER' : 'REQ'}
                      </Text>
                    </View>

                    <View style={[styles.tableTd, styles.colTitle]}>
                      <Text
                        style={[styles.tableTitleText, { fontSize: layout.fluidXs }]}
                        numberOfLines={2}
                      >
                        {record.title}
                      </Text>
                      <Text
                        style={[styles.tableSubText, { fontSize: layout.fluidXs }]}
                        numberOfLines={1}
                      >
                        {record.locationLabel || 'Katipunan Sector'}
                      </Text>
                    </View>

                    <View style={[styles.tableTd, styles.colStatus]}>
                      <StatusPill
                        label={statusLabel}
                        tone={resolveStatusTone(record.status)}
                        surface="light"
                      />
                    </View>
                  </Pressable>

                  <View style={[styles.tableTd, styles.colAction]}>
                    {canRespond ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void handleAccept(record)}
                        style={({ pressed }) => [
                          styles.tableActionBtn,
                          styles.tableActionGreen,
                          busy && styles.disabledBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={[styles.tableActionBtnText, { fontSize: layout.fluidXs }]}>
                          Accept
                        </Text>
                      </Pressable>
                    ) : isEnRoute ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void handleMarkArrived(record)}
                        style={({ pressed }) => [
                          styles.tableActionBtn,
                          styles.tableActionGreen,
                          busy && styles.disabledBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={[styles.tableActionBtnText, { fontSize: layout.fluidXs }]}>
                          Arrived
                        </Text>
                      </Pressable>
                    ) : isOnScene || !isTerminalDispatchStatus(record.status) ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => handleOpenClosure(record)}
                        style={({ pressed }) => [
                          styles.tableActionBtn,
                          busy && styles.disabledBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={[styles.tableActionBtnText, { fontSize: layout.fluidXs }]}>
                          Close
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setInspectedRecord(record)}
                        style={({ pressed }) => [styles.tableInspectBtn, pressed && styles.pressed]}
                      >
                        <Eye size={13} color={COLORS.surfaceHigh} />
                        <Text style={[styles.tableInspectBtnText, { fontSize: layout.fluidXs }]}>
                          View
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })}
          </ClayCard>
        ) : (
          pagination.paginatedItems.map((record) => {
            const upperStatus = (record.status || '').trim().toUpperCase();
            const isPendingUnitRequest =
              record.direction === 'MEDIC_REQUEST' && upperStatus === 'PENDING';
            const cardShowsClosureButton =
              upperStatus === 'DEPLOY' ||
              upperStatus === 'DISPATCHED' ||
              upperStatus === 'ACCEPTED' ||
              upperStatus === 'RESPONDED';
            const canAddEvidence = Boolean(record.incidentId) && cardShowsClosureButton;
            return (
              <View key={record.id} style={styles.recordGroup}>
                <DispatchOrderCard
                  record={record}
                  unitCoords={{ latitude: coords.latitude, longitude: coords.longitude }}
                  busy={busyId === record.id}
                  onAccept={(r) => void handleAccept(r)}
                  onDecline={(r) => handleRequestDecline(r)}
                  onMarkArrived={(r) => void handleMarkArrived(r)}
                  onOpenNav={(r) =>
                    router.push({
                      pathname: '/(responder)/navigation-gis',
                      params: { reportId: r.incidentId ?? '', dispatchId: r.id },
                    })
                  }
                  onOpenClosure={handleOpenClosure}
                />
                <View style={styles.recordUtilityRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setInspectedRecord(record)}
                    style={({ pressed }) => [styles.utilityBtn, pressed && styles.pressed]}
                  >
                    <Eye size={15} color={COLORS.surfaceHigh} />
                    <Text style={[styles.utilityBtnText, { fontSize: layout.fluidXs }]}>
                      Inspect
                    </Text>
                  </Pressable>
                  {canAddEvidence && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={isUploadingEvidence}
                      onPress={() => setEvidenceTarget(record)}
                      style={({ pressed }) => [
                        styles.utilityBtnPrimary,
                        isUploadingEvidence && styles.disabledBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      {isUploadingEvidence ? (
                        <ActivityIndicator size="small" color={COLORS.ivoryCard} />
                      ) : (
                        <Camera size={15} color={COLORS.ivoryCard} />
                      )}
                      <Text style={[styles.utilityBtnPrimaryText, { fontSize: layout.fluidXs }]}>
                        Add Evidence
                      </Text>
                    </Pressable>
                  )}
                  {!isTerminalDispatchStatus(record.status) && !cardShowsClosureButton && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleOpenClosure(record)}
                      style={({ pressed }) => [styles.utilityBtnPrimary, pressed && styles.pressed]}
                    >
                      <CheckCircle2 size={15} color={COLORS.ivoryCard} />
                      <Text style={[styles.utilityBtnPrimaryText, { fontSize: layout.fluidXs }]}>
                        Submit Closure
                      </Text>
                    </Pressable>
                  )}
                </View>
                {isPendingUnitRequest ? (
                  <View style={styles.pendingApprovalStrip}>
                    <Clock size={14} color={COLORS.warning} />
                    <Text style={[styles.pendingApprovalText, { fontSize: layout.fluidXs }]}>
                      Pending Admin approval
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })
        )}

        {filteredRecords.length > 0 ? (
          <PaginationBar
            currentPage={pagination.currentPage}
            pageSize={pagination.pageSize}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            canPrevPage={pagination.canPrevPage}
            canNextPage={pagination.canNextPage}
            pageSizeOptions={pagination.pageSizeOptions}
            onPrevPage={pagination.prevPage}
            onNextPage={pagination.nextPage}
            onChangePageSize={pagination.setPageSize}
          />
        ) : null}
      </ScrollView>

      {/* Inspect Detail Modal */}
      <Modal
        visible={Boolean(inspectedRecord)}
        transparent
        animationType="fade"
        onRequestClose={() => setInspectedRecord(null)}
      >
        {inspectedRecord && (
          <View style={styles.dialogBackdrop}>
            <View
              style={[
                styles.dialogShell,
                { maxWidth: layout.contentMaxWidth },
              ]}
            >
              <View style={styles.dialogHeader}>
                <View style={styles.modalHeaderCol}>
                  <Text style={[styles.dialogEyebrow, { fontSize: layout.fluidXs }]}>
                    {inspectedRecord.direction === 'MEDIC_REQUEST'
                      ? agencyMeta.requestBadge
                      : 'ADMIN DEPLOY ORDER'}
                  </Text>
                  <Text
                    style={[styles.dialogTitle, { fontSize: layout.fluidTitle }]}
                    numberOfLines={1}
                  >
                    {inspectedRecord.requestCode} — {inspectedRecord.title}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close inspect modal"
                  onPress={() => setInspectedRecord(null)}
                  style={({ pressed }) => [styles.dialogCloseBtn, pressed && styles.pressed]}
                >
                  <X size={20} color={COLORS.surfaceHigh} />
                </Pressable>
              </View>

              <ScrollView
                contentContainerStyle={[
                  styles.dialogBody,
                  { paddingBottom: SPACING.lg },
                ]}
              >
                <View style={styles.inspectTopBadges}>
                  <StatusPill
                    label={
                      (inspectedRecord.status || 'PENDING').toUpperCase() === 'PENDING'
                        ? 'SUBMITTED'
                        : (inspectedRecord.status || '').toUpperCase()
                    }
                    tone={resolveStatusTone(inspectedRecord.status)}
                    surface="light"
                  />
                  <View style={styles.severityPill}>
                    <Text style={[styles.severityPillText, { fontSize: layout.fluidXs }]}>
                      Severity: {toIncidentSeverity(inspectedRecord.severity)}
                    </Text>
                  </View>
                </View>

                <View style={styles.inspectWell}>
                  <View style={styles.inspectWellRow}>
                    <MapPin size={15} color={COLORS.surfaceHigh} />
                    <Text style={[styles.inspectWellText, { fontSize: layout.fluidSm }]}>
                      {inspectedRecord.locationLabel || 'Katipunan Municipal Sector'}
                    </Text>
                  </View>
                  <View style={styles.inspectWellRow}>
                    <Crosshair size={15} color={COLORS.surfaceHigh} />
                    <Text style={[styles.inspectWellText, { fontSize: layout.fluidXs }]}>
                      GPS: {inspectedRecord.latitude.toFixed(6)}, {inspectedRecord.longitude.toFixed(6)}
                    </Text>
                  </View>
                  <View style={styles.inspectWellRow}>
                    <Clock size={15} color={COLORS.ivorySubtleInk} />
                    <Text style={[styles.inspectWellText, { fontSize: layout.fluidXs }]}>
                      Route: {inspectedRecord.originUnit} {'->'} {inspectedRecord.targetUnit} · By{' '}
                      {inspectedRecord.requestedByName || 'Command Center'}
                    </Text>
                  </View>
                </View>

                {inspectedRecord.description ? (
                  <View style={styles.inspectWell}>
                    <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                      FIELD NOTES
                    </Text>
                    <Text style={[styles.inspectWellText, { fontSize: layout.fluidSm }]}>
                      {inspectedRecord.description}
                    </Text>
                  </View>
                ) : null}

                {(inspectedRecord.status || '').trim().toUpperCase() === 'DECLINED' &&
                Boolean(inspectedRecord.declineReason?.trim()) ? (
                  <View style={styles.inspectDeclineWell}>
                    <View style={styles.inspectDeclineHeader}>
                      <View style={styles.inspectDeclineTitleRow}>
                        <XCircle size={15} color={COLORS.lightRoseInk} />
                        <Text style={[styles.inspectDeclineLabel, { fontSize: layout.fluidXs }]}>
                          DECLINE REASON
                        </Text>
                      </View>
                      {Boolean(inspectedRecord.isAutoDeclined) && (
                        <View style={styles.inspectAutoDeclineBadge}>
                          <CornerUpLeft size={12} color={COLORS.lightAmberInk} />
                          <Text
                            style={[
                              styles.inspectAutoDeclineBadgeText,
                              { fontSize: layout.fluidXs },
                            ]}
                          >
                            Auto-declined
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.inspectWellText, { fontSize: layout.fluidSm }]}>
                      {inspectedRecord.declineReason?.trim()}
                    </Text>
                  </View>
                ) : null}

                {inspectedRecord.direction === 'ADMIN_ORDER' &&
                  ((inspectedRecord.status || '').trim().toUpperCase() === 'TO BE DEPLOYED' ||
                    (inspectedRecord.status || '').trim().toUpperCase() === 'PENDING' ||
                    (inspectedRecord.status || '').trim().toUpperCase() === 'APPROVED') && (
                    <View style={styles.dialogActionRow}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busyId === inspectedRecord.id}
                        onPress={() => {
                          const target = inspectedRecord;
                          setInspectedRecord(null);
                          void handleAccept(target);
                        }}
                        style={({ pressed }) => [
                          styles.dialogApproveBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <CheckCircle2 size={16} color={COLORS.ivoryCard} />
                        <Text style={[styles.submitBackupText, { fontSize: layout.fluidSm }]}>
                          Accept Order
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busyId === inspectedRecord.id}
                        onPress={() => {
                          const target = inspectedRecord;
                          setInspectedRecord(null);
                          handleRequestDecline(target);
                        }}
                        style={({ pressed }) => [
                          styles.dialogDeclineBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <XCircle size={16} color={COLORS.ivoryCard} />
                        <Text style={[styles.submitBackupText, { fontSize: layout.fluidSm }]}>
                          Decline
                        </Text>
                      </Pressable>
                    </View>
                  )}

                {Boolean(inspectedRecord.incidentId) && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={isUploadingEvidence}
                    onPress={() => {
                      const target = inspectedRecord;
                      setInspectedRecord(null);
                      setEvidenceTarget(target);
                    }}
                    style={({ pressed }) => [styles.submitBackupBtn, pressed && styles.pressed]}
                  >
                    <Camera size={16} color={COLORS.ivoryCard} />
                    <Text style={[styles.submitBackupText, { fontSize: layout.fluidBase }]}>
                      Add Evidence
                    </Text>
                  </Pressable>
                )}
              </ScrollView>
            </View>
          </View>
        )}
      </Modal>

      {/* Request Backup Modal */}
      <Modal
        visible={backupModalOpen}
        transparent
        animationType="fade"
        onRequestClose={handleCloseBackupModal}
      >
        <KeyboardAvoidingView
          style={styles.dialogBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.dialogShell,
              { maxWidth: layout.contentMaxWidth },
            ]}
          >
            <View style={styles.dialogHeader}>
              <View style={styles.modalHeaderCol}>
                <Text style={[styles.dialogTitle, { fontSize: layout.fluidTitle }]}>
                  {`Request Deploy (${agency})`}
                </Text>
                <Text style={[styles.dialogSubtitle, { fontSize: layout.fluidXs }]}>
                  Routes to LDRRMO Admin for approval.
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close request deploy modal"
                onPress={handleCloseBackupModal}
                style={({ pressed }) => [styles.dialogCloseBtn, pressed && styles.pressed]}
              >
                <X size={20} color={COLORS.surfaceHigh} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={[
                styles.dialogBody,
                { paddingBottom: SPACING.lg },
              ]}
            >
              <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                Incident Title *
              </Text>
              <TextInput
                value={backupTitle}
                onChangeText={setBackupTitle}
                placeholder={`e.g., ${agencyMeta.defaultCategory}`}
                placeholderTextColor={COLORS.ivorySubtleInk}
                style={[styles.input, { fontSize: layout.fluidBase }]}
              />

              <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                Reference Code
              </Text>
              <TextInput
                value={backupCode}
                onChangeText={setBackupCode}
                placeholder="Auto-generated if blank"
                placeholderTextColor={COLORS.ivorySubtleInk}
                style={[styles.input, { fontSize: layout.fluidBase }]}
              />

              <View style={styles.locationLabelRow}>
                <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                  Plus Code / Barangay Location *
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={handleExchangeLocation}
                  style={({ pressed }) => [styles.exchangeBtn, pressed && styles.pressed]}
                >
                  <Crosshair size={13} color={COLORS.surfaceHigh} />
                  <Text style={[styles.exchangeBtnText, { fontSize: layout.fluidXs }]}>
                    Exchange Code / Landmark
                  </Text>
                </Pressable>
              </View>
              <TextInput
                value={backupLocation}
                onChangeText={setBackupLocation}
                placeholder="e.g., G77M+VMP, Barangay Dos (Poblacion), Katipunan"
                placeholderTextColor={COLORS.ivorySubtleInk}
                style={[styles.input, { fontSize: layout.fluidBase }]}
              />
              {exchangePreview && exchangePreview.valid && (
                <View style={styles.exchangePreviewBox}>
                  <Text style={[styles.exchangePreviewText, { fontSize: layout.fluidXs }]}>
                    {`${exchangePreview.shortPlusCode} <-> ${exchangePreview.landmarkOrPurok}, ${exchangePreview.barangay}`}
                  </Text>
                </View>
              )}

              <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                Severity
              </Text>
              <View style={styles.chipRow}>
                {ALL_SEVERITIES.map((sev) => {
                  const active = backupSeverity === sev;
                  return (
                    <Pressable
                      key={sev}
                      accessibilityRole="button"
                      onPress={() => setBackupSeverity(sev)}
                      style={({ pressed }) => [
                        styles.unitChip,
                        layout.isCompactPhone && styles.unitChipCompact,
                        active && styles.unitChipActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.unitChipText,
                          { fontSize: layout.fluidXs },
                          active && styles.unitChipTextActive,
                        ]}
                      >
                        {sev}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                GPS Coordinates (Optional)
              </Text>
              <TextInput
                value={backupCoordinates}
                onChangeText={setBackupCoordinates}
                placeholder={`${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`}
                placeholderTextColor={COLORS.ivorySubtleInk}
                style={[styles.input, { fontSize: layout.fluidBase }]}
              />

              <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                Target Agency / Command
              </Text>
              <View style={styles.chipRow}>
                {(['LDRRMO', 'RHU', 'FIRE', 'PNP'] as const).map((unit) => {
                  const active = backupTargetUnit === unit;
                  return (
                    <Pressable
                      key={unit}
                      accessibilityRole="button"
                      onPress={() => setBackupTargetUnit(unit)}
                      style={({ pressed }) => [
                        styles.unitChip,
                        layout.isCompactPhone && styles.unitChipCompact,
                        active && styles.unitChipActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.unitChipText,
                          { fontSize: layout.fluidXs },
                          active && styles.unitChipTextActive,
                        ]}
                      >
                        {unit}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                Field Notes
              </Text>
              <TextInput
                multiline
                numberOfLines={4}
                value={backupNotes}
                onChangeText={setBackupNotes}
                placeholder="Scene status, hazards, and required gear..."
                placeholderTextColor={COLORS.ivorySubtleInk}
                style={[styles.input, styles.textArea, { fontSize: layout.fluidBase }]}
                textAlignVertical="top"
              />

              <Pressable
                accessibilityRole="button"
                disabled={isSubmittingBackup}
                onPress={() => void handleCreateBackup()}
                style={({ pressed }) => [
                  styles.submitBackupBtn,
                  isSubmittingBackup && styles.disabledBtn,
                  pressed && styles.pressed,
                ]}
              >
                {isSubmittingBackup ? (
                  <ActivityIndicator color={COLORS.ivoryCard} />
                ) : (
                  <Send size={16} color={COLORS.ivoryCard} />
                )}
                <Text style={[styles.submitBackupText, { fontSize: layout.fluidBase }]}>
                  {isSubmittingBackup ? 'Submitting...' : 'Submit Request'}
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <AntiSpoofIncidentCamera
        visible={Boolean(evidenceTarget)}
        onClose={() => setEvidenceTarget(null)}
        onCapture={(capture) => void handleEvidenceCaptured(capture)}
      />

      <DeclineDispatchModal
        visible={Boolean(declineTarget)}
        orderTitle={declineTarget?.title || 'Dispatch Order'}
        orderCode={declineTarget?.requestCode || undefined}
        targetUnit={declineTarget?.targetUnit || undefined}
        callerUnit={session?.unit || agency}
        category={declineTarget?.category ?? null}
        submitting={isSubmittingDecline}
        errorMessage={declineError}
        onCancel={handleCancelDecline}
        onConfirm={handleConfirmDecline}
      />

      <ClosureEvidenceModal
        isOpen={Boolean(closureTarget)}
        onClose={() => setClosureTarget(null)}
        incident={closureTarget}
        responderUnit={agency}
        onLoadColleagues={loadUnitColleagues}
        onSubmitEvidence={submitClosureEvidenceAction}
        onSubmitted={() => {
          setClosureTarget(null);
          void loadData(true);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  iconBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    maxHeight: TOUCH_MIN + 12,
    paddingHorizontal: SPACING.md,
  },
  filterContent: {
    gap: SPACING.xs,
    alignItems: 'center',
    paddingVertical: 4,
  },
  filterChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceContainer,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  filterChipTextActive: {
    color: COLORS.onPrimary,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  loaderBox: {
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  loaderText: {
    fontSize: 13,
    color: COLORS.textMutedOnDark,
  },
  emptyCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    color: COLORS.ivorySubtleInk,
  },
  errorCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.errorContainer,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  errorTitle: {
    flex: 1,
    minWidth: 0,
    fontWeight: '700',
    color: COLORS.errorContainer,
  },
  retryBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  recordGroup: {
    gap: 6,
  },
  pendingApprovalStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.md,
    backgroundColor: COLORS.warningDark,
    borderWidth: 1,
    borderColor: COLORS.warning,
  },
  pendingApprovalText: {
    fontWeight: '800',
    color: COLORS.warning,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.md,
    backgroundColor: COLORS.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceHighest,
  },
  modalTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.textOnDark,
  },
  modalBody: {
    padding: SPACING.md,
  },
  modalCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
    marginTop: 4,
  },
  input: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    backgroundColor: COLORS.ivoryCream,
    paddingHorizontal: SPACING.md,
    fontSize: 14,
    color: COLORS.ivoryInk,
  },
  textArea: {
    minHeight: 96,
    paddingVertical: SPACING.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  unitChip: {
    minWidth: 0,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unitChipCompact: {
    flexGrow: 1,
  },
  unitChipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  unitChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  unitChipTextActive: {
    color: COLORS.ivoryCard,
  },
  submitBackupBtn: {
    minHeight: TOUCH_MIN + 6,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: SPACING.sm,
  },
  submitBackupText: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  disabledBtn: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
  agencyHeaderCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.sm + 2,
  },
  agencyBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  agencyBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  agencyBadgeText: {
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  agencyUnitSub: {
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: SPACING.xs + 2,
  },
  kpiCard: {
    padding: SPACING.sm + 2,
    gap: 4,
  },
  kpiCardHalf: {
    width: '48.5%',
  },
  kpiCardQuarter: {
    width: '23.8%',
  },
  kpiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  kpiLabel: {
    flex: 1,
    minWidth: 0,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  kpiIconBox: {
    width: 28,
    height: 28,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: {
    fontWeight: '900',
  },
  searchToolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  searchToolbarColumn: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  searchBar: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    gap: SPACING.xs,
  },
  searchBarCompact: {
    flex: 0,
    width: '100%',
  },
  viewToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    padding: 3,
    gap: 3,
  },
  viewToggleBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  viewToggleBtnActive: {
    backgroundColor: COLORS.surfaceHigh,
  },
  viewToggleText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  viewToggleTextActive: {
    color: COLORS.ivoryCard,
  },
  tableCard: {
    padding: 0,
    overflow: 'hidden',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    gap: 6,
  },
  tableTh: {
    fontWeight: '900',
    color: COLORS.surfaceHigh,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tableRow: {
    minHeight: TOUCH_MIN + 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryCream,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
    gap: 6,
  },
  tableRowPressArea: {
    flex: 3.4,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tableTd: {
    minWidth: 0,
    justifyContent: 'center',
    gap: 2,
  },
  colRef: {
    flex: 0.9,
  },
  colTitle: {
    flex: 1.45,
  },
  colStatus: {
    flex: 1.05,
  },
  colAction: {
    flex: 0.9,
    alignItems: 'flex-end',
  },
  tableRefText: {
    fontWeight: '900',
    color: COLORS.surfaceHigh,
    fontFamily: 'monospace',
  },
  tableTitleText: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  tableSubText: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  tableActionBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableActionGreen: {
    backgroundColor: COLORS.successDark,
  },
  tableActionBtnText: {
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  tableInspectBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tableInspectBtnText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  dialogShell: {
    width: '100%',
    maxHeight: '90%',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    overflow: 'hidden',
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    gap: SPACING.sm,
  },
  dialogEyebrow: {
    fontWeight: '800',
    color: COLORS.mutedCherry,
    letterSpacing: 0.6,
  },
  dialogTitle: {
    fontWeight: '900',
    color: COLORS.cherry,
  },
  dialogSubtitle: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  dialogCloseBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogBody: {
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  dialogActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  dialogApproveBtn: {
    flex: 1,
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
  dialogDeclineBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.errorContainer,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: TOUCH_MIN,
    color: COLORS.ivoryInk,
  },
  clearSearchBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -SPACING.sm,
  },
  recordUtilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  utilityBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  utilityBtnText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  utilityBtnPrimary: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    borderWidth: 1,
    borderColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  utilityBtnPrimaryText: {
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  modalHeaderCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  modalEyebrow: {
    fontWeight: '800',
    color: COLORS.primary,
    letterSpacing: 0.6,
  },
  modalSubtitle: {
    fontWeight: '600',
    color: COLORS.textMutedOnDark,
  },
  inspectTopBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  severityPill: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  severityPillText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  inspectWell: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
    gap: 6,
  },
  inspectWellRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inspectWellText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  inspectDeclineWell: {
    backgroundColor: COLORS.lightRoseSoftBg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    padding: SPACING.sm,
    gap: 6,
  },
  inspectDeclineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  inspectDeclineTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  inspectDeclineLabel: {
    fontWeight: '900',
    color: COLORS.lightRoseInk,
    letterSpacing: 0.4,
  },
  inspectAutoDeclineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.lightAmberBg,
    borderWidth: 1,
    borderColor: COLORS.lightAmberBorder,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  inspectAutoDeclineBadgeText: {
    fontWeight: '800',
    color: COLORS.lightAmberInk,
  },
  locationLabelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  exchangeBtn: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  exchangeBtnText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  exchangePreviewBox: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceHigh,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
  },
  exchangePreviewText: {
    fontWeight: '700',
    color: COLORS.surfaceHigh,
  },
});

export default ResponderRequestDeployScreen;
