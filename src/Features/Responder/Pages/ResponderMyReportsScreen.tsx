// [Layer: App/Responder]
// my-reports.tsx -- Responder Incident Logs & Reports console backed by PostgreSQL APIs
// (/api/reports/mine, /api/reports/agency/{unit}, /api/reports, /api/reports/{id}/evidences).
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  Activity,
  ArrowLeft,
  ArrowUpDown,
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  Eye,
  FileCheck2,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  NotebookText,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import { ClayCard } from '@/Shared/ClayCard';
import { ClayButton } from '@/Shared/ClayButton';
import { PaginationBar } from '@/Shared/PaginationBar';
import { StatusPill, type StatusPillTone } from '@/Shared/StatusPill';
import { ClosureEvidenceModal } from '@/Features/Tactical/Components/ClosureEvidenceModal';
import {
  AntiSpoofIncidentCamera,
  type AntiSpoofIncidentCaptureResult,
} from '@/Shared/Vision/AntiSpoofIncidentCamera';
import { useSession } from '@/Hooks/useSession';
import { useGpsLocation } from '@/Hooks/useGpsLocation';
import { useResponderActions, type ResponderColleagueItem } from '@/Features/Responder/Hooks/useResponderActions';
import { usePagination } from '@/Hooks/usePagination';
import { PAGE_SIZE_OPTIONS } from '@/Libs/Domain/pagination';
import { useToasts } from '@/Hooks/useToasts';
import {
  createReport,
  getAgencyReports,
  getMyReports,
  getReportEvidences,
  uploadReportEvidence,
  type ReportEvidenceItem,
} from '@/Endpoints/reportsApi';
import { generateClientRequestId } from '@/Libs/Services/outboxQueue';
import {
  buildSameOriginImageSource,
  resolveAgency,
} from '@/Libs/Domain/uiSecurityHelpers';
import {
  buildLocationPayloadWithLandmarkPurok,
  exchangeLandmarkPurokToPlusCode,
  exchangePlusCodeToLandmarkPurok,
  type PlusCodeLandmarkExchangeResult,
} from '@/Libs/Domain/addressResolver';
import { encodePlusCode, extractLeadingPlusCode } from '@/Libs/Domain/plusCode';
import { isIncidentVisibleToViewer } from '@/Libs/Domain/radarPointerCategories';
import { getReportStatusProgression } from '@/Libs/Domain/reportStatusProgression';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import type {
  CreateReportPayload,
  IncidentCategory,
  IncidentSeverity,
  ReportItem,
} from '@/Types/contracts';

type AgencyCode = 'RHU' | 'FIRE' | 'PNP';
type LogFilterTab = 'ALL' | 'ACTIVE' | 'WORKING_PROGRESS' | 'DONE';
type LogSortMode = 'NEWEST' | 'SEVERITY' | 'OLDEST';
type LogViewMode = 'card' | 'table';
type CameraPurpose = 'CREATE' | 'DETAIL' | null;

interface CapturedDraftPhoto {
  id: string;
  url: string;
  caption: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  locationLabel: string;
  isBlurry: boolean;
  timestamp: string;
}

const MAX_EVIDENCE_PHOTOS = 40;

const CATEGORIES: ReadonlyArray<{ value: IncidentCategory; label: string }> = [
  { value: 'MedicalEmergency', label: 'Medical Emergency' },
  { value: 'StructuralFire', label: 'Structural Fire' },
  { value: 'CrimeOrSecurity', label: 'Crime / Security' },
  { value: 'VehicularAccident', label: 'Vehicular Accident' },
];

const SEVERITIES: readonly IncidentSeverity[] = ['Critical', 'High', 'Medium', 'Low'];

const getAgencyHeaderMeta = (
  agency: AgencyCode
): {
  eyebrow: string;
  title: string;
  defaultCategory: IncidentCategory;
  kpiLabels: { total: string; active: string; approved: string; done: string };
} => {
  if (agency === 'FIRE') {
    return {
      eyebrow: 'BFP Fire Protection',
      title: 'Reports',
      defaultCategory: 'StructuralFire',
      kpiLabels: {
        total: 'Reports',
        active: 'Ongoing',
        approved: 'Actioned',
        done: 'Closed',
      },
    };
  }
  if (agency === 'PNP') {
    return {
      eyebrow: 'PNP Police',
      title: 'Incident Logs',
      defaultCategory: 'CrimeOrSecurity',
      kpiLabels: {
        total: 'Total Logged',
        active: 'Ongoing',
        approved: 'Actioned',
        done: 'Closed',
      },
    };
  }
  return {
    eyebrow: 'RHU EMS',
    title: 'Incident Logs',
    defaultCategory: 'MedicalEmergency',
    kpiLabels: {
      total: 'Total Logged',
      active: 'Active',
      approved: 'Approved',
      done: 'Done',
    },
  };
};

const severityRank = (sev?: string | null): number => {
  const s = (sev || '').trim().toLowerCase();
  if (s === 'critical') return 4;
  if (s === 'high') return 3;
  if (s === 'medium') return 2;
  return 1;
};

