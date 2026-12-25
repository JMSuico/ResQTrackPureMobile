// [Layer: App/Responder]
// incidents.tsx -- Stitch Tab 1: Responder Unit Card, 3-Column Telemetry, Priority Hero Card, Queue & Quick Actions.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Crosshair,
  Eye,
  FileCheck2,
  Flame,
  Image as ImageIcon,
  LayoutGrid,
  Lock,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Table2,
  User,
  Users,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import { ClayCard } from '@/Shared/ClayCard';
import { ClayButton } from '@/Shared/ClayButton';
import { StatusPill, type StatusPillTone } from '@/Shared/StatusPill';
import { PaginationBar } from '@/Shared/PaginationBar';
import { BarGraphChart } from '@/Shared/Charts/BarGraphChart';
import { HeatmapChart } from '@/Shared/Charts/HeatmapChart';
import { PoliceBlotterModal } from '@/Features/Tactical/Components/PoliceBlotterModal';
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
import {
  getAgencyReports,
  getReportEvidences,
  uploadReportEvidence,
  type ReportEvidenceItem,
} from '@/Endpoints/reportsApi';
import { onResponderMessage } from '@/Endpoints/signalrClient';
import { fetchMessageChannels } from '@/Features/Responder/Endpoints/messagesApi';
import {
  createMedicDispatchRequest,
  getDispatchRequests,
  getDutyRoster,
  getPoliceBlotters,
  respondToAdminDeployOrder,
  updateDispatchRequestStatus,
  updateDutyStatus,
  type PoliceBlotterEntry,
} from '@/Features/Responder/Endpoints/responderOpsApi';
import {
  KATIPUNAN_BASE_COORDS,
  calculateDynamicEtaMinutes,
  calculateHaversineDistanceKm,
  isValidGeoCoords,
} from '@/Libs/Domain/mapAccuracy';
import {
  isIncidentVisibleToViewer,
  resolvePointerCategory,
} from '@/Libs/Domain/radarPointerCategories';
import {
  classifyDispatchAgency,
  isActiveDispatchRecord,
  isTerminalDispatchStatus,
} from '@/Libs/Domain/dispatchStateHelpers';
import {
  buildSameOriginImageSource,
  openPhoneDialerSafely,
  resolveAgency,
} from '@/Libs/Domain/uiSecurityHelpers';
import { encodePlusCode } from '@/Libs/Domain/plusCode';
import { PAGE_SIZE_OPTIONS, sortItemsDescendingByDate } from '@/Libs/Domain/pagination';
import { resolveDisplayLocationLabel } from '@/Libs/Domain/addressResolver';
import {
  getReportStatusProgression,
  isTerminalReportRecord,
  resolveIncidentSeverityTone,
  resolveNormalizedStatusTone,
} from '@/Libs/Domain/reportStatusProgression';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/LayoutStyles/tokens';
import type {
  DispatchRequestRecord,
  DutyStatus,
  DutyUnit,
  ReportItem,
} from '@/Types/contracts';

type AgencyCode = 'RHU' | 'FIRE' | 'PNP';
type QueueFilterTab = 'All' | 'Critical' | 'Active' | 'Working Progress' | 'Done';
type ReadinessKey = 'ON_DUTY' | 'EN_ROUTE' | 'ON_SCENE' | 'STANDBY' | 'OFF_DUTY';

interface ReadinessOption {
  key: ReadinessKey;
  label: string;
  apiStatus: DutyStatus;
  sceneStage: 'NONE' | 'ON_SCENE';
}

const MAX_EVIDENCE_PHOTOS = 40;

const READINESS_OPTIONS: readonly ReadinessOption[] = [
  { key: 'ON_DUTY', label: 'Available', apiStatus: 'OnDuty', sceneStage: 'NONE' },
  { key: 'EN_ROUTE', label: 'En Route', apiStatus: 'Dispatched', sceneStage: 'NONE' },
  { key: 'ON_SCENE', label: 'On Scene', apiStatus: 'OnDuty', sceneStage: 'ON_SCENE' },
  { key: 'STANDBY', label: 'Returning', apiStatus: 'Standby', sceneStage: 'NONE' },
  { key: 'OFF_DUTY', label: 'Off Duty', apiStatus: 'OffDuty', sceneStage: 'NONE' },
];

const QUEUE_FILTER_TABS: readonly QueueFilterTab[] = [
  'All',
  'Critical',
  'Active',
  'Working Progress',
  'Done',
];

const resolveAgencyHeaderTitle = (agency: AgencyCode): string => {
  if (agency === 'FIRE') return 'BFP FIRE SUPPRESSION & RESCUE';
  if (agency === 'PNP') return 'PNP POLICE TACTICAL PATROL';
  return 'RHU EMERGENCY MEDICAL SERVICES';
};

const resolveAgencyBadgeLabel = (agency: AgencyCode): string => {
  if (agency === 'FIRE') return 'BFP Fire';
  if (agency === 'PNP') return 'PNP Police';
  return 'RHU Medic';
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

const formatStampExact = (input?: string | null): string => {
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toLocaleString();
  return d.toLocaleString();
};

const resolveAgencyColor = (agency: AgencyCode): string => {
  if (agency === 'FIRE') return COLORS.agencyFire;
  if (agency === 'PNP') return COLORS.agencyPnp;
  return COLORS.agencyRhu;
};

const severityRank = (sev?: string | null): number => {
  const s = (sev || '').trim().toLowerCase();
  if (s === 'critical') return 4;
  if (s === 'high') return 3;
  if (s === 'medium') return 2;
  return 1;
};

const formatShortStatusToggle = (status: DutyStatus): string => {
  if (status === 'Dispatched') return 'En Route';
  if (status === 'OnDuty') return 'Available';
  if (status === 'Standby') return 'Returning';
  return 'Off Duty';
};

interface TaggedColleagueSummary {
  id: string;
  fullName: string;
  unit: string;
  rankOrTitle: string;
}

interface ReportExtendedFields {
  submittedIpAddress: string | null;
  taggedColleagues: TaggedColleagueSummary[];
}

const extractReportExtendedFields = (report: ReportItem): ReportExtendedFields => {
  const raw: Record<string, unknown> = { ...report };
  const ipCandidate =
    typeof raw.submittedIpAddress === 'string' && raw.submittedIpAddress.trim()
      ? raw.submittedIpAddress.trim()
      : typeof raw.ipAddress === 'string' && raw.ipAddress.trim()
        ? raw.ipAddress.trim()
        : null;

  const taggedColleagues: TaggedColleagueSummary[] = [];
  if (Array.isArray(raw.taggedColleagues)) {
    raw.taggedColleagues.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const item = entry as Record<string, unknown>;
      const fullName =
        typeof item.fullName === 'string' && item.fullName.trim()
          ? item.fullName.trim()
          : typeof item.displayName === 'string' && item.displayName.trim()
            ? item.displayName.trim()
            : '';
      if (!fullName) return;
      const id =
        typeof item.userId === 'string' && item.userId.trim()
          ? item.userId.trim()
          : typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `col-${idx}`;
      const unit = typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim() : 'UNIT';
      const rankOrTitle =
        typeof item.rankOrTitle === 'string' && item.rankOrTitle.trim()
          ? item.rankOrTitle.trim()
          : 'Responder';
      taggedColleagues.push({ id, fullName, unit, rankOrTitle });
    });
  }

  return {
    submittedIpAddress: ipCandidate,
    taggedColleagues,
  };
};

export const ResponderIncidentsScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const { session, token, serverUrl, bootstrap } = useSession();
  const { coords, signalQuality, isHardwareLocked, refreshLocation } = useGpsLocation();
  const { showToast } = useToasts();
  const {
    loadUnitColleagues,
    submitClosureEvidenceAction,
    filePoliceBlotterAction,
  } = useResponderActions();

  const agency = resolveAgency(session?.unit);
  const agencyColor = resolveAgencyColor(agency);

  const [roster, setRoster] = useState<DutyUnit[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [dispatchRequests, setDispatchRequests] = useState<DispatchRequestRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isLocatingGps, setIsLocatingGps] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);
  const [localSceneStage, setLocalSceneStage] = useState<'NONE' | 'ON_SCENE'>('NONE');
  const [pendingStatusChange, setPendingStatusChange] = useState<ReadinessOption | null>(null);
  const [isEngaging, setIsEngaging] = useState<boolean>(false);
  const [isMarkingDetailResponded, setIsMarkingDetailResponded] = useState<boolean>(false);
  const [medicOnlyScope, setMedicOnlyScope] = useState<boolean>(false);

  const [queueFilter, setQueueFilter] = useState<QueueFilterTab>('All');
  const [queueSearch, setQueueSearch] = useState<string>('');
  const [queueViewMode, setQueueViewMode] = useState<'card' | 'table'>('card');

  const [detailIncident, setDetailIncident] = useState<ReportItem | null>(null);
  const [detailEvidences, setDetailEvidences] = useState<ReportEvidenceItem[]>([]);
  const [isLoadingEvidences, setIsLoadingEvidences] = useState<boolean>(false);
  const [isUploadingEvidence, setIsUploadingEvidence] = useState<boolean>(false);
  const [evidenceCameraOpen, setEvidenceCameraOpen] = useState<boolean>(false);
  const [evidenceCameraTarget, setEvidenceCameraTarget] = useState<ReportItem | null>(null);
  const [detailBlotters, setDetailBlotters] = useState<PoliceBlotterEntry[]>([]);
  const [isLoadingBlotters, setIsLoadingBlotters] = useState<boolean>(false);

  const [backupOptionsTarget, setBackupOptionsTarget] = useState<ReportItem | null>(null);
  const [isSendingBackupOption, setIsSendingBackupOption] = useState<boolean>(false);
  const [closureTarget, setClosureTarget] = useState<ReportItem | null>(null);
  const [blotterOpen, setBlotterOpen] = useState<boolean>(false);
  const [blotterReportTarget, setBlotterReportTarget] = useState<ReportItem | null>(null);
  const [sosViewAllOpen, setSosViewAllOpen] = useState<boolean>(false);
  const [unreadCommsCount, setUnreadCommsCount] = useState<number>(0);

  const refreshUnreadCommsCount = useCallback(async (): Promise<void> => {
    if (!session || session.role === 'Civilian') {
      setUnreadCommsCount(0);
      return;
    }
    try {
      const channels = await fetchMessageChannels();
      const totalUnread = channels.reduce(
        (sum, ch) => sum + Math.max(0, ch.unreadCount || 0),
        0
      );
      setUnreadCommsCount(totalUnread);
    } catch {
      // Non-blocking unread badge sync
    }
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      void refreshUnreadCommsCount();
    }, [refreshUnreadCommsCount])
  );

  useEffect(() => {
    if (!session || session.role === 'Civilian') {
      return;
    }
    const unsubscribe = onResponderMessage((incoming) => {
      if (incoming.senderId !== session.userId) {
        setUnreadCommsCount((prev) => prev + 1);
      }
    });
    return () => {
      unsubscribe();
    };
  }, [session]);

  const loadOperationalData = useCallback(async (quiet = false): Promise<void> => {
    if (!quiet) setIsLoading(true);
    setLoadError(null);
    try {
      const [rosterRes, reportsRes, dispatchRes] = await Promise.allSettled([
        getDutyRoster(agency),
        getAgencyReports(agency),
        getDispatchRequests(),
      ]);

      const rosterOk = rosterRes.status === 'fulfilled';
      const reportsOk = reportsRes.status === 'fulfilled';
      const dispatchOk = dispatchRes.status === 'fulfilled';

      if (!rosterOk && !reportsOk && !dispatchOk) {
        const message =
          reportsRes.status === 'rejected' && reportsRes.reason instanceof Error
            ? reportsRes.reason.message
            : 'Unable to refresh tactical feed.';
        setLoadError(message);
        showToast(message, 'error');
        return;
      }

      if (!reportsOk && !dispatchOk) {
        const message =
          reportsRes.status === 'rejected' && reportsRes.reason instanceof Error
            ? reportsRes.reason.message
            : 'Unable to load incident and dispatch feeds.';
        setLoadError(message);
        showToast(message, 'error');
      }

      if (rosterOk) {
        setRoster(Array.isArray(rosterRes.value) ? rosterRes.value : []);
      }
      if (reportsOk) {
        setReports(Array.isArray(reportsRes.value) ? reportsRes.value : []);
      }
      if (dispatchOk) {
        setDispatchRequests(Array.isArray(dispatchRes.value) ? dispatchRes.value : []);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to refresh tactical feed.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [agency, showToast]);

  useEffect(() => {
    void loadOperationalData();
  }, [loadOperationalData]);

  const activeUnit = useMemo<DutyUnit | null>(() => {
    const bootstrapUnit = bootstrap?.activeDutyUnit ?? null;
    if (bootstrapUnit) {
      const synced = roster.find(
        (u) =>
          u.id === bootstrapUnit.id ||
          u.unitCode.toUpperCase() === bootstrapUnit.unitCode.toUpperCase()
      );
      return synced ?? bootstrapUnit;
    }
    if (roster.length === 0) return null;
    const matchByAgency = roster.find(
      (u) => resolveAgency(u.agency) === agency
    );
    return matchByAgency || roster[0];
  }, [bootstrap?.activeDutyUnit, roster, agency]);

  const currentDutyStatus: DutyStatus = activeUnit?.status ?? 'OnDuty';
  const activeReadinessKey: ReadinessKey =
    localSceneStage === 'ON_SCENE' && currentDutyStatus === 'OnDuty'
      ? 'ON_SCENE'
      : currentDutyStatus === 'Dispatched'
        ? 'EN_ROUTE'
        : currentDutyStatus === 'Standby'
          ? 'STANDBY'
          : currentDutyStatus === 'OffDuty'
            ? 'OFF_DUTY'
            : 'ON_DUTY';
  const activeReadinessLabel =
    localSceneStage === 'ON_SCENE' && currentDutyStatus === 'OnDuty'
      ? 'On Scene'
      : formatShortStatusToggle(currentDutyStatus);

  const unitScopedReports = useMemo<ReportItem[]>(() => {
    return reports
      .filter((r) =>
        isIncidentVisibleToViewer(
          {
            id: r.id,
            category: r.category,
            title: r.title,
            description: r.note,
            pointerIconType: r.pointerIconType,
            visibilityScope: r.visibilityScope,
            recommendedAgencyUnit: r.recommendedAgencyUnit,
            dispatchedUnits: r.dispatchedUnits,
          },
          agency
        )
      )
      .sort((a, b) => {
        const sevDiff = severityRank(b.severity) - severityRank(a.severity);
        if (sevDiff !== 0) return sevDiff;
        return (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0);
      });
  }, [reports, agency]);

  const scopedReports = useMemo<ReportItem[]>(
    () => unitScopedReports.filter((r) => !isTerminalReportRecord(r)),
    [unitScopedReports]
  );

  const medicOnlyReports = useMemo<ReportItem[]>(() => {
    if (agency !== 'RHU') return unitScopedReports;
    return unitScopedReports.filter((r) =>
      resolvePointerCategory({
        category: r.category,
        title: r.title,
        description: r.note,
        severity: r.severity,
        pointerIconType: r.pointerIconType,
      }).isMedicAllowed
    );
  }, [unitScopedReports, agency]);

  const scopeFilteredReports = useMemo<ReportItem[]>(
    () => (agency === 'RHU' && medicOnlyScope ? medicOnlyReports : unitScopedReports),
    [agency, medicOnlyScope, medicOnlyReports, unitScopedReports]
  );

  const resolvedMissionsCount = useMemo<number>(
    () =>
      unitScopedReports.filter((r) => {
        const prog = getReportStatusProgression(r);
        return isTerminalReportRecord(r) || prog.normalizedStatus === 'Done';
      }).length,
    [unitScopedReports]
  );

  const totalMissionsCount = unitScopedReports.length;
  const resolutionRatePercent =
    totalMissionsCount > 0 ? Math.round((resolvedMissionsCount / totalMissionsCount) * 100) : 0;

  const priorityAlertsCount = useMemo<number>(
    () =>
      scopedReports.filter((r) => {
        const sev = (r.severity || '').trim().toLowerCase();
        return sev === 'critical' || sev === 'high';
      }).length,
    [scopedReports]
  );

  const onlineUnitsCount = useMemo<number>(
    () => roster.filter((u) => u.status !== 'OffDuty').length,
    [roster]
  );

  const queueTabCounts = useMemo<Record<QueueFilterTab, number>>(() => {
    const counts: Record<QueueFilterTab, number> = {
      All: scopeFilteredReports.length,
      Critical: 0,
      Active: 0,
      'Working Progress': 0,
      Done: 0,
    };
    for (const r of scopeFilteredReports) {
      const prog = getReportStatusProgression(r);
      const terminal = isTerminalReportRecord(r) || prog.normalizedStatus === 'Done';
      if (terminal) {
        counts.Done += 1;
      } else {
        if (prog.normalizedStatus !== 'Rejected') {
          counts.Active += 1;
        }
        if ((r.severity || '').trim().toLowerCase() === 'critical') {
          counts.Critical += 1;
        }
        if (prog.normalizedStatus === 'Working Progress') {
          counts['Working Progress'] += 1;
        }
      }
    }
    return counts;
  }, [scopeFilteredReports]);

  const severityBreakdown = useMemo(() => {
    let critical = 0;
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const r of scopedReports) {
      const sev = (r.severity || 'Medium').trim().toLowerCase();
      if (sev === 'critical') critical += 1;
      else if (sev === 'high') high += 1;
      else if (sev === 'low') low += 1;
      else medium += 1;
    }
    const total = critical + high + medium + low;
    return { critical, high, medium, low, total };
  }, [scopedReports]);

  const activeDispatchOrders = useMemo<DispatchRequestRecord[]>(() => {
    return dispatchRequests.filter(
      (req) =>
        !isTerminalDispatchStatus(req.status) &&
        isActiveDispatchRecord(req) &&
        classifyDispatchAgency(req) === agency
    );
  }, [dispatchRequests, agency]);

  const heroIncident: ReportItem | null = scopedReports[0] ?? null;

  const filteredQueueReports = useMemo<ReportItem[]>(() => {
    const q = queueSearch.trim().toLowerCase();
    const filtered = scopeFilteredReports.filter((r) => {
      const prog = getReportStatusProgression(r);
      const terminal = isTerminalReportRecord(r) || prog.normalizedStatus === 'Done';
      if (queueFilter === 'Critical') {
        if ((r.severity || '').trim().toLowerCase() !== 'critical' || terminal) {
          return false;
        }
      } else if (queueFilter === 'Active') {
        if (terminal || prog.normalizedStatus === 'Rejected') return false;
      } else if (queueFilter === 'Working Progress') {
        if (prog.normalizedStatus !== 'Working Progress' || terminal) return false;
      } else if (queueFilter === 'Done') {
        if (!terminal) return false;
      }

      if (q.length > 0) {
        const refMatch = (r.referenceCode || '').toLowerCase().includes(q);
        const titleMatch = (r.title || '').toLowerCase().includes(q);
        const locMatch = (r.locationLabel || '').toLowerCase().includes(q);
        const noteMatch = (r.note || '').toLowerCase().includes(q);
        if (!refMatch && !titleMatch && !locMatch && !noteMatch) {
          return false;
        }
      }

      return true;
    });

    return sortItemsDescendingByDate(filtered, (r) => r.createdAt);
  }, [scopeFilteredReports, queueFilter, queueSearch]);

  const descendingSosList = useMemo<ReportItem[]>(
    () => sortItemsDescendingByDate(unitScopedReports, (r) => r.createdAt),
    [unitScopedReports]
  );

  const latestSosEmergency: ReportItem | null = descendingSosList[0] ?? null;

  const queuePagination = usePagination(filteredQueueReports, {
    initialPage: 1,
    initialPageSize: 10,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
  });

  const sosModalPagination = usePagination(descendingSosList, {
    initialPage: 1,
    initialPageSize: 10,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
  });

  const fetchEvidencesForReport = useCallback(async (reportId: string): Promise<void> => {
    setIsLoadingEvidences(true);
    try {
      const list = await getReportEvidences(reportId);
      setDetailEvidences(Array.isArray(list) ? list : []);
    } catch {
      setDetailEvidences([]);
    } finally {
      setIsLoadingEvidences(false);
    }
  }, []);

  const fetchBlottersForReport = useCallback(
    async (reportId: string): Promise<void> => {
      if (agency !== 'PNP') {
        setDetailBlotters([]);
        return;
      }
      setIsLoadingBlotters(true);
      try {
        const list = await getPoliceBlotters(reportId);
        setDetailBlotters(Array.isArray(list) ? list : []);
      } catch {
        setDetailBlotters([]);
      } finally {
        setIsLoadingBlotters(false);
      }
    },
    [agency]
  );

  const handleOpenDetailModal = useCallback(
    (incident: ReportItem): void => {
      setDetailIncident(incident);
      setDetailEvidences([]);
      setDetailBlotters([]);
      void fetchEvidencesForReport(incident.id);
      if (agency === 'PNP') {
        void fetchBlottersForReport(incident.id);
      }
    },
    [agency, fetchBlottersForReport, fetchEvidencesForReport]
  );

  const detailPhotos = useMemo(() => {
    const items: Array<{
      id: string;
      uri: string;
      caption: string;
      timestamp: string;
    }> = [];

    detailEvidences.forEach((ev, idx) => {
      const resolved = resolveRemoteImageUri(ev.url, serverUrl);
      if (resolved) {
        items.push({
          id: ev.id || `ev-${idx}`,
          uri: resolved,
          caption: ev.caption || `Field Evidence #${idx + 1}`,
          timestamp: formatStampExact(ev.createdAtUtc),
        });
      }
    });

    if (detailIncident?.imageCapturePath) {
      const rawPath = detailIncident.imageCapturePath.trim();
      const fallbackPath =
        rawPath.startsWith('/') || /^https?:\/\//i.test(rawPath) || /^data:/i.test(rawPath)
          ? rawPath
          : `/api/reports/${encodeURIComponent(detailIncident.id)}/image`;
      const primaryUri = resolveRemoteImageUri(fallbackPath, serverUrl);
      if (primaryUri && !items.some((item) => item.uri === primaryUri)) {
        items.unshift({
          id: `primary-${detailIncident.id}`,
          uri: primaryUri,
          caption: 'Primary Field Snapshot',
          timestamp: formatStampExact(detailIncident.createdAt),
        });
      }
    }

    return items.slice(0, MAX_EVIDENCE_PHOTOS);
  }, [detailEvidences, detailIncident, serverUrl]);

  const matchingHeroDispatch = useMemo<DispatchRequestRecord | null>(() => {
    if (!heroIncident) {
      return activeDispatchOrders[0] ?? null;
    }
    return (
      activeDispatchOrders.find(
        (d) =>
          d.incidentId === heroIncident.id ||
          (Boolean(heroIncident.referenceCode) && d.requestCode === heroIncident.referenceCode)
      ) ?? null
    );
  }, [heroIncident, activeDispatchOrders]);

  const heroDistanceKm = useMemo<number | null>(() => {
    const lat = heroIncident?.currentLatitude ?? heroIncident?.latitude ?? matchingHeroDispatch?.latitude;
    const lng = heroIncident?.currentLongitude ?? heroIncident?.longitude ?? matchingHeroDispatch?.longitude;
    if (
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      !isValidGeoCoords(lat, lng) ||
      !isValidGeoCoords(coords.latitude, coords.longitude)
    ) {
      return null;
    }
    return calculateHaversineDistanceKm(coords.latitude, coords.longitude, lat, lng);
  }, [heroIncident, matchingHeroDispatch, coords.latitude, coords.longitude]);

  const heroEtaMinutes =
    heroDistanceKm !== null ? calculateDynamicEtaMinutes(heroDistanceKm) : null;

  const handleConfirmDutyStatusChange = async (): Promise<void> => {
    const option = pendingStatusChange;
    if (!option || isUpdatingStatus) return;
    setIsUpdatingStatus(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateDutyStatus(option.apiStatus, activeUnit?.id, activeUnit?.unitCode);
      setLocalSceneStage(option.sceneStage);
      setRoster((prev) =>
        prev.map((u) =>
          activeUnit && u.id === activeUnit.id ? { ...u, status: option.apiStatus } : u
        )
      );
      showToast(`Unit status updated to ${option.label}.`, 'success');
      setPendingStatusChange(null);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update unit duty status.',
        'error'
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleQuickEvidenceCapture = async (
    capture: AntiSpoofIncidentCaptureResult
  ): Promise<void> => {
    const target = evidenceCameraTarget ?? detailIncident;
    setEvidenceCameraOpen(false);
    setEvidenceCameraTarget(null);
    if (!target) return;
    setIsUploadingEvidence(true);
    try {
      const stamp = formatStampExact(null);
      await uploadReportEvidence(
        target.id,
        capture.dataUrl,
        `Responder Field Evidence (${stamp})`
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast('Live evidence uploaded to incident gallery.', 'success');
      await Promise.all([
        fetchEvidencesForReport(target.id),
        loadOperationalData(true),
      ]);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to upload evidence photo.',
        'error'
      );
    } finally {
      setIsUploadingEvidence(false);
    }
  };

  const handleBackupSheetAction = async (mode: 'ADMIN_BACKUP' | 'TACTICAL_DISTRESS'): Promise<void> => {
    const target = backupOptionsTarget;
    if (!target || isSendingBackupOption) return;
    setIsSendingBackupOption(true);
    void Haptics.notificationAsync(
      mode === 'TACTICAL_DISTRESS'
        ? Haptics.NotificationFeedbackType.Warning
        : Haptics.NotificationFeedbackType.Success
    );
    try {
      const lat = target.currentLatitude ?? target.latitude;
      const lng = target.currentLongitude ?? target.longitude;
      if (mode === 'ADMIN_BACKUP') {
        await createMedicDispatchRequest({
          incidentId: target.id,
          incidentCode: target.referenceCode,
          incidentTitle: `Admin Backup Request: ${target.title}`,
          category: target.category,
          severity: target.severity,
          location: target.locationLabel || 'Katipunan Municipal Sector',
          latitude: isValidGeoCoords(lat, lng) ? lat : coords.latitude,
          longitude: isValidGeoCoords(lat, lng) ? lng : coords.longitude,
          responderName: session?.fullName || activeUnit?.unitCode || agency,
          originUnit: agency,
          targetUnit: 'LDRRMO',
          direction: 'MEDIC_REQUEST',
          notes: `Responder unit ${activeUnit?.unitCode || agency} requested LDRRMO Command backup for ${target.referenceCode}.`,
        });
        showToast(`Admin backup request sent for ${target.referenceCode}.`, 'success');
      } else {
        await createMedicDispatchRequest({
          incidentId: target.id,
          incidentCode: target.referenceCode,
          incidentTitle: `TACTICAL DISTRESS: ${target.title}`,
          category: target.category,
          severity: 'Critical',
          location: target.locationLabel || 'Katipunan Municipal Sector',
          latitude: isValidGeoCoords(lat, lng) ? lat : coords.latitude,
          longitude: isValidGeoCoords(lat, lng) ? lng : coords.longitude,
          responderName: session?.fullName || activeUnit?.unitCode || agency,
          originUnit: agency,
          targetUnit: 'LDRRMO',
          direction: 'MEDIC_REQUEST',
          notes: `Broadcast tactical distress signal to nearby units for ${target.referenceCode}.`,
        });
        showToast(`Tactical distress broadcast to nearby units.`, 'warning');
      }
      setBackupOptionsTarget(null);
      void loadOperationalData(true);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to transmit backup request.',
        'error'
      );
    } finally {
      setIsSendingBackupOption(false);
    }
  };

  const handleAcceptAndEngage = async (): Promise<void> => {
    if (isEngaging) return;
    setIsEngaging(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    try {
      if (matchingHeroDispatch) {
        const dispatchStatusUpper = (matchingHeroDispatch.status || '').trim().toUpperCase();

        if (
          matchingHeroDispatch.direction === 'ADMIN_ORDER' &&
          dispatchStatusUpper === 'TO BE DEPLOYED'
        ) {
          await respondToAdminDeployOrder(matchingHeroDispatch.id, 'ACCEPT');
          showToast('Route engaged. Unit status updated to DEPLOY.', 'success');
        } else {
          showToast('Navigating to incident sector.', 'info');
        }
      }
      if (heroIncident) {
        router.push({
          pathname: '/(responder)/navigation-gis',
          params: {
            reportId: heroIncident.id,
            dispatchId: matchingHeroDispatch?.id ?? '',
          },
        });
      } else {
        router.push('/(responder)/request-deploy');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to engage dispatch order.',
        'error'
      );
    } finally {
      setIsEngaging(false);
    }
  };

  const handlePingGps = async (): Promise<void> => {
    if (isLocatingGps) return;
    setIsLocatingGps(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await refreshLocation();
      showToast('GPS coordinates refreshed.', 'success');
    } catch {
      showToast('Unable to refresh GPS fix.', 'warning');
    } finally {
      setIsLocatingGps(false);
    }
  };

  const handleMarkDetailResponded = async (incident: ReportItem): Promise<void> => {
    if (isMarkingDetailResponded) return;
    setIsMarkingDetailResponded(true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try {
      const matchingDispatch = dispatchRequests.find(
        (d) =>
          !isTerminalDispatchStatus(d.status) &&
          classifyDispatchAgency(d) === agency &&
          (d.incidentId === incident.id ||
            (Boolean(incident.referenceCode) && d.requestCode === incident.referenceCode))
      );
      if (matchingDispatch) {
        await updateDispatchRequestStatus(
          matchingDispatch.id,
          'RESPONDED',
          `Responder ${session?.fullName || activeUnit?.unitCode || agency} marked RESPONDED.`
        );
      } else {
        await updateDutyStatus('OnDuty', activeUnit?.id, activeUnit?.unitCode);
        setLocalSceneStage('ON_SCENE');
      }
      showToast(`Marked ${incident.referenceCode} as Responded.`, 'success');
      await loadOperationalData(true);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to mark responded.',
        'error'
      );
    } finally {
      setIsMarkingDetailResponded(false);
    }
  };

  const handleMarkOnScene = async (): Promise<void> => {
    if (matchingHeroDispatch) {
      const dispatchStatusUpper = (matchingHeroDispatch.status || '').trim().toUpperCase();
      const canMarkResponded =
        dispatchStatusUpper !== 'RESPONDED' &&
        (matchingHeroDispatch.direction === 'ADMIN_ORDER' || dispatchStatusUpper !== 'PENDING');
      if (canMarkResponded) {
        try {
          await updateDispatchRequestStatus(matchingHeroDispatch.id, 'RESPONDED');
          setLocalSceneStage('ON_SCENE');
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          showToast('Marked ARRIVED ON SCENE.', 'success');
          void loadOperationalData(true);
        } catch (err: unknown) {
          showToast(
            err instanceof Error ? err.message : 'Could not mark arrived.',
            'error'
          );
        }
        return;
      }
      if (dispatchStatusUpper === 'RESPONDED') {
        setLocalSceneStage('ON_SCENE');
        showToast('Already marked on scene for this dispatch.', 'info');
      } else {
        showToast('Dispatch order is still pending command approval.', 'warning');
      }
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    showToast(
      heroIncident
        ? `No active dispatch order linked to ${heroIncident.referenceCode}. Accept or request a deploy order first.`
        : 'No active dispatch order to mark on scene.',
      'warning'
    );
  };

  const renderAgencyIcon = (size: number, color: string): React.ReactElement => {
    if (agency === 'FIRE') return <Flame size={size} color={color} />;
    if (agency === 'PNP') return <Shield size={size} color={color} />;
    return <Ambulance size={size} color={color} />;
  };

  const heroLat = heroIncident?.currentLatitude ?? heroIncident?.latitude ?? KATIPUNAN_BASE_COORDS.latitude;
  const heroLng = heroIncident?.currentLongitude ?? heroIncident?.longitude ?? KATIPUNAN_BASE_COORDS.longitude;
  const heroPlusCode = heroIncident
    ? encodePlusCode(heroLat, heroLng) || '----'
    : '6Q36G77M+VM';
  const heroCategoryMeta = heroIncident
    ? resolvePointerCategory({
        category: heroIncident.category,
        title: heroIncident.title,
        description: heroIncident.note,
        pointerIconType: heroIncident.pointerIconType,
      })
    : null;

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title={resolveAgencyHeaderTitle(agency)}
        subtitle={`${resolveAgencyBadgeLabel(agency)} · Command`}
        rightElement={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                unreadCommsCount > 0
                  ? `Responder Comms, ${unreadCommsCount} unread`
                  : 'Responder Comms'
              }
              onPress={() => router.push('/(responder)/messages')}
              style={({ pressed }) => [styles.headerCommsBtn, pressed && styles.pressed]}
            >
              <MessageSquare size={16} color={COLORS.textOnDark} />
              {!layout.isCompactPhone ? (
                <Text style={styles.headerCommsBtnText}>Comms</Text>
              ) : null}
              {unreadCommsCount > 0 ? (
                <View style={styles.headerCommsBadge}>
                  <Text style={styles.headerCommsBadgeText}>
                    {unreadCommsCount > 99 ? '99+' : String(unreadCommsCount)}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh dispatch feed"
              onPress={() => {
                setIsRefreshing(true);
                void loadOperationalData(true);
                void refreshUnreadCommsCount();
              }}
              style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed]}
            >
              <RefreshCw size={18} color={COLORS.textOnDark} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Responder profile"
              onPress={() => router.push('/(responder)/profile')}
              style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed]}
            >
              <User size={18} color={COLORS.textOnDark} />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            padding: layout.fluidPad,
            gap: layout.fluidGap,
            maxWidth: layout.contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              void loadOperationalData(true);
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Ivory Clay Responder Unit Card */}
        <ClayCard style={styles.unitCard}>
          <View style={styles.unitTopRow}>
            <View style={[styles.unitIdentity, { flex: 1, minWidth: 0 }]}>
              <View style={[styles.agencyIconCircle, { backgroundColor: agencyColor }]}>
                {renderAgencyIcon(20, COLORS.ivoryCard)}
              </View>
              <View style={styles.unitNameCol}>
                <View style={styles.unitCodeLine}>
                  <Text style={[styles.unitCode, { fontSize: layout.fluidTitle }]}>
                    {activeUnit?.unitCode || `${agency}-01`}
                  </Text>
                  <View style={[styles.agencyBadge, { backgroundColor: agencyColor }]}>
                    <Text style={styles.agencyBadgeText}>
                      {resolveAgencyBadgeLabel(agency)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.unitSubtitle} numberOfLines={1}>
                  {activeUnit?.unitName || session?.fullName || 'Katipunan Tactical Unit'}
                </Text>
              </View>
            </View>
            <StatusPill
              label={activeReadinessLabel}
              tone={
                localSceneStage === 'ON_SCENE' && currentDutyStatus === 'OnDuty'
                  ? 'success'
                  : currentDutyStatus === 'Dispatched'
                    ? 'info'
                    : currentDutyStatus === 'OnDuty'
                      ? 'success'
                      : currentDutyStatus === 'OffDuty'
                        ? 'neutral'
                        : 'warning'
              }
              surface="light"
            />
          </View>

          <View style={styles.gpsStripRow}>
            <View style={styles.gpsWell}>
              <Crosshair size={14} color={COLORS.surfaceHigh} />
              <Text style={styles.gpsWellText} numberOfLines={1}>
                GPS: {coords.latitude.toFixed(4)}, {coords.longitude.toFixed(4)} (
                {coords.accuracy !== null ? `±${Math.round(coords.accuracy)}m` : '±--m'})
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={isLocatingGps}
              onPress={() => void handlePingGps()}
              style={({ pressed }) => [styles.pingGpsBtn, pressed && styles.pressed]}
            >
              <Radio size={14} color={COLORS.surfaceHigh} />
              <Text style={styles.pingGpsBtnText}>
                {isLocatingGps ? 'Locating...' : 'Ping GPS'}
              </Text>
            </Pressable>
            {agency === 'PNP' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setBlotterReportTarget(heroIncident);
                  setBlotterOpen(true);
                }}
                style={({ pressed }) => [styles.headerBlotterBtn, pressed && styles.pressed]}
              >
                <Shield size={14} color={COLORS.ivoryCard} />
                <Text style={styles.headerBlotterBtnText}>Blotter</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.statusToggleRow}>
            {READINESS_OPTIONS.map((opt) => {
              const active = activeReadinessKey === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  accessibilityRole="button"
                  disabled={isUpdatingStatus}
                  onPress={() => setPendingStatusChange(opt)}
                  style={({ pressed }) => [
                    styles.statusToggleChip,
                    active && styles.statusToggleChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusToggleText,
                      active && styles.statusToggleTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ClayCard>

        {/* Web Parity 2x2 Responder KPI Grid + Live Telemetry */}
        <View style={styles.kpiGrid}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Active Dispatches</Text>
            <View style={styles.kpiValueRow}>
              <Text style={styles.kpiValue}>
                {Math.max(scopedReports.length, activeDispatchOrders.length)}
              </Text>
              <Text style={styles.kpiSub}>Active</Text>
            </View>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Resolved Missions</Text>
            <View style={styles.kpiValueRow}>
              <Text style={styles.kpiValueSuccess}>{resolvedMissionsCount}</Text>
              <Text style={styles.kpiSub}>
                of {totalMissionsCount} ({resolutionRatePercent}%)
              </Text>
            </View>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Priority Alerts</Text>
            <View style={styles.kpiValueRow}>
              <Text style={styles.kpiValue}>{priorityAlertsCount}</Text>
              <Text style={styles.kpiSub}>Priority</Text>
            </View>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>{agency} Units Online</Text>
            <View style={styles.kpiValueRow}>
              <Text style={styles.kpiValueSuccess}>{onlineUnitsCount}</Text>
              <Text style={styles.kpiSub}>Active Duty</Text>
            </View>
          </View>
        </View>

        {/* 3-Column Telemetry Sub-Ribbon */}
        <View style={styles.telemetryRibbon}>
          <View style={styles.telemetryCell}>
            <Text style={styles.telemetryLabel}>ACTIVE DISPATCHES</Text>
            <Text style={styles.telemetryValue}>
              {Math.max(scopedReports.length, activeDispatchOrders.length)}
            </Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={styles.telemetryLabel}>EST. ARRIVAL</Text>
            <Text style={styles.telemetryValue}>
              {heroEtaMinutes !== null ? `${heroEtaMinutes}m` : '--'}
            </Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={styles.telemetryLabel}>GPS</Text>
            <Text
              style={[
                styles.telemetryValue,
                {
                  color: isHardwareLocked ? COLORS.success : COLORS.warning,
                },
              ]}
            >
              {signalQuality.toUpperCase()}
            </Text>
          </View>
        </View>

        {/* Warm Ivory Analytics Panel: Severity BarGraphChart + Weekly Heatmap (PHT) */}
        <ClayCard variant="ivory" style={styles.analyticsPanelCard}>
          <View style={styles.analyticsHeaderRow}>
            <View style={styles.analyticsTitleGroup}>
              <Activity size={16} color={COLORS.cherry} />
              <Text style={[styles.analyticsTitle, { fontSize: layout.fluidSm }]}>
                {`${activeUnit?.unitCode || agency} ANALYTICS`}
              </Text>
            </View>
            <View style={styles.analyticsTzPill}>
              <Text style={[styles.analyticsTzText, { fontSize: layout.fluidXs }]}>
                PHT (UTC+8)
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.analyticsChartsGrid,
              layout.isTablet && styles.analyticsChartsGridTablet,
            ]}
          >
            <View style={layout.isTablet ? styles.analyticsChartHalf : undefined}>
              <BarGraphChart
                data={{
                  critical: severityBreakdown.critical,
                  high: severityBreakdown.high,
                  medium: severityBreakdown.medium,
                  low: severityBreakdown.low,
                }}
                title="Severity"
              />
            </View>
            <View style={layout.isTablet ? styles.analyticsChartHalf : undefined}>
              <HeatmapChart
                timestamps={unitScopedReports.map((r) => r.createdAt)}
                title="Weekly Heatmap (PHT)"
              />
            </View>
          </View>
        </ClayCard>

        {/* One-Tap SOS Emergency Latest Alert + View All Paginated Modal */}
        <ClayCard variant="ivory" style={styles.heroCard}>
          <View style={styles.sosLatestHeader}>
            <View style={styles.sosLatestTitleGroup}>
              <ShieldAlert size={16} color={COLORS.cherry} />
              <Text style={styles.sosLatestHeading}>ONE-TAP SOS EMERGENCY (LATEST)</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="View all One-Tap SOS emergencies"
              onPress={() => setSosViewAllOpen(true)}
              style={({ pressed }) => [styles.viewAllBtn, pressed && styles.pressed]}
            >
              <Text style={styles.viewAllBtnText}>
                {`View All (${descendingSosList.length})`}
              </Text>
            </Pressable>
          </View>
          {latestSosEmergency ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => handleOpenDetailModal(latestSosEmergency)}
              style={({ pressed }) => [styles.sosLatestRow, pressed && styles.pressed]}
            >
              <View style={styles.sosLatestMeta}>
                <Text style={styles.heroRef}>{latestSosEmergency.referenceCode}</Text>
                <StatusPill
                  label={(latestSosEmergency.severity || 'Medium').toUpperCase()}
                  tone={resolveIncidentSeverityTone(latestSosEmergency.severity)}
                  surface="light"
                />
              </View>
              <Text style={styles.sosLatestTitle} numberOfLines={1}>
                {latestSosEmergency.title}
              </Text>
              <Text style={styles.sosLatestLoc} numberOfLines={1}>
                {latestSosEmergency.locationLabel || 'Katipunan Municipal Sector'}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.sosLatestEmpty}>No active SOS alerts</Text>
          )}
        </ClayCard>

        {/* Active Priority Incident Hero Ivory Card */}
        {loadError ? (
          <ClayCard style={styles.errorHeroCard}>
            <AlertTriangle size={26} color={COLORS.errorContainer} />
            <Text style={styles.emptyHeroTitle}>TACTICAL FEED SYNC FAILED</Text>
            <Text style={styles.emptyHeroSub}>{loadError}</Text>
            <ClayButton
              title="RETRY SYNC"
              onPress={() => void loadOperationalData()}
            />
          </ClayCard>
        ) : null}

        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>Loading tactical dispatches...</Text>
          </View>
        ) : heroIncident ? (
          <ClayCard style={styles.heroCard}>
            <View style={styles.heroHeader}>
              <View style={styles.codeRedBadge}>
                <ShieldAlert size={14} color={COLORS.ivoryCard} />
                <Text style={styles.codeRedText}>
                  {(heroIncident.severity || 'Medium').toUpperCase() === 'CRITICAL'
                    ? 'CODE RED'
                    : (heroIncident.severity || 'Medium').toUpperCase()}
                </Text>
              </View>
              {Boolean(heroIncident.roboflowPrediction || heroIncident.claudeIncidentCategory) && (
                <View style={styles.aiVerifiedBadge}>
                  <Sparkles size={13} color={COLORS.surfaceHigh} />
                  <Text style={styles.aiVerifiedText}>AI Verified</Text>
                </View>
              )}
              <Text style={styles.heroRef}>{heroIncident.referenceCode}</Text>
            </View>

            <Text style={styles.heroTitle}>{heroIncident.title}</Text>
            <Text style={styles.heroCategory}>
              {heroCategoryMeta?.shortLabel || heroIncident.category}
            </Text>

            <View style={styles.heroLocationBox}>
              <MapPin size={16} color={COLORS.surfaceHigh} />
              <View style={styles.heroLocationTextWrap}>
                <Text style={styles.heroLocationLabel}>
                  {heroIncident.locationLabel || 'Katipunan Municipal Sector'}
                </Text>
                <Text style={styles.heroPlusCode}>
                  Plus Code: {heroPlusCode}
                  {heroDistanceKm !== null ? `  |  ${heroDistanceKm.toFixed(2)} km away` : ''}
                </Text>
              </View>
            </View>

            <View style={styles.hazardsBox}>
              <View style={styles.hazardsTitleRow}>
                <AlertTriangle size={14} color={COLORS.errorContainer} />
                <Text style={styles.hazardsHeading}>HAZARDS & SITUATION</Text>
              </View>
              <Text style={styles.hazardsBody}>
                {heroIncident.claudeVisibleHazards ||
                  heroIncident.claudeSituationSummary ||
                  heroIncident.note ||
                  'Proceed with standard field PPE and scene perimeter assessment.'}
              </Text>
            </View>

            <ClayButton
              title={isEngaging ? 'ENGAGING ROUTE...' : 'ACCEPT & ENGAGE ROUTE'}
              onPress={() => void handleAcceptAndEngage()}
              disabled={isEngaging}
            />

            <View style={styles.secondaryNavRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => handleOpenDetailModal(heroIncident)}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Eye size={15} color={COLORS.ivoryInk} />
                <Text style={styles.secondaryBtnText}>INSPECT</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/(responder)/navigation-gis',
                    params: { reportId: heroIncident.id },
                  })
                }
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Navigation size={15} color={COLORS.ivoryInk} />
                <Text style={styles.secondaryBtnText}>Map Radar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/(responder)/request-deploy')}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Radio size={15} color={COLORS.ivoryInk} />
                <Text style={styles.secondaryBtnText}>Request Deploy</Text>
              </Pressable>
            </View>
          </ClayCard>
        ) : !loadError ? (
          <ClayCard style={styles.emptyHeroCard}>
            <CheckCircle2 size={28} color={COLORS.successDark} />
            <Text style={styles.emptyHeroTitle}>Sector clear, no alerts</Text>
            <Text style={styles.emptyHeroSub}>Standing by; pull refresh</Text>
            <View style={styles.secondaryNavRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/(responder)/request-deploy')}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Radio size={15} color={COLORS.ivoryInk} />
                <Text style={styles.secondaryBtnText}>Request Deploy</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/(responder)/duty-roster')}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Users size={15} color={COLORS.ivoryInk} />
                <Text style={styles.secondaryBtnText}>Responders</Text>
              </Pressable>
            </View>
          </ClayCard>
        ) : null}

        {/* Quick Action Ribbon */}
        <View style={styles.quickSection}>
          <Text style={styles.sectionTitle}>QUICK ACTIONS</Text>
          <View style={styles.quickRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleMarkOnScene()}
              style={({ pressed }) => [styles.quickBtnSuccess, pressed && styles.pressed]}
            >
              <ClipboardCheck size={16} color={COLORS.ivoryCard} />
              <Text style={styles.quickBtnLightText}>On Scene</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (heroIncident) {
                  setBackupOptionsTarget(heroIncident);
                } else {
                  router.push({
                    pathname: '/(responder)/request-deploy',
                    params: { mode: 'backup', reportId: '' },
                  });
                }
              }}
              style={({ pressed }) => [styles.quickBtnCrimson, pressed && styles.pressed]}
            >
              <Send size={16} color={COLORS.textOnDark} />
              <Text style={styles.quickBtnLightText}>Request Deploy</Text>
            </Pressable>

            {agency === 'PNP' && (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setBlotterReportTarget(heroIncident);
                  setBlotterOpen(true);
                }}
                style={({ pressed }) => [styles.quickBtnPnp, pressed && styles.pressed]}
              >
                <Shield size={16} color={COLORS.ivoryCard} />
                <Text style={styles.quickBtnLightText}>File Blotter</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Agency Map Scope Pills */}
        <View style={styles.scopePillRow}>
          {agency === 'RHU' ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMedicOnlyScope(false)}
                style={({ pressed }) => [
                  styles.scopePill,
                  !medicOnlyScope && styles.scopePillActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.scopePillText,
                    !medicOnlyScope && styles.scopePillTextActive,
                  ]}
                >
                  Medic Scope ({unitScopedReports.length})
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMedicOnlyScope(true)}
                style={({ pressed }) => [
                  styles.scopePill,
                  medicOnlyScope && styles.scopePillActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.scopePillText,
                    medicOnlyScope && styles.scopePillTextActive,
                  ]}
                >
                  Medic Only ({medicOnlyReports.length})
                </Text>
              </Pressable>
            </>
          ) : agency === 'PNP' ? (
            <>
              <View style={[styles.scopePill, styles.scopePillActive]}>
                <Text style={[styles.scopePillText, styles.scopePillTextActive]}>
                  Police Scope ({unitScopedReports.length})
                </Text>
              </View>
              <View style={styles.scopeBadge}>
                <Text style={styles.scopeBadgeText}>PNP SCOPE</Text>
              </View>
            </>
          ) : (
            <>
              <View style={[styles.scopePill, styles.scopePillActive]}>
                <Text style={[styles.scopePillText, styles.scopePillTextActive]}>
                  Fire Scope ({unitScopedReports.length})
                </Text>
              </View>
              <View style={styles.scopeBadge}>
                <Text style={styles.scopeBadgeText}>FIRE SCOPE</Text>
              </View>
            </>
          )}
        </View>

        {/* Unit Incident Queue with Filter Tabs, Search & Card/Table Toggle */}
        <View style={styles.queueSection}>
          <View style={styles.queueHeader}>
            <View style={styles.queueTitleGroup}>
              <Text style={styles.sectionTitle}>INCIDENT QUEUE</Text>
              <Text style={styles.queueCount}>{filteredQueueReports.length} MATCHED</Text>
            </View>
            <View style={styles.viewToggleGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Card view"
                accessibilityState={{ selected: queueViewMode === 'card' }}
                onPress={() => setQueueViewMode('card')}
                style={({ pressed }) => [
                  styles.viewToggleBtn,
                  queueViewMode === 'card' && styles.viewToggleBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <LayoutGrid
                  size={14}
                  color={queueViewMode === 'card' ? COLORS.ivoryCard : COLORS.cherry}
                />
                <Text
                  style={[
                    styles.viewToggleText,
                    queueViewMode === 'card' && styles.viewToggleTextActive,
                  ]}
                >
                  Card
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Table view"
                accessibilityState={{ selected: queueViewMode === 'table' }}
                onPress={() => setQueueViewMode('table')}
                style={({ pressed }) => [
                  styles.viewToggleBtn,
                  queueViewMode === 'table' && styles.viewToggleBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <Table2
                  size={14}
                  color={queueViewMode === 'table' ? COLORS.ivoryCard : COLORS.cherry}
                />
                <Text
                  style={[
                    styles.viewToggleText,
                    queueViewMode === 'table' && styles.viewToggleTextActive,
                  ]}
                >
                  Table
                </Text>
              </Pressable>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.queueFilterRow}
          >
            {QUEUE_FILTER_TABS.map((tab) => {
              const active = queueFilter === tab;
              return (
                <Pressable
                  key={tab}
                  accessibilityRole="button"
                  onPress={() => setQueueFilter(tab)}
                  style={({ pressed }) => [
                    styles.queueFilterTab,
                    active && styles.queueFilterTabActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.queueFilterTabText,
                      active && styles.queueFilterTabTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {`${tab} (${queueTabCounts[tab]})`}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.queueSearchBox}>
            <Search size={16} color={COLORS.textMutedOnDark} />
            <TextInput
              value={queueSearch}
              onChangeText={setQueueSearch}
              placeholder="Search code, title, notes..."
              placeholderTextColor={COLORS.textMutedOnDark}
              style={[styles.queueSearchInput, { fontSize: layout.fluidSm }]}
            />
            {queueSearch.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear queue search"
                onPress={() => setQueueSearch('')}
                style={({ pressed }) => [styles.queueClearBtn, pressed && styles.pressed]}
              >
                <X size={15} color={COLORS.textOnDark} />
              </Pressable>
            ) : null}
          </View>

          {filteredQueueReports.length === 0 ? (
            <View style={styles.emptyQueueBox}>
              <Crosshair size={18} color={COLORS.cherry} />
              <Text style={styles.emptyQueueText}>
                {`No matching ${queueFilter.toLowerCase()} incidents`}
              </Text>
            </View>
          ) : queueViewMode === 'card' ? (
            queuePagination.paginatedItems.map((item) => {
              const prog = getReportStatusProgression(item);
              const targetLat = item.currentLatitude ?? item.latitude;
              const targetLng = item.currentLongitude ?? item.longitude;
              const hasCoords =
                Number.isFinite(coords.latitude) &&
                Number.isFinite(coords.longitude) &&
                !(coords.latitude === 0 && coords.longitude === 0) &&
                Number.isFinite(targetLat) &&
                Number.isFinite(targetLng) &&
                !(targetLat === 0 && targetLng === 0);
              const dist = hasCoords
                ? calculateHaversineDistanceKm(
                    coords.latitude,
                    coords.longitude,
                    targetLat,
                    targetLng
                  )
                : null;
              const eta = dist !== null ? calculateDynamicEtaMinutes(dist) : null;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => handleOpenDetailModal(item)}
                  style={({ pressed }) => [styles.queueItem, pressed && styles.pressed]}
                >
                  <View style={styles.queueItemTop}>
                    <Text style={styles.queueItemCode}>{item.referenceCode}</Text>
                    <View style={styles.queueTopBadges}>
                      <StatusPill
                        label={prog.pillLabel}
                        tone={resolveNormalizedStatusTone(prog.normalizedStatus)}
                        surface="light"
                      />
                      <StatusPill
                        label={(item.severity || 'Medium').toUpperCase()}
                        tone={resolveIncidentSeverityTone(item.severity)}
                        surface="light"
                      />
                    </View>
                  </View>
                  <Text style={styles.queueItemTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <View style={styles.queueItemMeta}>
                    <View style={styles.queueMetaInline}>
                      <MapPin size={13} color={COLORS.cherry} />
                      <Text style={styles.queueMetaText} numberOfLines={1}>
                        {item.locationLabel}
                      </Text>
                    </View>
                    <View style={styles.queueEtaInline}>
                      <Clock size={13} color={COLORS.cherry} />
                      <Text style={styles.queueEtaText}>
                        {dist !== null && eta !== null ? `${dist.toFixed(1)} km / ${eta}m` : '--'}
                      </Text>
                      <Text style={styles.queueInspectHint}>· INSPECT</Text>
                    </View>
                  </View>
                </Pressable>
              );
            })
          ) : (
            <View style={styles.queueTableCard}>
              <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                <View style={styles.queueTableInner}>
                  <View style={styles.queueTableHeaderRow}>
                    <Text style={[styles.queueTableHeaderCell, styles.tableColRef]}>REF CODE</Text>
                    <Text style={[styles.queueTableHeaderCell, styles.tableColPriority]}>
                      PRIORITY
                    </Text>
                    <Text style={[styles.queueTableHeaderCell, styles.tableColHeadline]}>
                      HEADLINE
                    </Text>
                    <Text style={[styles.queueTableHeaderCell, styles.tableColStatus]}>STATUS</Text>
                    <Text style={[styles.queueTableHeaderCell, styles.tableColEta]}>GPS / ETA</Text>
                    <Text style={[styles.queueTableHeaderCell, styles.tableColAction]}>ACTION</Text>
                  </View>
                  {queuePagination.paginatedItems.map((item, idx) => {
                    const prog = getReportStatusProgression(item);
                    const targetLat = item.currentLatitude ?? item.latitude;
                    const targetLng = item.currentLongitude ?? item.longitude;
                    const hasCoords =
                      Number.isFinite(coords.latitude) &&
                      Number.isFinite(coords.longitude) &&
                      !(coords.latitude === 0 && coords.longitude === 0) &&
                      Number.isFinite(targetLat) &&
                      Number.isFinite(targetLng) &&
                      !(targetLat === 0 && targetLng === 0);
                    const dist = hasCoords
                      ? calculateHaversineDistanceKm(
                          coords.latitude,
                          coords.longitude,
                          targetLat,
                          targetLng
                        )
                      : null;
                    const eta = dist !== null ? calculateDynamicEtaMinutes(dist) : null;
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        onPress={() => handleOpenDetailModal(item)}
                        style={({ pressed }) => [
                          styles.queueTableRow,
                          idx % 2 === 1 && styles.queueTableRowAlt,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={[styles.queueTableRefText, styles.tableColRef]} numberOfLines={1}>
                          {item.referenceCode}
                        </Text>
                        <View style={styles.tableColPriority}>
                          <StatusPill
                            label={(item.severity || 'Medium').toUpperCase()}
                            tone={resolveIncidentSeverityTone(item.severity)}
                            surface="light"
                          />
                        </View>
                        <View style={styles.tableColHeadline}>
                          <Text style={styles.queueTableHeadlineText} numberOfLines={1}>
                            {item.title}
                          </Text>
                          <Text style={styles.queueTableSubText} numberOfLines={1}>
                            {item.locationLabel}
                          </Text>
                        </View>
                        <View style={styles.tableColStatus}>
                          <StatusPill
                            label={prog.pillLabel}
                            tone={resolveNormalizedStatusTone(prog.normalizedStatus)}
                            surface="light"
                          />
                        </View>
                        <Text style={[styles.queueTableEtaText, styles.tableColEta]} numberOfLines={1}>
                          {dist !== null && eta !== null ? `${dist.toFixed(1)} km / ${eta}m` : '--'}
                        </Text>
                        <View style={styles.tableColAction}>
                          <View style={styles.tableInspectBadge}>
                            <Text style={styles.tableInspectText}>INSPECT</Text>
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          )}

          {filteredQueueReports.length > 0 ? (
            <PaginationBar
              currentPage={queuePagination.currentPage}
              pageSize={queuePagination.pageSize}
              totalPages={queuePagination.totalPages}
              totalItems={queuePagination.totalItems}
              startIndex={queuePagination.startIndex}
              endIndex={queuePagination.endIndex}
              canPrevPage={queuePagination.canPrevPage}
              canNextPage={queuePagination.canNextPage}
              pageSizeOptions={queuePagination.pageSizeOptions}
              onPrevPage={queuePagination.prevPage}
              onNextPage={queuePagination.nextPage}
              onChangePageSize={queuePagination.setPageSize}
            />
          ) : null}
        </View>
      </ScrollView>

      {/* One-Tap SOS View All Descending Paginated Modal */}
      <Modal
        visible={sosViewAllOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSosViewAllOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.sosModalShell,
              { maxWidth: Math.min(layout.contentMaxWidth, 560), width: '100%' },
            ]}
          >
            <View style={styles.sosModalHeader}>
              <View style={styles.sosLatestTitleGroup}>
                <ShieldAlert size={18} color={COLORS.cherry} />
                <Text style={styles.sosModalTitle}>
                  {`ONE-TAP SOS (${descendingSosList.length})`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close SOS list"
                onPress={() => setSosViewAllOpen(false)}
                style={({ pressed }) => [styles.calloutCloseBtn, pressed && styles.pressed]}
              >
                <X size={18} color={COLORS.ivoryInk} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.sosModalList}>
              {sosModalPagination.paginatedItems.length === 0 ? (
                <Text style={styles.sosLatestEmpty}>No SOS emergencies recorded</Text>
              ) : (
                sosModalPagination.paginatedItems.map((sosItem) => {
                  const prog = getReportStatusProgression(sosItem);
                  return (
                    <Pressable
                      key={`sos-all-${sosItem.id}`}
                      accessibilityRole="button"
                      onPress={() => {
                        setSosViewAllOpen(false);
                        handleOpenDetailModal(sosItem);
                      }}
                      style={({ pressed }) => [styles.queueItem, pressed && styles.pressed]}
                    >
                      <View style={styles.queueItemTop}>
                        <Text style={styles.queueItemCode}>{sosItem.referenceCode}</Text>
                        <View style={styles.queueTopBadges}>
                          <StatusPill
                            label={prog.pillLabel}
                            tone={resolveNormalizedStatusTone(prog.normalizedStatus)}
                            surface="light"
                          />
                          <StatusPill
                            label={(sosItem.severity || 'Medium').toUpperCase()}
                            tone={resolveIncidentSeverityTone(sosItem.severity)}
                            surface="light"
                          />
                        </View>
                      </View>
                      <Text style={styles.sosLatestTitle} numberOfLines={1}>
                        {sosItem.title}
                      </Text>
                      <Text style={styles.sosLatestLoc} numberOfLines={1}>
                        {sosItem.locationLabel || 'Katipunan Municipal Sector'}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>

            <PaginationBar
              currentPage={sosModalPagination.currentPage}
              pageSize={sosModalPagination.pageSize}
              totalPages={sosModalPagination.totalPages}
              totalItems={sosModalPagination.totalItems}
              startIndex={sosModalPagination.startIndex}
              endIndex={sosModalPagination.endIndex}
              canPrevPage={sosModalPagination.canPrevPage}
              canNextPage={sosModalPagination.canNextPage}
              pageSizeOptions={sosModalPagination.pageSizeOptions}
              onPrevPage={sosModalPagination.prevPage}
              onNextPage={sosModalPagination.nextPage}
              onChangePageSize={sosModalPagination.setPageSize}
            />
          </View>
        </View>
      </Modal>

      {/* Confirm Duty Status Change Modal */}
      <Modal
        visible={Boolean(pendingStatusChange)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingStatusChange(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.confirmCard,
              { maxWidth: Math.min(layout.contentMaxWidth, 420), width: '100%' },
            ]}
          >
            <View style={styles.confirmHeader}>
              <AlertTriangle size={20} color={COLORS.warningDark} />
              <Text style={styles.confirmTitle}>Confirm Status Change</Text>
            </View>
            <Text style={styles.confirmQuestion}>
              Switch from {activeReadinessLabel} to {pendingStatusChange?.label ?? ''}?
            </Text>
            <View style={styles.cautionBox}>
              <Text style={styles.cautionText}>
                Broadcasts immediately to command dispatch.
              </Text>
            </View>
            <View style={styles.confirmButtonsRow}>
              <Pressable
                accessibilityRole="button"
                disabled={isUpdatingStatus}
                onPress={() => setPendingStatusChange(null)}
                style={({ pressed }) => [styles.confirmCancelBtn, pressed && styles.pressed]}
              >
                <Text style={styles.confirmCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isUpdatingStatus}
                onPress={() => void handleConfirmDutyStatusChange()}
                style={({ pressed }) => [styles.confirmSubmitBtn, pressed && styles.pressed]}
              >
                {isUpdatingStatus ? (
                  <ActivityIndicator size="small" color={COLORS.ivoryCard} />
                ) : (
                  <Text style={styles.confirmSubmitText}>Confirm</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Rich Incident Detail & Evidence Modal */}
      <Modal
        visible={Boolean(detailIncident)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setDetailIncident(null)}
      >
        <SafeAreaView style={styles.detailRoot} edges={['top', 'bottom']}>
          <View style={styles.detailHeader}>
            <View style={styles.detailHeaderText}>
              <Text style={styles.detailEyebrow}>
                {detailIncident?.referenceCode || 'INCIDENT'} ·{' '}
                {detailIncident ? getReportStatusProgression(detailIncident).pillLabel : ''}
              </Text>
              <Text style={styles.detailTitle} numberOfLines={1}>
                {detailIncident?.title || 'Incident Details'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close incident detail modal"
              onPress={() => setDetailIncident(null)}
              style={({ pressed }) => [styles.detailCloseBtn, pressed && styles.pressed]}
            >
              <X size={18} color={COLORS.textOnDark} />
            </Pressable>
          </View>

          {detailIncident ? (() => {
            const dLat = detailIncident.currentLatitude ?? detailIncident.latitude;
            const dLng = detailIncident.currentLongitude ?? detailIncident.longitude;
            const dPlusCode = isValidGeoCoords(dLat, dLng)
              ? encodePlusCode(dLat, dLng, 11)
              : 'UNRESOLVED';
            const resolvedPlusAddress = resolveDisplayLocationLabel(
              detailIncident.locationLabel,
              dLat,
              dLng
            );
            const extendedDetail = extractReportExtendedFields(detailIncident);
            const contactPhone = detailIncident.reporterContactNumber?.trim() || '';
            const detailCanMarkResponded =
              !isTerminalReportRecord(detailIncident) &&
              getReportStatusProgression(detailIncident).normalizedStatus !== 'Working Progress';

            return (
              <ScrollView
                contentContainerStyle={[
                  styles.detailScroll,
                  {
                    maxWidth: layout.contentMaxWidth,
                    width: '100%',
                    alignSelf: 'center',
                  },
                ]}
              >
                <ClayCard style={styles.detailIvoryCard}>
                  <View style={styles.detailBadgeRow}>
                    <StatusPill
                      label={(detailIncident.severity || 'Medium').toUpperCase()}
                      tone={
                        detailIncident.severity === 'Critical'
                          ? 'danger'
                          : detailIncident.severity === 'High'
                            ? 'warning'
                            : 'info'
                      }
                      surface="light"
                    />
                    <StatusPill label={detailIncident.category} tone="neutral" surface="light" />
                  </View>

                  <View style={styles.detailTelemetryGrid}>
                    <View style={styles.detailTelemetryCell}>
                      <Text style={styles.detailLabel}>REPORTER IP</Text>
                      <Text style={styles.detailMono}>
                        {extendedDetail.submittedIpAddress || 'Unavailable'}
                      </Text>
                    </View>
                    <View style={styles.detailTelemetryCell}>
                      <Text style={styles.detailLabel}>Contact No.</Text>
                      {contactPhone ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void openPhoneDialerSafely(contactPhone)}
                          style={({ pressed }) => [
                            styles.contactLinkRow,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Phone size={13} color={COLORS.surfaceHigh} />
                          <Text style={styles.detailStrong}>{contactPhone}</Text>
                        </Pressable>
                      ) : (
                        <Text style={styles.detailMuted}>Not provided</Text>
                      )}
                    </View>
                  </View>

                  <View style={styles.detailBlock}>
                    <Text style={styles.detailLabel}>INCIDENT DESCRIPTION</Text>
                    <Text style={styles.detailBody}>
                      {detailIncident.note || 'No additional narrative provided.'}
                    </Text>
                  </View>

                  <View style={styles.detailBlock}>
                    <Text style={styles.detailLabel}>PLUS CODE ADDRESS</Text>
                    <Text style={styles.detailStrong}>{resolvedPlusAddress}</Text>
                    <Text style={styles.detailMono}>
                      Plus Code: {dPlusCode} · {dLat.toFixed(5)}, {dLng.toFixed(5)}
                    </Text>
                  </View>

                  {(detailIncident.closureApprovalMode || detailIncident.closureSummary) ? (
                    <View style={styles.closureModeCard}>
                      {detailIncident.closureApprovalMode ? (
                        <Text style={styles.closureModeTitle}>
                          Closure Approval Mode: {detailIncident.closureApprovalMode}
                        </Text>
                      ) : null}
                      {detailIncident.closureSummary ? (
                        <Text style={styles.detailBody}>{detailIncident.closureSummary}</Text>
                      ) : null}
                    </View>
                  ) : null}

                  {extendedDetail.taggedColleagues.length > 0 ? (
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailLabel}>Tagged Unit Colleagues</Text>
                      <View style={styles.taggedColleaguesWrap}>
                        {extendedDetail.taggedColleagues.map((col) => (
                          <View key={col.id} style={styles.taggedColleagueChip}>
                            <Text style={styles.taggedColleagueText}>
                              @{col.fullName} · {col.unit} ({col.rankOrTitle})
                            </Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  <View style={styles.detailHazardBox}>
                    <View style={styles.hazardsTitleRow}>
                      <Sparkles size={14} color={COLORS.errorContainer} />
                      <Text style={styles.hazardsHeading}>AI Scene</Text>
                    </View>
                    <Text style={styles.detailBody}>
                      <Text style={styles.aiFieldLead}>Situation: </Text>
                      {detailIncident.claudeSituationSummary ||
                        detailIncident.roboflowPrediction ||
                        'Standard field assessment in progress.'}
                    </Text>
                    <Text style={styles.detailBody}>
                      <Text style={styles.aiFieldLead}>Hazards: </Text>
                      {detailIncident.claudeVisibleHazards ||
                        'Standard field PPE and perimeter control advised.'}
                    </Text>
                  </View>
                </ClayCard>

                {/* 40-Slot Evidence Gallery */}
                <ClayCard style={styles.detailIvoryCard}>
                  <View style={styles.evidenceHeaderRow}>
                    <View style={styles.evidenceTitleGroup}>
                      <ImageIcon size={16} color={COLORS.surfaceHigh} />
                      <Text style={styles.detailLabel}>
                        EVIDENCE GALLERY ({detailPhotos.length} / {MAX_EVIDENCE_PHOTOS})
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isUploadingEvidence}
                      onPress={() => {
                        const target = detailIncident;
                        setEvidenceCameraTarget(target);
                        setDetailIncident(null);
                        setEvidenceCameraOpen(true);
                      }}
                      style={({ pressed }) => [
                        styles.quickEvidenceBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      {isUploadingEvidence ? (
                        <ActivityIndicator size="small" color={COLORS.ivoryCard} />
                      ) : (
                        <Camera size={14} color={COLORS.ivoryCard} />
                      )}
                      <Text style={styles.quickEvidenceBtnText}>
                        {isUploadingEvidence ? 'Uploading...' : 'Add Evidence'}
                      </Text>
                    </Pressable>
                  </View>

                  {isLoadingEvidences ? (
                    <ActivityIndicator color={COLORS.surfaceHigh} />
                  ) : detailPhotos.length === 0 ? (
                    <Text style={styles.detailMuted}>No evidence photos yet</Text>
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.evidenceStrip}
                    >
                      {detailPhotos.map((photo) => (
                        <View key={photo.id} style={styles.evidenceTile}>
                          <Image
                            source={buildSameOriginImageSource(photo.uri, token, serverUrl)}
                            style={styles.evidenceThumb}
                            resizeMode="cover"
                          />
                          <Text style={styles.evidenceCaption} numberOfLines={1}>
                            {photo.caption}
                          </Text>
                          <Text style={styles.evidenceTime} numberOfLines={1}>
                            {photo.timestamp}
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  )}
                </ClayCard>

                {/* PNP Police Blotter Records Section */}
                {agency === 'PNP' ? (
                  <ClayCard style={styles.detailIvoryCard}>
                    <View style={styles.evidenceHeaderRow}>
                      <View style={styles.evidenceTitleGroup}>
                        <Shield size={16} color={COLORS.agencyPnp} />
                        <Text style={styles.detailLabel}>
                          PNP Police Blotter Records ({detailBlotters.length})
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          const target = detailIncident;
                          setBlotterReportTarget(target);
                          setDetailIncident(null);
                          setBlotterOpen(true);
                        }}
                        style={({ pressed }) => [
                          styles.fileBlotterBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Lock size={13} color={COLORS.ivoryCard} />
                        <Text style={styles.quickEvidenceBtnText}>File Blotter</Text>
                      </Pressable>
                    </View>

                    {isLoadingBlotters ? (
                      <ActivityIndicator color={COLORS.agencyPnp} />
                    ) : detailBlotters.length === 0 ? (
                      <Text style={styles.detailMuted}>No linked blotter records</Text>
                    ) : (
                      <View style={styles.blotterList}>
                        {detailBlotters.map((entry) => (
                          <View key={entry.id} style={styles.blotterCard}>
                            <View style={styles.blotterTopRow}>
                              <Text style={styles.blotterNumber}>{entry.blotterNumber}</Text>
                              <Text style={styles.blotterTime}>
                                {formatStampExact(entry.createdAt)}
                              </Text>
                            </View>
                            <Text style={styles.blotterClass}>
                              {entry.incidentClassification}
                            </Text>
                            <Text style={styles.blotterMeta} numberOfLines={2}>
                              Complainant: {entry.complainantName} · Seal: {entry.cryptographicSeal.slice(0, 16)}...
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </ClayCard>
                ) : null}

                {/* Detail Modal Tactical Action Bar */}
                <View style={styles.detailActionsCol}>
                  {detailCanMarkResponded ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={isMarkingDetailResponded}
                      onPress={() => void handleMarkDetailResponded(detailIncident)}
                      style={({ pressed }) => [styles.detailRespondedBtn, pressed && styles.pressed]}
                    >
                      {isMarkingDetailResponded ? (
                        <ActivityIndicator size="small" color={COLORS.ivoryCard} />
                      ) : (
                        <ClipboardCheck size={16} color={COLORS.ivoryCard} />
                      )}
                      <Text style={styles.detailClosureBtnText}>
                        {isMarkingDetailResponded ? 'Updating...' : 'Mark Responded'}
                      </Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const target = detailIncident;
                      setDetailIncident(null);
                      setClosureTarget(target);
                    }}
                    style={({ pressed }) => [styles.detailClosureBtn, pressed && styles.pressed]}
                  >
                    <FileCheck2 size={16} color={COLORS.ivoryCard} />
                    <Text style={styles.detailClosureBtnText}>Close / Evidence</Text>
                  </Pressable>

                  {agency === 'PNP' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        const target = detailIncident;
                        setBlotterReportTarget(target);
                        setDetailIncident(null);
                        setBlotterOpen(true);
                      }}
                      style={({ pressed }) => [styles.detailPnpBtn, pressed && styles.pressed]}
                    >
                      <Shield size={16} color={COLORS.ivoryCard} />
                      <Text style={styles.detailClosureBtnText}>File Blotter</Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setBackupOptionsTarget(detailIncident)}
                    style={({ pressed }) => [styles.detailBackupBtn, pressed && styles.pressed]}
                  >
                    <Send size={16} color={COLORS.textOnDark} />
                    <Text style={styles.detailBackupBtnText}>Request Deploy</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const targetId = detailIncident.id;
                      setDetailIncident(null);
                      router.push({
                        pathname: '/(responder)/navigation-gis',
                        params: { reportId: targetId },
                      });
                    }}
                    style={({ pressed }) => [styles.detailNavBtn, pressed && styles.pressed]}
                  >
                    <Navigation size={16} color={COLORS.ivoryInk} />
                    <Text style={styles.detailNavBtnText}>Focus Map</Text>
                  </Pressable>
                </View>
              </ScrollView>
            );
          })() : null}
        </SafeAreaView>
      </Modal>

      {/* BackupOptionsModal Sheet (Strictly NO Hotlines) */}
      <Modal
        visible={Boolean(backupOptionsTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setBackupOptionsTarget(null)}
      >
        <View style={styles.sheetBackdrop}>
          <View
            style={[
              styles.sheetCard,
              { maxWidth: layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
            ]}
          >
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeaderText}>
                <Text style={styles.sheetEyebrow}>
                  BACKUP & DISTRESS · {backupOptionsTarget?.referenceCode || ''}
                </Text>
                <Text style={styles.sheetTitle}>Select Tactical Escalation</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close backup options"
                onPress={() => setBackupOptionsTarget(null)}
                style={({ pressed }) => [styles.calloutCloseBtn, pressed && styles.pressed]}
              >
                <X size={18} color={COLORS.ivoryInk} />
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={isSendingBackupOption}
              onPress={() => void handleBackupSheetAction('ADMIN_BACKUP')}
              style={({ pressed }) => [styles.sheetOptionPrimary, pressed && styles.pressed]}
            >
              <Send size={18} color={COLORS.ivoryCard} />
              <View style={styles.sheetOptionTextWrap}>
                <Text style={styles.sheetOptionTitle}>Request Admin Backup</Text>
                <Text style={styles.sheetOptionSub}>Request LDRRMO reinforcement</Text>
              </View>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={isSendingBackupOption}
              onPress={() => void handleBackupSheetAction('TACTICAL_DISTRESS')}
              style={({ pressed }) => [styles.sheetOptionDistress, pressed && styles.pressed]}
            >
              <Radio size={18} color={COLORS.ivoryCard} />
              <View style={styles.sheetOptionTextWrap}>
                <Text style={styles.sheetOptionTitle}>Broadcast Tactical Distress</Text>
                <Text style={styles.sheetOptionSub}>Alert nearby field units</Text>
              </View>
            </Pressable>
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
          showToast('Closure evidence submitted for LDRRMO Admin review.', 'success');
          void loadOperationalData(true);
        }}
      />

      <AntiSpoofIncidentCamera
        visible={evidenceCameraOpen}
        onClose={() => {
          setEvidenceCameraOpen(false);
          setEvidenceCameraTarget(null);
        }}
        onCapture={(capture) => void handleQuickEvidenceCapture(capture)}
      />

      {agency === 'PNP' && (
        <PoliceBlotterModal
          isOpen={blotterOpen}
          onClose={() => {
            setBlotterOpen(false);
            setBlotterReportTarget(null);
          }}
          reportId={(blotterReportTarget ?? heroIncident)?.id}
          defaultLocation={
            (blotterReportTarget ?? heroIncident)?.locationLabel ||
            'Katipunan, Zamboanga del Norte'
          }
          defaultOfficerName={session?.fullName || 'PNP Duty Officer'}
          defaultOfficerBadge={session?.employeeOrResidentId || 'PNP-KAT-01'}
          onSubmitBlotter={filePoliceBlotterAction}
          onSuccess={(entry) => {
            showToast(`Blotter ${entry.blotterNumber} cryptographically sealed.`, 'success');
            const targetId = blotterReportTarget?.id ?? detailIncident?.id;
            if (targetId) {
              void fetchBlottersForReport(targetId);
            }
          }}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  headerIconBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCommsBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    borderWidth: 1,
    borderColor: COLORS.glassBorderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  headerCommsBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  headerCommsBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: RADII.full,
    paddingHorizontal: 4,
    backgroundColor: COLORS.warning,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCommsBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  unitCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  unitTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  unitIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  agencyIconCircle: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitNameCol: {
    flex: 1,
    gap: 2,
  },
  unitCodeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  unitCode: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  agencyBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  agencyBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  unitSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  statusToggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  statusToggleChip: {
    flexGrow: 1,
    minWidth: '30%',
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.xs + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusToggleChipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  statusToggleText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  statusToggleTextActive: {
    color: COLORS.ivoryCard,
  },
  gpsStripRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  gpsWell: {
    flex: 1,
    minWidth: 160,
    minHeight: TOUCH_MIN,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  gpsWellText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
  },
  pingGpsBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  pingGpsBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  headerBlotterBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  headerBlotterBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  kpiCard: {
    width: '48.8%',
    flexGrow: 1,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
  },
  kpiValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 6,
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
  },
  kpiValueSuccess: {
    fontSize: 22,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.successDark,
  },
  kpiSub: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  scopePillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  scopePill: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceContainer,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopePillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  scopePillText: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.textOnDark,
  },
  scopePillTextActive: {
    color: COLORS.onPrimary,
  },
  scopeBadge: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.tertiary,
  },
  telemetryRibbon: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  telemetryCell: {
    flex: 1,
    backgroundColor: COLORS.surfaceContainer,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    padding: SPACING.sm,
    alignItems: 'center',
    gap: 3,
  },
  telemetryLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMutedOnDark,
    textAlign: 'center',
  },
  telemetryValue: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.primary,
  },
  analyticsPanelCard: {
    gap: SPACING.sm,
  },
  analyticsHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    paddingBottom: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
  },
  analyticsTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  analyticsTitle: {
    fontWeight: '900',
    color: COLORS.cherry,
    letterSpacing: 0.4,
  },
  analyticsTzPill: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  analyticsTzText: {
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  analyticsChartsGrid: {
    gap: SPACING.sm,
  },
  analyticsChartsGridTablet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  analyticsChartHalf: {
    flex: 1,
    minWidth: 0,
  },
  loadingBox: {
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  loadingText: {
    fontSize: 13,
    color: COLORS.textMutedOnDark,
  },
  heroCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
    borderWidth: 2,
    borderColor: COLORS.primary,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  codeRedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.errorContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.sm,
  },
  codeRedText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.6,
  },
  aiVerifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.ivoryWell,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.sm,
  },
  aiVerifiedText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  heroRef: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  heroCategory: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.surfaceHigh,
  },
  heroLocationBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm,
  },
  heroLocationTextWrap: {
    flex: 1,
    gap: 2,
  },
  heroLocationLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  heroPlusCode: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  hazardsBox: {
    backgroundColor: COLORS.lightRoseSoftBg,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    gap: 4,
  },
  hazardsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hazardsHeading: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.errorContainer,
  },
  hazardsBody: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.ivoryInk,
  },
  secondaryNavRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.xs,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  emptyHeroCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  errorHeroCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1.5,
    borderColor: COLORS.errorContainer,
  },
  emptyHeroTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.ivoryInk,
    textAlign: 'center',
  },
  emptyHeroSub: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.ivorySubtleInk,
    textAlign: 'center',
  },
  quickSection: {
    gap: SPACING.xs,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    color: COLORS.textMutedOnDark,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  quickBtnSuccess: {
    flex: 1,
    minWidth: 140,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.successDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  quickBtnCrimson: {
    flex: 1,
    minWidth: 140,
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
  quickBtnPnp: {
    flex: 1,
    minWidth: 140,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  quickBtnLightText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  queueSection: {
    gap: SPACING.xs,
  },
  queueHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  queueTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  queueCount: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  viewToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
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
    backgroundColor: COLORS.cherry,
  },
  viewToggleText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  viewToggleTextActive: {
    color: COLORS.ivoryCard,
  },
  emptyQueueBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryBeige,
  },
  emptyQueueText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  queueItem: {
    minHeight: TOUCH_MIN + 20,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.md,
    gap: SPACING.xs,
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 3,
  },
  queueItemTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  queueItemCode: {
    fontSize: 12.5,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  queueItemTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  queueItemMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
  },
  queueMetaInline: {
    flex: 1,
    minWidth: 140,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  queueEtaInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  queueMetaText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  queueEtaText: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  queueInspectHint: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.cherry,
  },
  queueTableCard: {
    backgroundColor: COLORS.ivoryCream,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryBeige,
    overflow: 'hidden',
  },
  queueTableInner: {
    minWidth: 680,
  },
  queueTableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  queueTableHeaderCell: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.cherry,
    letterSpacing: 0.4,
  },
  queueTableRow: {
    minHeight: TOUCH_MIN + 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
    gap: SPACING.sm,
  },
  queueTableRowAlt: {
    backgroundColor: COLORS.ivoryCream,
  },
  tableColRef: {
    width: 108,
  },
  tableColPriority: {
    width: 104,
  },
  tableColHeadline: {
    width: 190,
    gap: 1,
  },
  tableColStatus: {
    width: 148,
  },
  tableColEta: {
    width: 108,
  },
  tableColAction: {
    width: 82,
    alignItems: 'flex-end',
  },
  queueTableRefText: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  queueTableHeadlineText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  queueTableSubText: {
    fontSize: 11.5,
    color: COLORS.ivorySubtleInk,
  },
  queueTableEtaText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  tableInspectBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.cherry,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableInspectText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.cherry,
  },
  queueFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  queueFilterTab: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceContainer,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  queueFilterTabActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  queueFilterTabText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  queueFilterTabTextActive: {
    color: COLORS.onPrimary,
  },
  queueSearchBox: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    paddingHorizontal: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  queueSearchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    color: COLORS.textOnDark,
  },
  queueClearBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueTopBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  confirmCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 2,
    borderColor: COLORS.warning,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  confirmTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  confirmQuestion: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  confirmTargetText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  cautionBox: {
    backgroundColor: COLORS.lightAmberBg,
    borderWidth: 1,
    borderColor: COLORS.warning,
    borderRadius: RADII.md,
    padding: SPACING.sm,
  },
  cautionText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.warningDark,
  },
  confirmButtonsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingTop: 4,
  },
  confirmCancelBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  confirmSubmitBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmSubmitText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  detailRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceHighest,
    gap: SPACING.sm,
  },
  detailHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  detailEyebrow: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.primary,
  },
  detailTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.textOnDark,
  },
  detailCloseBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailScroll: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  detailIvoryCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  detailBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  detailBlock: {
    gap: 3,
  },
  detailLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.4,
  },
  detailStrong: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  detailBody: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.ivoryInk,
  },
  detailMono: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  detailMuted: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  detailTelemetryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  detailTelemetryCell: {
    flex: 1,
    minWidth: 140,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 3,
  },
  contactLinkRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  closureModeCard: {
    backgroundColor: COLORS.lightMintBg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.lightMintBorder,
    padding: SPACING.sm,
    gap: 3,
  },
  closureModeTitle: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.successDark,
  },
  taggedColleaguesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 2,
  },
  taggedColleagueChip: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  taggedColleagueText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
  },
  aiFieldLead: {
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
  },
  detailRespondedBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyRhu,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  detailPnpBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  detailHazardBox: {
    backgroundColor: COLORS.lightRoseSoftBg,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    gap: 4,
  },
  reporterContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  evidenceHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  evidenceTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickEvidenceBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fileBlotterBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickEvidenceBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  evidenceStrip: {
    gap: SPACING.sm,
    paddingTop: 4,
  },
  evidenceTile: {
    width: 140,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: 6,
    gap: 4,
  },
  evidenceThumb: {
    width: '100%',
    height: 92,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceLowest,
  },
  evidenceCaption: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  evidenceTime: {
    fontSize: 10,
    color: COLORS.ivorySubtleInk,
  },
  blotterList: {
    gap: SPACING.xs,
  },
  blotterCard: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 2,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.agencyPnp,
  },
  blotterTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  blotterNumber: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.agencyPnp,
  },
  blotterTime: {
    fontSize: 10.5,
    color: COLORS.ivorySubtleInk,
  },
  blotterClass: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  blotterMeta: {
    fontSize: 11,
    color: COLORS.ivorySubtleInk,
  },
  detailActionsCol: {
    gap: SPACING.xs,
  },
  detailBackupBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    borderWidth: 1,
    borderColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  detailBackupBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.textOnDark,
  },
  detailClosureBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.successDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  detailClosureBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  detailNavBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  detailNavBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'flex-end',
    padding: SPACING.md,
  },
  sheetCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 2,
    borderColor: COLORS.primary,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  sheetHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sheetEyebrow: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  calloutCloseBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptionPrimary: {
    minHeight: TOUCH_MIN + 14,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    padding: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  sheetOptionDistress: {
    minHeight: TOUCH_MIN + 14,
    borderRadius: RADII.md,
    backgroundColor: COLORS.errorContainer,
    padding: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  sheetOptionTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sheetOptionTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  sheetOptionSub: {
    fontSize: 11.5,
    color: COLORS.onPrimaryContainer,
  },
  pressed: {
    opacity: 0.8,
  },
  sosLatestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    flexWrap: 'wrap',
  },
  sosLatestTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sosLatestHeading: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.cherry,
    letterSpacing: 0.4,
  },
  viewAllBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.full,
    backgroundColor: COLORS.cherry,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewAllBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  sosLatestRow: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
    gap: 4,
  },
  sosLatestMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sosLatestTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  sosLatestLoc: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
    fontWeight: '600',
  },
  sosLatestEmpty: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
    fontWeight: '700',
  },
  sosModalShell: {
    maxHeight: '86%',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sosModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  sosModalTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  sosModalList: {
    gap: SPACING.xs,
    paddingVertical: SPACING.xs,
  },
});

export default ResponderIncidentsScreen;