const formatStampExact = (input?: string | null): string => {
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toLocaleString();
  return d.toLocaleString();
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

const isDoneStatus = (report: ReportItem): boolean => {
  const prog = getReportStatusProgression(report);
  const raw = (report.status || '').trim().toLowerCase();
  return prog.normalizedStatus === 'Done' || raw === 'resolved' || raw === 'closed';
};

const isWorkingProgressStatus = (report: ReportItem): boolean => {
  const prog = getReportStatusProgression(report);
  return prog.normalizedStatus === 'Working Progress' && !isDoneStatus(report);
};

const isActiveWorkingReport = (report: ReportItem): boolean => {
  const prog = getReportStatusProgression(report);
  if (prog.normalizedStatus === 'Done' || prog.normalizedStatus === 'Rejected') {
    return false;
  }
  return prog.normalizedStatus === 'Dispatched' || prog.normalizedStatus === 'Working Progress';
};

const isReportVerified = (report: ReportItem): boolean => {
  const prog = getReportStatusProgression(report);
  return Boolean(report.verifiedAt) || prog.currentStage >= 1;
};

const getPillTone = (report: ReportItem): StatusPillTone => {
  const prog = getReportStatusProgression(report);
  if (prog.normalizedStatus === 'Done') return 'success';
  if (prog.normalizedStatus === 'Rejected') return 'danger';
  if (prog.normalizedStatus === 'Submitted') return 'warning';
  return 'info';
};

export const ResponderMyReportsScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const { session, token, serverUrl } = useSession();
  const { coords, isHardwareLocked, locationLabel, plusCode, refreshLocation } = useGpsLocation();
  const { showToast } = useToasts();
  const { loadUnitColleagues, submitClosureEvidenceAction } = useResponderActions();

  const agency = resolveAgency(session?.unit);
  const agencyMeta = useMemo(() => getAgencyHeaderMeta(agency), [agency]);

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const [filterTab, setFilterTab] = useState<LogFilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortMode, setSortMode] = useState<LogSortMode>('NEWEST');
  const [viewMode, setViewMode] = useState<LogViewMode>('card');

  const [cameraPurpose, setCameraPurpose] = useState<CameraPurpose>(null);

  // Create Incident Report Modal state
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>('');
  const [newCategory, setNewCategory] = useState<IncidentCategory>(agencyMeta.defaultCategory);
  const [newSeverity, setNewSeverity] = useState<IncidentSeverity>('Critical');
  const [newLocationLabel, setNewLocationLabel] = useState<string>('');
  const [hasEditedLocation, setHasEditedLocation] = useState<boolean>(false);
  const [locationExchange, setLocationExchange] =
    useState<PlusCodeLandmarkExchangeResult | null>(null);
  const [unitColleagues, setUnitColleagues] = useState<ResponderColleagueItem[]>([]);
  const [selectedColleagueIds, setSelectedColleagueIds] = useState<string[]>([]);
  const [isLoadingColleagues, setIsLoadingColleagues] = useState<boolean>(false);
  const [newNote, setNewNote] = useState<string>('');
  const [draftPhotos, setDraftPhotos] = useState<CapturedDraftPhoto[]>([]);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState<boolean>(false);

  // Detail & 40-Slot Evidence Modal state
  const [detailTarget, setDetailTarget] = useState<ReportItem | null>(null);
  const [evidences, setEvidences] = useState<ReportEvidenceItem[]>([]);
  const [isLoadingEvidences, setIsLoadingEvidences] = useState<boolean>(false);
  const [isUploadingEvidence, setIsUploadingEvidence] = useState<boolean>(false);
  const [expandedPhotoUri, setExpandedPhotoUri] = useState<string | null>(null);

  // Closure Evidence Modal state
  const [closureTarget, setClosureTarget] = useState<ReportItem | null>(null);

  const loadReports = useCallback(
    async (quiet = false): Promise<void> => {
      if (!quiet) setIsLoading(true);
      try {
        const [myRes, agencyRes] = await Promise.allSettled([
          getMyReports(),
          getAgencyReports(agency),
        ]);

        const myOk = myRes.status === 'fulfilled';
        const agencyOk = agencyRes.status === 'fulfilled';

        if (!myOk && !agencyOk) {
          const message =
            myRes.status === 'rejected' && myRes.reason instanceof Error
              ? myRes.reason.message
              : agencyRes.status === 'rejected' && agencyRes.reason instanceof Error
                ? agencyRes.reason.message
                : 'Unable to load responder incident logs.';
          showToast(message, 'error');
          return;
        }

        const combined: ReportItem[] = [];
        const myReportIds = new Set<string>();

        if (myOk && Array.isArray(myRes.value)) {
          myRes.value.forEach((item) => {
            if (item && item.id) {
              myReportIds.add(item.id.trim().toLowerCase());
              combined.push(item);
            }
          });
        }

        if (agencyOk && Array.isArray(agencyRes.value)) {
          agencyRes.value.forEach((item) => {
            if (item && item.id) {
              combined.push(item);
            }
          });
        }

        const deduped = new Map<string, ReportItem>();
        combined.forEach((item) => {
          const key = item.id.trim().toLowerCase();
          if (!deduped.has(key)) {
            deduped.set(key, item);
          }
        });

        const visible = Array.from(deduped.values()).filter((r) => {
          const key = r.id.trim().toLowerCase();
          const isOwn =
            myReportIds.has(key) ||
            (Boolean(session?.userId) && r.reporterId === session?.userId);
          if (isOwn) return true;

          return isIncidentVisibleToViewer(
            {
              id: r.id,
              isOwnReport: false,
              category: r.category,
              title: r.title,
              description: r.note,
              severity: r.severity,
              pointerIconType: r.pointerIconType,
              visibilityScope: r.visibilityScope,
              recommendedAgencyUnit: r.recommendedAgencyUnit,
              allocatedUnitCode: r.allocatedUnitCode,
              dispatchedUnits: r.dispatchedUnits,
            },
            agency
          );
        });

        setReports(visible);
        setDetailTarget((prev) =>
          prev ? visible.find((item) => item.id === prev.id) ?? prev : null
        );
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Unable to load responder incident logs.',
          'error'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [agency, session?.userId, showToast]
  );

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const fetchEvidencesForReport = useCallback(
    async (reportId: string): Promise<void> => {
      setIsLoadingEvidences(true);
      try {
        const list = await getReportEvidences(reportId);
        setEvidences(Array.isArray(list) ? list : []);
      } catch {
        setEvidences([]);
      } finally {
        setIsLoadingEvidences(false);
      }
    },
    []
  );

  const handleOpenDetailModal = useCallback(
    (report: ReportItem): void => {
      setDetailTarget(report);
      setEvidences([]);
      void fetchEvidencesForReport(report.id);
    },
    [fetchEvidencesForReport]
  );

  const handleOpenCreateModal = useCallback((): void => {
    const defaultPlus = encodePlusCode(coords.latitude, coords.longitude, 11);
    const defaultAddress = buildLocationPayloadWithLandmarkPurok({
      plusCode: defaultPlus || plusCode,
      landmarkOrPurok: locationLabel,
      latitude: coords.latitude,
      longitude: coords.longitude,
    });
    setNewTitle('');
    setNewCategory(agencyMeta.defaultCategory);
    setNewSeverity('Critical');
    setNewLocationLabel(defaultAddress);
    setHasEditedLocation(false);
    setLocationExchange(null);
    setSelectedColleagueIds([]);
    setNewNote('');
    setDraftPhotos([]);
    setCreateModalOpen(true);

    setIsLoadingColleagues(true);
    void loadUnitColleagues(agency)
      .then((list) => {
        const filtered = (Array.isArray(list) ? list : []).filter(
          (item) =>
            resolveAgency(item.unit) === agency &&
            item.id !== session?.userId
        );
        setUnitColleagues(filtered);
      })
      .catch(() => {
        setUnitColleagues([]);
      })
      .finally(() => {
        setIsLoadingColleagues(false);
      });
  }, [
    agency,
    agencyMeta.defaultCategory,
    coords.latitude,
    coords.longitude,
    loadUnitColleagues,
    locationLabel,
    plusCode,
    session?.userId,
  ]);

  const toggleTaggedColleague = useCallback((colleagueId: string): void => {
    void Haptics.selectionAsync();
    setSelectedColleagueIds((prev) =>
      prev.includes(colleagueId)
        ? prev.filter((id) => id !== colleagueId)
        : [...prev, colleagueId]
    );
  }, []);

  const handleExchangeCreateLocation = useCallback((): void => {
    void Haptics.selectionAsync();
    const raw = newLocationLabel.trim();
    const baseLat = draftPhotos[0]?.latitude ?? coords.latitude;
    const baseLng = draftPhotos[0]?.longitude ?? coords.longitude;
    const baseCoords = { latitude: baseLat, longitude: baseLng };

    if (!raw) {
      const gpsPlus = encodePlusCode(baseLat, baseLng, 11);
      const fromGps = exchangePlusCodeToLandmarkPurok(gpsPlus, baseCoords);
      setLocationExchange(fromGps);
      setNewLocationLabel(fromGps.formattedAddress);
      setHasEditedLocation(false);
      showToast('Resolved current GPS to Plus Code & Barangay.', 'info');
      return;
    }

    const leadingPlus = extractLeadingPlusCode(raw);
    const exchanged = leadingPlus
      ? exchangePlusCodeToLandmarkPurok(leadingPlus, baseCoords)
      : exchangeLandmarkPurokToPlusCode(raw);

    if (exchanged.valid) {
      setLocationExchange(exchanged);
      setNewLocationLabel(exchanged.formattedAddress);
      setHasEditedLocation(true);
      showToast(
        `Exchanged: ${exchanged.shortPlusCode} <-> ${exchanged.landmarkOrPurok}`,
        'success'
      );
    } else {
      setLocationExchange(null);
      showToast(
        'Enter a Katipunan Plus Code (e.g. G77M+VMP), Purok 1-7, or Barangay/Landmark.',
        'warning'
      );
    }
  }, [coords.latitude, coords.longitude, draftPhotos, newLocationLabel, showToast]);

  const kpiCounts = useMemo(() => {
    let active = 0;
    let approved = 0;
    let workingProgress = 0;
    let done = 0;

    reports.forEach((r) => {
      if (isActiveWorkingReport(r)) active += 1;
      if (isReportVerified(r)) approved += 1;
      if (isWorkingProgressStatus(r)) workingProgress += 1;
      if (isDoneStatus(r)) done += 1;
    });

    return {
      total: reports.length,
      active,
      approved,
      workingProgress,
      done,
    };
  }, [reports]);

  const filteredReports = useMemo<ReportItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = reports.filter((r) => {
      if (filterTab === 'ACTIVE' && !isActiveWorkingReport(r)) return false;
      if (filterTab === 'WORKING_PROGRESS' && !isWorkingProgressStatus(r)) return false;
      if (filterTab === 'DONE' && !isDoneStatus(r)) return false;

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

    return [...filtered].sort((a, b) => {
      if (sortMode === 'OLDEST') {
        return (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0);
      }
      if (sortMode === 'SEVERITY') {
        const sevDiff = severityRank(b.severity) - severityRank(a.severity);
        if (sevDiff !== 0) return sevDiff;
      }
      return (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0);
    });
  }, [reports, filterTab, searchQuery, sortMode]);

  const pagination = usePagination(filteredReports, {
    initialPage: 1,
    initialPageSize: 10,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
  });

  const detailPhotos = useMemo(() => {
    const items: Array<{
      id: string;
      uri: string;
      caption: string;
      timestamp: string;
    }> = [];

    evidences.forEach((ev, idx) => {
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

    if (detailTarget?.imageCapturePath) {
      const rawPath = detailTarget.imageCapturePath.trim();
      const fallbackPath =
        rawPath.startsWith('/') || /^https?:\/\//i.test(rawPath) || /^data:/i.test(rawPath)
          ? rawPath
          : `/api/reports/${encodeURIComponent(detailTarget.id)}/image`;
      const primaryUri = resolveRemoteImageUri(fallbackPath, serverUrl);
      if (primaryUri && !items.some((item) => item.uri === primaryUri)) {
        items.unshift({
          id: `primary-${detailTarget.id}`,
          uri: primaryUri,
          caption: 'Primary Field Evidence Snapshot',
          timestamp: formatStampExact(detailTarget.createdAt),
        });
      }
    }

    return items.slice(0, MAX_EVIDENCE_PHOTOS);
  }, [detailTarget, evidences, serverUrl]);

  const handleCameraCaptured = useCallback(
    async (capture: AntiSpoofIncidentCaptureResult): Promise<void> => {
      const purpose = cameraPurpose;
      setCameraPurpose(null);
      const stamp = formatStampExact(null);

      if (purpose === 'CREATE') {
        const newDraft: CapturedDraftPhoto = {
          id: `draft-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          url: capture.dataUrl,
          caption: `Live GPS Evidence (${stamp})`,
          latitude: capture.latitude,
          longitude: capture.longitude,
          accuracy: capture.accuracy,
          locationLabel: capture.locationLabel,
          isBlurry: capture.isBlurry,
          timestamp: stamp,
        };
        setDraftPhotos((prev) => [...prev, newDraft].slice(0, MAX_EVIDENCE_PHOTOS));
        if (!newLocationLabel.trim() && capture.locationLabel) {
          setNewLocationLabel(capture.locationLabel);
        }
        return;
      }

      if (purpose === 'DETAIL' && detailTarget) {
        setIsUploadingEvidence(true);
        try {
          await uploadReportEvidence(
            detailTarget.id,
            capture.dataUrl,
            `Responder Evidence (${stamp})`
          );
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined
          );
          showToast('Evidence photo uploaded to PostgreSQL.', 'success');
          await Promise.all([
            fetchEvidencesForReport(detailTarget.id),
            loadReports(true),
          ]);
        } catch (err: unknown) {
          showToast(
            err instanceof Error ? err.message : 'Failed to upload evidence photo.',
            'error'
          );
        } finally {
          setIsUploadingEvidence(false);
        }
      }
    },
    [cameraPurpose, detailTarget, fetchEvidencesForReport, loadReports, newLocationLabel, showToast]
  );

  const handleCreateSubmit = async (): Promise<void> => {
    if (!newTitle.trim()) {
      showToast('Enter an incident title before submitting.', 'warning');
      return;
    }

    setIsSubmittingCreate(true);
    try {
      const primary = draftPhotos[0];
      const trimmedLocInput = newLocationLabel.trim();
      const leadingPlus = extractLeadingPlusCode(trimmedLocInput);
      const exchanged =
        locationExchange && locationExchange.valid
          ? locationExchange
          : trimmedLocInput
            ? leadingPlus
              ? exchangePlusCodeToLandmarkPurok(leadingPlus, coords)
              : exchangeLandmarkPurokToPlusCode(trimmedLocInput)
            : null;

      const lat =
        primary?.latitude ??
        (exchanged && exchanged.valid ? exchanged.latitude : coords.latitude);
      const lng =
        primary?.longitude ??
        (exchanged && exchanged.valid ? exchanged.longitude : coords.longitude);
      const resolvedPlus = encodePlusCode(lat, lng, 11);
      const resolvedLoc = buildLocationPayloadWithLandmarkPurok({
        plusCode:
          exchanged && exchanged.valid ? exchanged.shortPlusCode : resolvedPlus,
        landmarkOrPurok:
          exchanged && exchanged.valid
            ? exchanged.landmarkOrPurok
            : trimmedLocInput || primary?.locationLabel || locationLabel,
        barangay: exchanged && exchanged.valid ? exchanged.barangay : undefined,
        latitude: lat,
        longitude: lng,
      });

      const taggedNames = unitColleagues
        .filter((c) => selectedColleagueIds.includes(c.id))
        .map((c) => c.displayName || c.fullName);
      const baseNote = newNote.trim() || `${agency} responder field incident log.`;
      const noteWithColleagues =
        taggedNames.length > 0
          ? `${baseNote}\n[Tagged ${agency} Colleagues: ${taggedNames.join(', ')}]`
          : baseNote;

      const payload: CreateReportPayload = {
        title: newTitle.trim(),
        note: noteWithColleagues,
        category: newCategory,
        severity: newSeverity,
        latitude: lat,
        longitude: lng,
        gpsAccuracyMeters: primary?.accuracy ?? coords.accuracy,
        isHardwareGeolocated: isHardwareLocked || Boolean(primary),
        isBlurry: primary?.isBlurry ?? false,
        requiresManualVerification: Boolean(primary?.isBlurry),
        locationLabel: resolvedLoc,
        imageDataUrl: primary?.url ?? null,
        captureSource: 'LIVE_CAMERA',
        requestedResponderAgencies: [agency],
        clientRequestId: generateClientRequestId(),
      };

      const created = await createReport(payload);
      const createdId = created?.report?.id;

      if (createdId && draftPhotos.length > 1) {
        for (let idx = 1; idx < draftPhotos.length; idx += 1) {
          const extra = draftPhotos[idx];
          await uploadReportEvidence(
            createdId,
            extra.url,
            extra.caption || `Field Evidence #${idx + 1}`
          );
        }
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined
      );
      showToast(
        `Report ${created?.report?.referenceCode || 'LOGGED'} submitted.`,
        'success'
      );
      setCreateModalOpen(false);
      setDraftPhotos([]);
      setSelectedColleagueIds([]);
      setLocationExchange(null);
      await loadReports(true);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to submit responder report.',
        'error'
      );
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  const activeDraftLat = draftPhotos[0]?.latitude ?? coords.latitude;
  const activeDraftLng = draftPhotos[0]?.longitude ?? coords.longitude;
  const activeDraftPlusCode =
    encodePlusCode(activeDraftLat, activeDraftLng, 11) || plusCode || 'UNRESOLVED';

  const kpiCards = [
    {
      key: 'total',
      label: agencyMeta.kpiLabels.total,
      value: kpiCounts.total,
      sub: 'Reports',
      icon: <NotebookText size={16} color={COLORS.surfaceHigh} />,
      valueColor: COLORS.ivoryInk,
    },
    {
      key: 'active',
      label: agencyMeta.kpiLabels.active,
      value: kpiCounts.active,
      sub: 'Working',
      icon: <Activity size={16} color={COLORS.warningDark} />,
      valueColor: COLORS.warningDark,
    },
    {
      key: 'approved',
      label: agencyMeta.kpiLabels.approved,
      value: kpiCounts.approved,
      sub: 'Verified',
      icon: <ShieldCheck size={16} color={COLORS.surfaceHigh} />,
      valueColor: COLORS.surfaceHigh,
    },
    {
      key: 'done',
      label: agencyMeta.kpiLabels.done,
      value: kpiCounts.done,
      sub: 'Closed',
      icon: <CheckCircle2 size={16} color={COLORS.successDark} />,
      valueColor: COLORS.successDark,
    },
  ] as const;

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title={agencyMeta.title}
        subtitle={`${agencyMeta.eyebrow} - ${session?.fullName || 'Responder'}`}
        rightElement={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/(responder)/incidents');
                }
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={18} color={COLORS.textOnDark} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh incident logs"
              onPress={() => {
                setIsRefreshing(true);
                void loadReports(true);
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <RefreshCw size={18} color={COLORS.textOnDark} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New incident report"
              onPress={handleOpenCreateModal}
              style={({ pressed }) => [styles.newReportBtn, pressed && styles.pressed]}
            >
              <Plus size={16} color={COLORS.onPrimary} />
              {!layout.isCompactPhone && (
                <Text style={[styles.newReportText, { fontSize: layout.fluidXs }]}>
                  New Report
                </Text>
              )}
            </Pressable>
          </View>
        }
      />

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
              void loadReports(true);
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* 4 KPI Cards */}
        <View style={[styles.kpiGrid, { gap: layout.fluidGap * 0.7 }]}>
          {kpiCards.map((card) => (
            <ClayCard
              key={card.key}
              variant="ivory"
              style={[
                styles.kpiCard,
                layout.isTablet ? styles.kpiCardQuarter : styles.kpiCardHalf,
                { padding: layout.isCompactPhone ? SPACING.sm : SPACING.md },
              ]}
            >
              <View style={styles.kpiTopRow}>
                <Text
                  style={[styles.kpiLabel, { fontSize: layout.fluidXs }]}
                  numberOfLines={1}
                >
                  {card.label}
                </Text>
                <View style={styles.kpiIconBadge}>{card.icon}</View>
              </View>
              <View style={styles.kpiValueRow}>
                <Text
                  style={[
                    styles.kpiValue,
                    { fontSize: layout.fluidHeader, color: card.valueColor },
                  ]}
                >
                  {card.value}
                </Text>
                <Text style={[styles.kpiSub, { fontSize: layout.fluidXs }]}>
                  {card.sub}
                </Text>
              </View>
            </ClayCard>
          ))}
        </View>

        {/* Filter Tabs + Search + Sort Controls */}
        <ClayCard variant="ivory" style={[styles.controlsCard, { gap: layout.fluidGap * 0.75 }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterTabsRow}
          >
            {(
              [
                { key: 'ALL', label: `All (${kpiCounts.total})` },
                { key: 'ACTIVE', label: `Active (${kpiCounts.active})` },
                {
                  key: 'WORKING_PROGRESS',
                  label: `Working Progress (${kpiCounts.workingProgress})`,
                },
                { key: 'DONE', label: `Done (${kpiCounts.done})` },
              ] as const
            ).map((tab) => {
              const active = filterTab === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  accessibilityRole="button"
                  onPress={() => setFilterTab(tab.key)}
                  style={({ pressed }) => [
                    styles.filterTabChip,
                    active && styles.filterTabChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      { fontSize: layout.fluidXs },
                      active && styles.filterTabTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View
            style={[
              styles.searchSortRow,
              layout.isCompactPhone && styles.searchSortColumn,
              { gap: layout.fluidGap * 0.6 },
            ]}
          >
            <View style={styles.searchWrap}>
              <Search size={16} color={COLORS.ivorySubtleInk} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search incident logs..."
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

            <View style={styles.sortAndToggleRow}>
              <View style={styles.sortRow}>
                <ArrowUpDown size={14} color={COLORS.surfaceHigh} />
                {(
                  [
                    { key: 'NEWEST', label: 'Newest' },
                    { key: 'SEVERITY', label: 'Severity' },
                    { key: 'OLDEST', label: 'Oldest' },
                  ] as const
                ).map((opt) => {
                  const active = sortMode === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      accessibilityRole="button"
                      accessibilityLabel={`Sort by ${opt.label}`}
                      onPress={() => setSortMode(opt.key)}
                      style={({ pressed }) => [
                        styles.sortChip,
                        active && styles.sortChipActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.sortChipText,
                          { fontSize: layout.fluidXs },
                          active && styles.sortChipTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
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
          </View>
        </ClayCard>

        {/* Incident Logs List */}
        {isLoading ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={[styles.loaderText, { fontSize: layout.fluidSm }]}>
              {`Loading ${agency} logs...`}
            </Text>
          </View>
        ) : filteredReports.length === 0 ? (
          <ClayCard variant="ivory" style={styles.emptyCard}>
            <NotebookText size={28} color={COLORS.surfaceHigh} />
            <Text style={[styles.emptyTitle, { fontSize: layout.fluidTitle }]}>
              No matching logs
            </Text>
            <Text style={[styles.emptySub, { fontSize: layout.fluidSm }]}>
              {searchQuery.trim()
                ? `No matching logs for "${searchQuery.trim()}"`
                : 'Tap New Report above'}
            </Text>
          </ClayCard>
        ) : viewMode === 'table' ? (
          <ClayCard variant="ivory" style={styles.tableCard}>
            <View style={styles.tableHeaderRow}>
              <Text style={[styles.tableTh, styles.colRef, { fontSize: layout.fluidXs }]}>
                Ref
              </Text>
              <Text style={[styles.tableTh, styles.colIncident, { fontSize: layout.fluidXs }]}>
                Incident
              </Text>
              <Text style={[styles.tableTh, styles.colStatus, { fontSize: layout.fluidXs }]}>
                Status
              </Text>
              <Text style={[styles.tableTh, styles.colAction, { fontSize: layout.fluidXs }]}>
                Action
              </Text>
            </View>
            {pagination.paginatedItems.map((report) => {
              const prog = getReportStatusProgression(report);
              const done = isDoneStatus(report);
              const rejected = prog.normalizedStatus === 'Rejected';
              return (
                <View key={report.id} style={styles.tableRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => handleOpenDetailModal(report)}
                    style={({ pressed }) => [styles.tableRowPressArea, pressed && styles.pressed]}
                  >
                    <View style={[styles.tableTd, styles.colRef]}>
                      <Text
                        style={[styles.tableRefText, { fontSize: layout.fluidXs }]}
                        numberOfLines={1}
                      >
                        {report.referenceCode}
                      </Text>
                      <Text
                        style={[styles.tableSubText, { fontSize: layout.fluidXs }]}
                        numberOfLines={1}
                      >
                        {report.severity}
                      </Text>
                    </View>

                    <View style={[styles.tableTd, styles.colIncident]}>
                      <Text
                        style={[styles.tableTitleText, { fontSize: layout.fluidXs }]}
                        numberOfLines={2}
                      >
                        {report.title}
                      </Text>
                      <Text
                        style={[styles.tableSubText, { fontSize: layout.fluidXs }]}
                        numberOfLines={1}
                      >
                        {report.locationLabel || agency}
                      </Text>
                    </View>

                    <View style={[styles.tableTd, styles.colStatus]}>
                      <StatusPill
                        label={prog.pillLabel}
                        tone={getPillTone(report)}
                        surface="light"
                      />
                    </View>
                  </Pressable>

                  <View style={[styles.tableTd, styles.colAction]}>
                    {!done && !rejected ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setClosureTarget(report)}
                        style={({ pressed }) => [styles.tableCloseBtn, pressed && styles.pressed]}
                      >
                        <Text style={[styles.tableCloseBtnText, { fontSize: layout.fluidXs }]}>
                          Close
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => handleOpenDetailModal(report)}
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
          pagination.paginatedItems.map((report) => {
            const prog = getReportStatusProgression(report);
            const done = isDoneStatus(report);
            const rejected = prog.normalizedStatus === 'Rejected';
            const reportPlusCode = encodePlusCode(report.latitude, report.longitude, 11);
            const taggedSummary =
              report.allocatedUnitCode ||
              (report.dispatchedUnits && report.dispatchedUnits.length > 0
                ? report.dispatchedUnits.map((u) => u.unitCode).join(', ')
                : report.recommendedAgencyUnit || agency);

            return (
              <Pressable
                key={report.id}
                accessibilityRole="button"
                onPress={() => handleOpenDetailModal(report)}
                style={({ pressed }) => [pressed && styles.pressed]}
              >
                <ClayCard variant="ivory" style={[styles.logCard, { gap: layout.fluidGap * 0.7 }]}>
                  <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                    <View style={styles.refBadgeRow}>
                      <Text style={[styles.refCode, { fontSize: layout.fluidSm }]}>
                        {report.referenceCode}
                      </Text>
                      <View style={styles.severityChip}>
                        <Text style={[styles.severityChipText, { fontSize: layout.fluidXs }]}>
                          {report.severity.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <StatusPill
                      label={prog.pillLabel}
                      tone={getPillTone(report)}
                      surface="light"
                    />
                  </View>

                  <Text
                    style={[styles.logTitle, { fontSize: layout.fluidTitle }]}
                    numberOfLines={2}
                  >
                    {report.title}
                  </Text>

                  {report.note ? (
                    <Text
                      style={[styles.logNote, { fontSize: layout.fluidSm }]}
                      numberOfLines={2}
                    >
                      {report.note}
                    </Text>
                  ) : null}

                  <View style={styles.metaWell}>
                    <View style={styles.metaRow}>
                      <MapPin size={14} color={COLORS.surfaceHigh} />
                      <Text
                        style={[styles.metaText, { fontSize: layout.fluidXs }]}
                        numberOfLines={1}
                      >
                        {report.locationLabel || reportPlusCode || 'Katipunan Sector'}
                      </Text>
                    </View>
                    <View style={styles.metaRow}>
                      <Clock size={14} color={COLORS.ivorySubtleInk} />
                      <Text style={[styles.metaText, { fontSize: layout.fluidXs }]}>
                        {formatStampExact(report.createdAt)} | Unit: {taggedSummary}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.cardActionRow,
                      layout.isCompactPhone && styles.cardActionColumn,
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleOpenDetailModal(report)}
                      style={({ pressed }) => [
                        styles.inspectBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Eye size={15} color={COLORS.surfaceHigh} />
                      <Text style={[styles.inspectBtnText, { fontSize: layout.fluidXs }]}>
                        Inspect &amp; Evidence
                      </Text>
                    </Pressable>

                    {!done && !rejected && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setClosureTarget(report)}
                        style={({ pressed }) => [
                          styles.closureBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <FileCheck2 size={15} color={COLORS.ivoryCard} />
                        <Text style={[styles.closureBtnText, { fontSize: layout.fluidXs }]}>
                          Close / Evidence
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </ClayCard>
              </Pressable>
            );
          })
        )}

        {filteredReports.length > 0 ? (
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

      {/* Create Incident Report Modal */}
      <Modal
        visible={createModalOpen && cameraPurpose !== 'CREATE'}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateModalOpen(false)}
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
                <Text style={[styles.dialogEyebrow, { fontSize: layout.fluidXs }]}>
                  {agencyMeta.eyebrow.toUpperCase()} - NEW LOG
                </Text>
                <Text style={[styles.dialogTitle, { fontSize: layout.fluidTitle }]}>
                  New Incident Report
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close create report modal"
                onPress={() => setCreateModalOpen(false)}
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
              <View style={[styles.modalCard, { gap: layout.fluidGap * 0.75 }]}>
                {/* Live Anti-Spoof Camera Capture Strip */}
                <View style={styles.rowBetween}>
                  <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                    LIVE ANTI-SPOOF PHOTOS ({draftPhotos.length}/{MAX_EVIDENCE_PHOTOS})
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={draftPhotos.length >= MAX_EVIDENCE_PHOTOS}
                    onPress={() => setCameraPurpose('CREATE')}
                    style={({ pressed }) => [
                      styles.cameraLaunchBtn,
                      draftPhotos.length >= MAX_EVIDENCE_PHOTOS && styles.disabledBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Camera size={15} color={COLORS.ivoryCard} />
                    <Text style={[styles.cameraLaunchText, { fontSize: layout.fluidXs }]}>
                      Capture
                    </Text>
                  </Pressable>
                </View>

                {draftPhotos.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.thumbStrip}
                  >
                    {draftPhotos.map((photo, idx) => (
                      <View key={photo.id} style={styles.draftThumbCard}>
                        <Image
                          source={{ uri: photo.url }}
                          style={styles.draftThumbImg}
                          resizeMode="cover"
                        />
                        <Text style={styles.draftThumbLabel} numberOfLines={1}>
                          #{idx + 1} {photo.isBlurry ? 'Blurry' : 'Sharp'}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove photo ${idx + 1}`}
                          onPress={() =>
                            setDraftPhotos((prev) =>
                              prev.filter((item) => item.id !== photo.id)
                            )
                          }
                          style={styles.removeDraftBtn}
                        >
                          <Trash2 size={14} color={COLORS.error} />
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setCameraPurpose('CREATE')}
                    style={({ pressed }) => [styles.emptyCameraBox, pressed && styles.pressed]}
                  >
                    <Camera size={24} color={COLORS.surfaceHigh} />
                    <Text style={[styles.emptyCameraTitle, { fontSize: layout.fluidSm }]}>
                      Open Live Camera
                    </Text>
                    <Text style={[styles.emptyCameraSub, { fontSize: layout.fluidXs }]}>
                      {`Attach up to ${MAX_EVIDENCE_PHOTOS} frames`}
                    </Text>
                  </Pressable>
                )}

                <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                  TITLE *
                </Text>
                <TextInput
                  value={newTitle}
                  onChangeText={setNewTitle}
                  placeholder="e.g., Multiple-vehicle collision at National Highway"
                  placeholderTextColor={COLORS.ivorySubtleInk}
                  style={[styles.input, { fontSize: layout.fluidBase }]}
                />

                <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                  CATEGORY
                </Text>
                <View style={styles.chipWrap}>
                  {CATEGORIES.map((cat) => {
                    const active = newCategory === cat.value;
                    return (
                      <Pressable
                        key={cat.value}
                        accessibilityRole="button"
                        onPress={() => setNewCategory(cat.value)}
                        style={({ pressed }) => [
                          styles.optionChip,
                          active && styles.optionChipActive,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.optionChipText,
                            { fontSize: layout.fluidXs },
                            active && styles.optionChipTextActive,
                          ]}
                        >
                          {cat.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                  SEVERITY
                </Text>
                <View style={styles.chipWrap}>
                  {SEVERITIES.map((sev) => {
                    const active = newSeverity === sev;
                    return (
                      <Pressable
                        key={sev}
                        accessibilityRole="button"
                        onPress={() => setNewSeverity(sev)}
                        style={({ pressed }) => [
                          styles.optionChip,
                          active && styles.optionChipActive,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.optionChipText,
                            { fontSize: layout.fluidXs },
                            active && styles.optionChipTextActive,
                          ]}
                        >
                          {sev}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.rowBetween}>
                  <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                    GPS PLUS CODE &amp; LOCATION
                  </Text>
                  <View style={styles.locationActionRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleExchangeCreateLocation}
                      style={styles.gpsRefreshBtn}
                    >
                      <Crosshair size={13} color={COLORS.surfaceHigh} />
                      <Text style={styles.gpsRefreshText}>Exchange</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        void refreshLocation();
                        const gpsPlus = encodePlusCode(coords.latitude, coords.longitude, 11);
                        const rebuilt = buildLocationPayloadWithLandmarkPurok({
                          plusCode: gpsPlus || plusCode,
                          landmarkOrPurok: locationLabel,
                          latitude: coords.latitude,
                          longitude: coords.longitude,
                        });
                        setNewLocationLabel(rebuilt);
                        setHasEditedLocation(false);
                        setLocationExchange(null);
                      }}
                      style={styles.gpsRefreshBtn}
                    >
                      <RefreshCw size={13} color={COLORS.surfaceHigh} />
                      <Text style={styles.gpsRefreshText}>
                        {hasEditedLocation ? 'Use GPS Plus Code' : 'Refresh GPS'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
                <View style={styles.plusCodeWell}>
                  <MapPin size={14} color={COLORS.surfaceHigh} />
                  <Text style={[styles.plusCodeText, { fontSize: layout.fluidXs }]}>
                    {locationExchange && locationExchange.valid
                      ? `${locationExchange.shortPlusCode} <-> ${locationExchange.landmarkOrPurok}, ${locationExchange.barangay}`
                      : `${activeDraftPlusCode} (${activeDraftLat.toFixed(5)}, ${activeDraftLng.toFixed(5)})`}
                  </Text>
                </View>
                <TextInput
                  value={newLocationLabel}
                  onChangeText={(text) => {
                    setHasEditedLocation(true);
                    setNewLocationLabel(text);
                  }}
                  placeholder="Plus Code (G77M+VMP) or Purok / Barangay / landmark"
                  placeholderTextColor={COLORS.ivorySubtleInk}
                  style={[styles.input, { fontSize: layout.fluidBase }]}
                />

                {/* Tag Same-Unit Colleagues ({UNIT} Only) */}
                <View style={styles.colleaguePickerBox}>
                  <View style={styles.colleaguePickerHeader}>
                    <Users size={15} color={COLORS.surfaceHigh} />
                    <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                      {`Tag Same-Unit Colleagues (${agency} Only)`}
                    </Text>
                  </View>
                  {isLoadingColleagues ? (
                    <View style={styles.colleagueLoaderRow}>
                      <ActivityIndicator size="small" color={COLORS.surfaceHigh} />
                      <Text style={[styles.metaText, { fontSize: layout.fluidXs }]}>
                        {`Loading ${agency} colleagues...`}
                      </Text>
                    </View>
                  ) : unitColleagues.length === 0 ? (
                    <Text style={[styles.metaText, { fontSize: layout.fluidXs }]}>
                      {`No same-unit ${agency} colleagues available to tag.`}
                    </Text>
                  ) : (
                    <View style={styles.chipWrap}>
                      {unitColleagues.map((colleague) => {
                        const selected = selectedColleagueIds.includes(colleague.id);
                        return (
                          <Pressable
                            key={colleague.id}
                            accessibilityRole="button"
                            onPress={() => toggleTaggedColleague(colleague.id)}
                            style={({ pressed }) => [
                              styles.optionChip,
                              selected && styles.optionChipActive,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                { fontSize: layout.fluidXs },
                                selected && styles.optionChipTextActive,
                              ]}
                            >
                              {colleague.displayName || colleague.fullName}
                              {colleague.rankOrTitle ? ` · ${colleague.rankOrTitle}` : ''}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>

                <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                  FIELD NOTES
                </Text>
                <TextInput
                  multiline
                  numberOfLines={4}
                  value={newNote}
                  onChangeText={setNewNote}
                  placeholder="Scene findings and hazards..."
                  placeholderTextColor={COLORS.ivorySubtleInk}
                  style={[styles.input, styles.textArea, { fontSize: layout.fluidBase }]}
                  textAlignVertical="top"
                />

                <ClayButton
                  title={isSubmittingCreate ? 'Submitting...' : 'Submit Report'}
                  variant="cherry"
                  loading={isSubmittingCreate}
                  icon={<Send size={16} color={COLORS.textOnDark} />}
                  onPress={() => void handleCreateSubmit()}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Detail & 40-Slot Evidence Modal */}
      <Modal
        visible={Boolean(detailTarget) && cameraPurpose !== 'DETAIL'}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setExpandedPhotoUri(null);
          setDetailTarget(null);
        }}
      >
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
                  {detailTarget?.referenceCode || 'INCIDENT DETAIL'}
                </Text>
                <Text
                  style={[styles.dialogTitle, { fontSize: layout.fluidTitle }]}
                  numberOfLines={1}
                >
                  {detailTarget?.title || 'Incident Log'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close incident detail modal"
                onPress={() => {
                  setExpandedPhotoUri(null);
                  setDetailTarget(null);
                }}
                style={({ pressed }) => [styles.dialogCloseBtn, pressed && styles.pressed]}
              >
                <X size={20} color={COLORS.surfaceHigh} />
              </Pressable>
            </View>

            {detailTarget ? (
              <ScrollView
                contentContainerStyle={[
                  styles.dialogBody,
                  { paddingBottom: SPACING.lg },
                ]}
              >
                <View style={[styles.modalCard, { gap: layout.fluidGap * 0.75 }]}>
                  <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                    <View style={styles.refBadgeRow}>
                      <View style={styles.severityChip}>
                        <Text style={[styles.severityChipText, { fontSize: layout.fluidXs }]}>
                          {detailTarget.severity.toUpperCase()}
                        </Text>
                      </View>
                      <Text style={[styles.categoryTag, { fontSize: layout.fluidXs }]}>
                        {detailTarget.category}
                      </Text>
                    </View>
                    <StatusPill
                      label={getReportStatusProgression(detailTarget).pillLabel}
                      tone={getPillTone(detailTarget)}
                      surface="light"
                    />
                  </View>

                <View style={styles.metaWell}>
                  <View style={styles.metaRow}>
                    <MapPin size={14} color={COLORS.surfaceHigh} />
                    <Text style={[styles.metaText, { fontSize: layout.fluidSm }]}>
                      {detailTarget.locationLabel ||
                        encodePlusCode(detailTarget.latitude, detailTarget.longitude, 11)}
                    </Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Clock size={14} color={COLORS.ivorySubtleInk} />
                    <Text style={[styles.metaText, { fontSize: layout.fluidXs }]}>
                      Logged {formatStampExact(detailTarget.createdAt)} | Reporter:{' '}
                      {detailTarget.reporterName}
                    </Text>
                  </View>
                  {detailTarget.allocatedUnitCode ? (
                    <Text style={[styles.metaText, { fontSize: layout.fluidXs }]}>
                      Allocated Unit: {detailTarget.allocatedUnitCode}
                    </Text>
                  ) : null}
                </View>

                {detailTarget.note ? (
                  <View style={styles.noteBox}>
                    <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                      FIELD NOTES
                    </Text>
                    <Text style={[styles.noteBody, { fontSize: layout.fluidSm }]}>
                      {detailTarget.note}
                    </Text>
                  </View>
                ) : null}

                {detailTarget.closureSummary ? (
                  <View style={styles.noteBox}>
                    <Text style={[styles.inputLabel, { fontSize: layout.fluidXs }]}>
                      CLOSURE SUMMARY
                    </Text>
                    <Text style={[styles.noteBody, { fontSize: layout.fluidSm }]}>
                      {detailTarget.closureSummary}
                    </Text>
                  </View>
                ) : null}

                {/* 40-Slot Evidence Section */}
                <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                  <View style={styles.evidenceCountWrap}>
                    <ImageIcon size={16} color={COLORS.surfaceHigh} />
                    <Text style={[styles.inputLabel, { fontSize: layout.fluidSm }]}>
                      EVIDENCE GALLERY ({detailPhotos.length}/{MAX_EVIDENCE_PHOTOS})
                    </Text>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    disabled={
                      isUploadingEvidence || detailPhotos.length >= MAX_EVIDENCE_PHOTOS
                    }
                    onPress={() => setCameraPurpose('DETAIL')}
                    style={({ pressed }) => [
                      styles.cameraLaunchBtn,
                      (isUploadingEvidence ||
                        detailPhotos.length >= MAX_EVIDENCE_PHOTOS) &&
                        styles.disabledBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    {isUploadingEvidence ? (
                      <ActivityIndicator size="small" color={COLORS.ivoryCard} />
                    ) : (
                      <Camera size={15} color={COLORS.ivoryCard} />
                    )}
                    <Text style={[styles.cameraLaunchText, { fontSize: layout.fluidXs }]}>
                      {`Add Evidence (${detailPhotos.length}/${MAX_EVIDENCE_PHOTOS})`}
                    </Text>
                  </Pressable>
                </View>

                {isLoadingEvidences ? (
                  <View style={styles.evidenceLoader}>
                    <ActivityIndicator color={COLORS.surfaceHigh} />
                    <Text style={[styles.metaText, { fontSize: layout.fluidXs }]}>
                      Loading evidence photos
                    </Text>
                  </View>
                ) : detailPhotos.length === 0 ? (
                  <View style={styles.emptyEvidenceBox}>
                    <Text style={[styles.metaText, { fontSize: layout.fluidSm }]}>
                      No evidence photos yet
                    </Text>
                  </View>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.thumbStrip}
                  >
                    {detailPhotos.map((photo) => (
                      <Pressable
                        key={photo.id}
                        accessibilityRole="button"
                        onPress={() =>
                          setExpandedPhotoUri((prev) =>
                            prev === photo.uri ? null : photo.uri
                          )
                        }
                        style={({ pressed }) => [
                          styles.evidenceCard,
                          expandedPhotoUri === photo.uri && styles.evidenceCardSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Image
                          source={buildSameOriginImageSource(photo.uri, token, serverUrl)}
                          style={styles.evidenceThumbImg}
                          resizeMode="cover"
                        />
                        <Text style={styles.evidenceCaption} numberOfLines={2}>
                          {photo.caption}
                        </Text>
                        <Text style={styles.evidenceTime} numberOfLines={1}>
                          {photo.timestamp}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}

                {expandedPhotoUri ? (
                  <View style={styles.expandedPhotoWrap}>
                    <Image
                      source={buildSameOriginImageSource(expandedPhotoUri, token, serverUrl)}
                      style={[
                        styles.expandedPhoto,
                        { height: layout.isTablet ? 320 : 220 },
                      ]}
                      resizeMode="contain"
                    />
                  </View>
                ) : null}

                {!isDoneStatus(detailTarget) &&
                  getReportStatusProgression(detailTarget).normalizedStatus !== 'Rejected' && (
                    <ClayButton
                      title="Close / Evidence"
                      variant="success"
                      icon={<FileCheck2 size={17} color={COLORS.textOnDark} />}
                      onPress={() => {
                        const target = detailTarget;
                        setExpandedPhotoUri(null);
                        setDetailTarget(null);
                        setClosureTarget(target);
                      }}
                    />
                  )}
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Anti-Spoof Live Camera */}
      <AntiSpoofIncidentCamera
        visible={cameraPurpose !== null}
        onClose={() => setCameraPurpose(null)}
        onCapture={(capture) => void handleCameraCaptured(capture)}
      />

      {/* Closure Evidence Modal */}
      <ClosureEvidenceModal
        isOpen={Boolean(closureTarget)}
        onClose={() => setClosureTarget(null)}
        incident={closureTarget}
        responderUnit={agency}
        onLoadColleagues={loadUnitColleagues}
        onSubmitEvidence={submitClosureEvidenceAction}
        onSubmitted={() => {
          setClosureTarget(null);
          void loadReports(true);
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
  flexOne: {
    flex: 1,
  },
  headerActions: {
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
  newReportBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  newReportText: {
    fontWeight: '900',
    color: COLORS.onPrimary,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  kpiCard: {
    gap: 6,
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
  kpiIconBadge: {
    width: 30,
    height: 30,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  kpiValue: {
    fontWeight: '900',
  },
  kpiSub: {
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  controlsCard: {
    paddingVertical: SPACING.sm + 2,
  },
  filterTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  filterTabChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterTabChipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  filterTabText: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  filterTabTextActive: {
    color: COLORS.ivoryCard,
  },
  searchSortRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchSortColumn: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  searchWrap: {
    flex: 1,
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.ivoryCream,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
  },
  searchInput: {
    flex: 1,
    minHeight: TOUCH_MIN,
    color: COLORS.ivoryInk,
    paddingVertical: 6,
  },
  clearSearchBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -SPACING.sm,
  },
  sortBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sortBtnText: {
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  loaderBox: {
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  loaderText: {
    color: COLORS.textMutedOnDark,
  },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: SPACING.xl,
  },
  emptyTitle: {
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  emptySub: {
    color: COLORS.ivorySubtleInk,
    textAlign: 'center',
  },
  logCard: {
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
  refBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flexWrap: 'wrap',
  },
  refCode: {
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  severityChip: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  severityChipText: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  categoryTag: {
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  logTitle: {
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  logNote: {
    color: COLORS.ivorySubtleInk,
    lineHeight: 19,
  },
  metaWell: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    flex: 1,
    minWidth: 0,
    color: COLORS.ivorySubtleInk,
    fontWeight: '600',
  },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  cardActionColumn: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  inspectBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  inspectBtnText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  closureBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.successDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  closureBtnText: {
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceHighest,
    gap: SPACING.sm,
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
  modalTitle: {
    fontWeight: '900',
    color: COLORS.textOnDark,
  },
  modalScroll: {
    padding: SPACING.md,
  },
  modalCard: {
    gap: SPACING.sm,
  },
  inputLabel: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.4,
  },
  input: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    backgroundColor: COLORS.ivoryCream,
    paddingHorizontal: SPACING.md,
    color: COLORS.ivoryInk,
  },
  textArea: {
    minHeight: 96,
    paddingVertical: SPACING.sm,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  optionChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
    alignItems: 'center',
  },
  optionChipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  optionChipText: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  optionChipTextActive: {
    color: COLORS.ivoryCard,
  },
  gpsRefreshBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  gpsRefreshText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  plusCodeWell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
  },
  plusCodeText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  cameraLaunchBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  cameraLaunchText: {
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  emptyCameraBox: {
    minHeight: 108,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.surfaceHigh,
    backgroundColor: COLORS.ivoryWell,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
    gap: 4,
  },
  emptyCameraTitle: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  emptyCameraSub: {
    color: COLORS.ivorySubtleInk,
    textAlign: 'center',
  },
  thumbStrip: {
    gap: SPACING.sm,
    paddingVertical: 4,
  },
  draftThumbCard: {
    width: 120,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: 6,
    gap: 4,
  },
  draftThumbImg: {
    width: '100%',
    height: 82,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceLowest,
  },
  draftThumbLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  removeDraftBtn: {
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.sm,
    backgroundColor: COLORS.errorContainer,
  },
  noteBox: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  noteBody: {
    color: COLORS.ivoryInk,
    lineHeight: 20,
  },
  evidenceCountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  evidenceLoader: {
    paddingVertical: SPACING.md,
    alignItems: 'center',
    gap: 6,
  },
  emptyEvidenceBox: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  evidenceCard: {
    width: 146,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryBeige,
    padding: 6,
    gap: 4,
  },
  evidenceCardSelected: {
    borderColor: COLORS.surfaceHigh,
  },
  evidenceThumbImg: {
    width: '100%',
    height: 96,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceLowest,
  },
  evidenceCaption: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  evidenceTime: {
    fontSize: 11,
    color: COLORS.ivorySubtleInk,
  },
  expandedPhotoWrap: {
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceLowest,
    padding: SPACING.xs,
    overflow: 'hidden',
  },
  expandedPhoto: {
    width: '100%',
    borderRadius: RADII.sm,
  },
  disabledBtn: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.82,
  },
  sortAndToggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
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
  colIncident: {
    flex: 1.45,
  },
  colStatus: {
    flex: 1.05,
  },
  colAction: {
    flex: 0.85,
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
  tableCloseBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.successDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableCloseBtnText: {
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
  },
  sortRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  sortChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sortChipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  sortChipText: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  sortChipTextActive: {
    color: COLORS.ivoryCard,
  },
  locationActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  colleaguePickerBox: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
    gap: SPACING.xs,
  },
  colleaguePickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  colleagueLoaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
});

export default ResponderMyReportsScreen;
