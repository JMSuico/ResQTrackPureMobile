// [Layer: App/Civilian]
// 3-Step Anti-Spoofing Incident Report:
// Step 1 Location/GPS/Editable PlusCode -> Step 2 Live Camera ONLY + AI Scene Preview & Non-Incident Gate ->
// Step 3 Dispatch Routing + Plain-Text Contact + Pre-Submit Confirmation Modal + Receipt / Offline Outbox.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  HeartPulse,
  Info,
  MapPin,
  Phone,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react-native';
import {
  analyzeIncidentImage,
  createReport,
  sendNonIncidentWarning,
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
import {
  RoboflowDetectionOverlay,
  type RoboflowPredictionBox,
} from '@/Features/Auth/Components/RoboflowDetectionOverlay';
import { useGpsLocation } from '@/Hooks/useGpsLocation';
import { useSession } from '@/Hooks/useSession';
import { useToasts } from '@/Hooks/useToasts';
import { startBackgroundDistressBeacon } from '@/Libs/Services/backgroundBeaconTask';
import { enqueueOutboxItem, generateClientRequestId } from '@/Libs/Services/outboxQueue';
import {
  buildLocationPayloadWithLandmarkPurok,
  exchangeLandmarkPurokToPlusCode,
  exchangePlusCodeToLandmarkPurok,
  KATIPUNAN_PUROK_CATALOG,
  resolveDisplayLocationLabel,
} from '@/Libs/Domain/addressResolver';
import {
  isValidGeoCoords,
  isWithinKatipunanBounds,
  KATIPUNAN_BARANGAYS,
  KATIPUNAN_LANDMARKS,
} from '@/Libs/Domain/mapAccuracy';
import { formatLocationPlusCode } from '@/Libs/Domain/plusCode';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/LayoutStyles/tokens';
import type {
  AnalyzeIncidentImageResponse,
  CreateReportPayload,
  IncidentCategory,
  IncidentSeverity,
  ReportItem,
  ResponderVisibilityScope,
} from '@/Types/contracts';

type CanonicalAgency = 'RHU' | 'FIRE' | 'PNP';
type DispatchRoutingMode = 'AUTO' | 'MANUAL';

type AnalyzeImageExtended = AnalyzeIncidentImageResponse & {
  claudeIncidentCategory?: string | null;
  claudeSituationSummary?: string | null;
  claudeVisibleHazards?: string | null;
  predictions?: readonly RoboflowPredictionBox[] | null;
};

type ReportItemExtended = ReportItem & {
  aiAutoApproved?: boolean;
  aiVerificationStatus?: string | null;
};

interface SubmissionReceiptState {
  referenceCode: string;
  title: string;
  isOffline: boolean;
  isAiVerified: boolean;
  statusLabel: string;
  plusCodeLocation: string;
  latitude: number;
  longitude: number;
  dispatchLabel: string;
  visibilityScope: ResponderVisibilityScope;
  contactNumber: string;
  beaconActive: boolean;
}

const REPORTER_CONTACT_STORE_KEY = 'resqtrack_reporter_contact_number';

const CATEGORIES: ReadonlyArray<{ value: IncidentCategory; label: string }> = [
  { value: 'VehicularAccident', label: 'Vehicular Accident' },
  { value: 'MedicalEmergency', label: 'Medical Emergency' },
  { value: 'StructuralFire', label: 'Structural Fire' },
  { value: 'CrimeOrSecurity', label: 'Crime / Security' },
];

const SEVERITIES: readonly IncidentSeverity[] = ['Low', 'Medium', 'High', 'Critical'];

const AGENCY_OPTIONS: ReadonlyArray<{
  code: CanonicalAgency;
  label: string;
  brandColor: string;
  idleBg: string;
}> = [
  {
    code: 'RHU',
    label: 'RHU (Medic)',
    brandColor: COLORS.agencyRhu,
    idleBg: COLORS.lightSkyBg,
  },
  {
    code: 'FIRE',
    label: 'FIRE (BFP)',
    brandColor: COLORS.agencyFire,
    idleBg: COLORS.lightAmberBg,
  },
  {
    code: 'PNP',
    label: 'PNP (Police)',
    brandColor: COLORS.agencyPnp,
    idleBg: COLORS.lightIndigoBg,
  },
];

const RESPONDER_TAG_LEGEND: ReadonlyArray<{
  incidentType: string;
  tagsLabel: string;
  accentColor: string;
}> = [
  {
    incidentType: 'Vehicular Accident',
    tagsLabel: 'MEDIC (RHU) + PNP (Traffic)',
    accentColor: COLORS.agencyRhu,
  },
  {
    incidentType: 'Medical Emergency',
    tagsLabel: 'MEDIC (RHU / Paramedics)',
    accentColor: COLORS.agencyRhu,
  },
  {
    incidentType: 'Structural Fire',
    tagsLabel: 'FIRE (BFP) + MEDIC (Triage)',
    accentColor: COLORS.agencyFire,
  },
  {
    incidentType: 'Crime / Security',
    tagsLabel: 'PNP (Patrol)',
    accentColor: COLORS.agencyPnp,
  },
  {
    incidentType: 'Multi-Hazard (e.g., Flaming Car)',
    tagsLabel: 'FIRE + MEDIC + PNP',
    accentColor: COLORS.cherry,
  },
];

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

const normalizeAgenciesList = (rawList?: ReadonlyArray<string>): CanonicalAgency[] => {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  const next: CanonicalAgency[] = [];
  for (const item of rawList) {
    const upper = item.trim().toUpperCase();
    if ((upper.includes('RHU') || upper.includes('MEDIC')) && !next.includes('RHU')) {
      next.push('RHU');
    } else if ((upper.includes('FIRE') || upper.includes('BFP')) && !next.includes('FIRE')) {
      next.push('FIRE');
    } else if ((upper.includes('PNP') || upper.includes('POLICE')) && !next.includes('PNP')) {
      next.push('PNP');
    }
  }
  return next;
};

const getDefaultAgenciesForCategory = (cat: IncidentCategory): CanonicalAgency[] => {
  switch (cat) {
    case 'StructuralFire':
      return ['FIRE', 'RHU'];
    case 'MedicalEmergency':
      return ['RHU'];
    case 'CrimeOrSecurity':
      return ['PNP'];
    case 'VehicularAccident':
    default:
      return ['RHU', 'PNP'];
  }
};

const computeVisibilityScopeFromAgencies = (
  agencies: ReadonlyArray<CanonicalAgency>
): ResponderVisibilityScope => {
  const hasMedic = agencies.includes('RHU');
  const hasFire = agencies.includes('FIRE');
  const hasPnp = agencies.includes('PNP');

  if (hasMedic && hasFire && hasPnp) return 'AllResponders';
  if (hasFire && hasMedic) return 'FireAndMedic';
  if (hasPnp && hasMedic) return 'PnpAndMedic';
  if (hasFire && hasPnp) return 'FireAndPnp';
  if (hasMedic) return 'MedicOnly';
  if (hasFire) return 'FireOnly';
  if (hasPnp) return 'PnpOnly';
  return 'AllResponders';
};

const renderAgencyIcon = (
  code: CanonicalAgency,
  active: boolean,
  brandColor: string
): React.ReactNode => {
  const color = active ? COLORS.textOnDark : brandColor;
  if (code === 'FIRE') return <Flame size={15} color={color} />;
  if (code === 'RHU') return <HeartPulse size={15} color={color} />;
  return <ShieldAlert size={15} color={color} />;
};

const CivilianReportScreen: React.FC = () => {
  const layout = useResponsiveLayout();
  const router = useRouter();
  const { refreshBootstrap, refreshOutboxCount } = useSession();
  const {
    coords,
    isHardwareLocked,
    locationLabel,
    streetAddress,
    plusCode,
    signalQuality,
    refreshLocation,
  } = useGpsLocation();
  const { showToast } = useToasts();

  const [step, setStep] = useState<number>(0);
  const [selectedBarangay, setSelectedBarangay] = useState<string>('');
  const [customLandmark, setCustomLandmark] = useState<string>('');
  const [editedPlusCode, setEditedPlusCode] = useState<string>(plusCode);
  const [isPlusCodeEdited, setIsPlusCodeEdited] = useState<boolean>(false);
  const [overrideCoords, setOverrideCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);

  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [capture, setCapture] = useState<AntiSpoofIncidentCaptureResult | null>(null);
  const [aiPreview, setAiPreview] = useState<AnalyzeIncidentImageResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);

  const [nonIncidentBlocked, setNonIncidentBlocked] = useState<boolean>(false);
  const [nonIncidentModalOpen, setNonIncidentModalOpen] = useState<boolean>(false);
  const [nonIncidentReason, setNonIncidentReason] = useState<string>('');

  const [title, setTitle] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [category, setCategory] = useState<IncidentCategory>('MedicalEmergency');
  const [severity, setSeverity] = useState<IncidentSeverity>('High');

  const [dispatchMode, setDispatchMode] = useState<DispatchRoutingMode>('AUTO');
  const [manualAgencies, setManualAgencies] = useState<CanonicalAgency[]>(['RHU', 'PNP']);
  const [reporterContactNumber, setReporterContactNumber] = useState<string>('');

  const [confirmModalOpen, setConfirmModalOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [receipt, setReceipt] = useState<SubmissionReceiptState | null>(null);

  useEffect(() => {
    if (!isPlusCodeEdited && plusCode) {
      setEditedPlusCode(plusCode);
    }
  }, [isPlusCodeEdited, plusCode]);

  useEffect(() => {
    let cancelled = false;
    void SecureStore.getItemAsync(REPORTER_CONTACT_STORE_KEY)
      .then((stored) => {
        if (!cancelled && stored && stored.trim().length > 0) {
          setReporterContactNumber(stored.trim());
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const activeCoords = useMemo<{ latitude: number; longitude: number }>(() => {
    if (overrideCoords && isValidGeoCoords(overrideCoords.latitude, overrideCoords.longitude)) {
      return overrideCoords;
    }
    if (capture && isValidGeoCoords(capture.latitude, capture.longitude)) {
      return { latitude: capture.latitude, longitude: capture.longitude };
    }
    return { latitude: coords.latitude, longitude: coords.longitude };
  }, [capture, coords.latitude, coords.longitude, overrideCoords]);

  const activePlusCode = useMemo(() => {
    if (editedPlusCode.trim()) return editedPlusCode.trim();
    if (isValidGeoCoords(activeCoords.latitude, activeCoords.longitude)) {
      return formatLocationPlusCode(
        activeCoords.latitude,
        activeCoords.longitude,
        isWithinKatipunanBounds(activeCoords.latitude, activeCoords.longitude)
      );
    }
    return plusCode || locationLabel;
  }, [activeCoords.latitude, activeCoords.longitude, editedPlusCode, locationLabel, plusCode]);

  const resolvedLocationText = useMemo(
    () =>
      buildLocationPayloadWithLandmarkPurok({
        plusCode: activePlusCode,
        landmarkOrPurok: customLandmark,
        barangay: selectedBarangay,
        latitude: activeCoords.latitude,
        longitude: activeCoords.longitude,
      }),
    [activeCoords.latitude, activeCoords.longitude, activePlusCode, customLandmark, selectedBarangay]
  );

  const activePinPreview = useMemo(
    () => exchangePlusCodeToLandmarkPurok(activePlusCode, activeCoords),
    [activeCoords, activePlusCode]
  );

  const quickCatalogEntries = useMemo(
    () => KATIPUNAN_PUROK_CATALOG.filter((entry) => entry.zone !== 'barangay-hall'),
    []
  );

  const autoAgencies = useMemo<CanonicalAgency[]>(() => {
    const aiAgencies = normalizeAgenciesList(aiPreview?.recommendedAgencies);
    if (aiAgencies.length > 0) return aiAgencies;
    return getDefaultAgenciesForCategory(category);
  }, [aiPreview?.recommendedAgencies, category]);

  const effectiveAgencies = useMemo<CanonicalAgency[]>(
    () => (dispatchMode === 'MANUAL' ? manualAgencies : autoAgencies),
    [autoAgencies, dispatchMode, manualAgencies]
  );

  const effectiveVisibilityScope = useMemo<ResponderVisibilityScope>(
    () => computeVisibilityScopeFromAgencies(effectiveAgencies),
    [effectiveAgencies]
  );

  const handleToggleManualAgency = (code: CanonicalAgency): void => {
    setManualAgencies((prev) => {
      if (prev.includes(code)) {
        if (prev.length === 1) {
          showToast('Select at least one responder agency unit.', 'warning');
          return prev;
        }
        return prev.filter((item) => item !== code);
      }
      return [...prev, code];
    });
  };

  const handlePlusCodeChange = (text: string): void => {
    setEditedPlusCode(text);
    setIsPlusCodeEdited(text.trim() !== (plusCode || '').trim());
  };

  const handleDecodePlusCode = (): void => {
    const trimmed = editedPlusCode.trim();
    if (!trimmed) {
      showToast('Enter a Plus Code first (e.g. G77M+VMP).', 'warning');
      return;
    }

    const decoded = exchangePlusCodeToLandmarkPurok(trimmed, activeCoords);
    if (!decoded.valid) {
      showToast('Invalid Plus Code format. Try e.g. G77M+VMP or 6QW5G77M+VMP.', 'warning');
      return;
    }

    setOverrideCoords({ latitude: decoded.latitude, longitude: decoded.longitude });
    setEditedPlusCode(decoded.shortPlusCode || decoded.fullPlusCode);
    setIsPlusCodeEdited(true);
    if (decoded.barangay && decoded.barangay !== 'Outside Katipunan Sector') {
      setSelectedBarangay(decoded.barangay);
    }
    if (decoded.landmarkOrPurok && decoded.landmarkOrPurok !== 'External GPS Grid') {
      setCustomLandmark(decoded.landmarkOrPurok);
    }
    showToast(`Decoded to ${decoded.landmarkOrPurok || decoded.barangay}`, 'success');
  };

  const handleExchangeLandmarkToPlusCode = (
    landmarkOverride?: string,
    barangayOverride?: string
  ): void => {
    const queryText = (landmarkOverride ?? customLandmark).trim();
    const barangayText = (barangayOverride ?? selectedBarangay).trim();
    const exchanged = exchangeLandmarkPurokToPlusCode(queryText, barangayText);
    if (!exchanged.valid) {
      showToast('Pick a Barangay or enter a Katipunan Landmark / Purok first.', 'warning');
      return;
    }

    setOverrideCoords({ latitude: exchanged.latitude, longitude: exchanged.longitude });
    setEditedPlusCode(exchanged.shortPlusCode || exchanged.fullPlusCode);
    setIsPlusCodeEdited(true);
    if (exchanged.barangay && exchanged.barangay !== 'Outside Katipunan Sector') {
      setSelectedBarangay(exchanged.barangay);
    }
    if (exchanged.landmarkOrPurok && !queryText) {
      setCustomLandmark(exchanged.landmarkOrPurok);
    }
    showToast(`Exchanged to Plus Code ${exchanged.shortPlusCode}`, 'success');
  };

  const handleSelectCatalogChip = (entry: (typeof KATIPUNAN_PUROK_CATALOG)[number]): void => {
    setCustomLandmark(entry.name);
    setSelectedBarangay(entry.barangay);
    handleExchangeLandmarkToPlusCode(entry.name, entry.barangay);
  };

  const handleMapPickCoordinate = (picked: { latitude: number; longitude: number }): void => {
    if (!isValidGeoCoords(picked.latitude, picked.longitude)) return;
    const pickedCode = formatLocationPlusCode(
      picked.latitude,
      picked.longitude,
      isWithinKatipunanBounds(picked.latitude, picked.longitude)
    );
    const decoded = exchangePlusCodeToLandmarkPurok(pickedCode, picked);
    setOverrideCoords({ latitude: picked.latitude, longitude: picked.longitude });
    setEditedPlusCode(decoded.shortPlusCode || pickedCode);
    setIsPlusCodeEdited(true);
    if (decoded.barangay && decoded.barangay !== 'Outside Katipunan Sector') {
      setSelectedBarangay(decoded.barangay);
    }
    if (decoded.landmarkOrPurok && decoded.landmarkOrPurok !== 'External GPS Grid') {
      setCustomLandmark(decoded.landmarkOrPurok);
    }
  };

  const handleResetPlusCode = (): void => {
    setOverrideCoords(null);
    setEditedPlusCode(plusCode);
    setIsPlusCodeEdited(false);
    const gpsDecoded = exchangePlusCodeToLandmarkPurok(plusCode, coords);
    if (gpsDecoded.valid) {
      if (gpsDecoded.barangay && gpsDecoded.barangay !== 'Outside Katipunan Sector') {
        setSelectedBarangay(gpsDecoded.barangay);
      }
      if (gpsDecoded.landmarkOrPurok && gpsDecoded.landmarkOrPurok !== 'External GPS Grid') {
        setCustomLandmark(gpsDecoded.landmarkOrPurok);
      }
    }
    showToast('Snapped back to live GPS Plus Code.', 'success');
  };

  const handleCaptureSuccess = async (
    result: AntiSpoofIncidentCaptureResult
  ): Promise<void> => {
    setCameraOpen(false);
    setCapture(result);
    setAiPreview(null);
    setNonIncidentBlocked(false);
    setNonIncidentModalOpen(false);
    setNonIncidentReason('');

    const net = await NetInfo.fetch();
    const isOnline = Boolean(net.isConnected) && net.isInternetReachable !== false;
    if (!isOnline) {
      showToast('Offline mode: live photo captured for SQLite queue.', 'warning');
      return;
    }

    setIsAnalyzing(true);
    try {
      const analysisLat =
        overrideCoords && isValidGeoCoords(overrideCoords.latitude, overrideCoords.longitude)
          ? overrideCoords.latitude
          : isValidGeoCoords(result.latitude, result.longitude)
            ? result.latitude
            : coords.latitude;
      const analysisLng =
        overrideCoords && isValidGeoCoords(overrideCoords.latitude, overrideCoords.longitude)
          ? overrideCoords.longitude
          : isValidGeoCoords(result.latitude, result.longitude)
            ? result.longitude
            : coords.longitude;
      const hasValidAnalysisCoords = isValidGeoCoords(analysisLat, analysisLng);
      const analysisPlusCode =
        editedPlusCode.trim() ||
        (hasValidAnalysisCoords
          ? formatLocationPlusCode(
              analysisLat,
              analysisLng,
              isWithinKatipunanBounds(analysisLat, analysisLng)
            )
          : plusCode || '');
      const analysisLocationLabel = buildLocationPayloadWithLandmarkPurok({
        plusCode: analysisPlusCode,
        landmarkOrPurok: customLandmark,
        barangay: selectedBarangay,
        latitude: analysisLat,
        longitude: analysisLng,
      });

      const analysis = await analyzeIncidentImage({
        imageDataUrl: result.dataUrl,
        captureSource: 'LIVE_CAMERA',
        titleHint: title.trim() || undefined,
        noteHint: note.trim() || undefined,
        isBlurry: result.isBlurry,
        latitude: hasValidAnalysisCoords ? analysisLat : undefined,
        longitude: hasValidAnalysisCoords ? analysisLng : undefined,
        gpsAccuracyMeters: result.accuracy ?? coords.accuracy ?? null,
        plusCode: analysisPlusCode || undefined,
        locationLabel:
          analysisLocationLabel || result.locationLabel || streetAddress || undefined,
        cameraFovMode: result.cameraFovMode ?? 'WIDE_ANGLE',
      });
      const extended = analysis as AnalyzeImageExtended;
      const detectedCat = extended.claudeIncidentCategory || analysis.detectedCategory || '';
      const situationSummary =
        extended.claudeSituationSummary ||
        analysis.situationDescription ||
        'Non-incident scene detected.';
      const visibleHazards =
        extended.claudeVisibleHazards || analysis.visibleHazards || detectedCat;

      const flaggedNonIncident =
        !result.isBlurry &&
        (analysis.isNonIncidentRejection || /non[-_\s]?incident/i.test(detectedCat));

      setAiPreview(analysis);

      if (flaggedNonIncident) {
        setNonIncidentBlocked(true);
        setNonIncidentReason(situationSummary);
        setNonIncidentModalOpen(true);
        void sendNonIncidentWarning({
          reason: situationSummary,
          imageSummary: visibleHazards,
        }).catch(() => undefined);
        return;
      }

      const nextCategory = normalizeCategory(analysis.detectedCategory);
      setCategory(nextCategory);
      setSeverity(normalizeSeverity(analysis.recommendedSeverity));

      const aiAgencies = normalizeAgenciesList(analysis.recommendedAgencies);
      if (aiAgencies.length > 0 && dispatchMode === 'AUTO') {
        setManualAgencies(aiAgencies);
      }

      if (!title.trim()) {
        setTitle(`${analysis.detectedCategory || 'Emergency'} Incident`);
      }
      if (!note.trim() && analysis.situationDescription) {
        setNote(analysis.situationDescription);
      }
    } catch {
      showToast('AI scene preview unavailable — you can still submit manually.', 'warning');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleOpenConfirmModal = (): void => {
    if (!capture) {
      showToast('Live camera capture is required before submission.', 'warning');
      return;
    }
    if (nonIncidentBlocked) {
      setNonIncidentModalOpen(true);
      return;
    }
    setConfirmModalOpen(true);
  };

  const handleConfirmedSubmit = async (): Promise<void> => {
    if (!capture || nonIncidentBlocked) {
      setConfirmModalOpen(false);
      return;
    }

    const clientRequestId = generateClientRequestId();
    const finalTitle = title.trim() || `${category} Report`;
    const finalLocationLabel = buildLocationPayloadWithLandmarkPurok({
      plusCode: editedPlusCode || activePlusCode,
      landmarkOrPurok: customLandmark,
      barangay: selectedBarangay,
      latitude: activeCoords.latitude,
      longitude: activeCoords.longitude,
    });
    const trimmedContact = reporterContactNumber.trim();

    const payload: CreateReportPayload = {
      title: finalTitle,
      note: note.trim() || aiPreview?.situationDescription || 'Live mobile incident report.',
      category,
      severity,
      latitude: activeCoords.latitude,
      longitude: activeCoords.longitude,
      gpsAccuracyMeters: capture.accuracy ?? coords.accuracy,
      isHardwareGeolocated: isHardwareLocked,
      isBlurry: capture.isBlurry,
      requiresManualVerification:
        capture.isBlurry ||
        Boolean(aiPreview?.requiresManualVerification) ||
        !aiPreview?.isGenuineIncident,
      locationLabel: finalLocationLabel,
      imageDataUrl: capture.dataUrl,
      reporterContactNumber: trimmedContact || undefined,
      captureSource: 'LIVE_CAMERA',
      requestedResponderAgencies: effectiveAgencies,
      visibilityScope: effectiveVisibilityScope,
      roboflowModelId: aiPreview?.roboflowModelId ?? undefined,
      roboflowPrediction: aiPreview?.roboflowPrediction ?? undefined,
      roboflowConfidence: aiPreview?.roboflowConfidence ?? undefined,
      roboflowNeedsReview: aiPreview?.roboflowNeedsReview ?? undefined,
      claudeModelUsed: aiPreview?.claudeModelUsed ?? undefined,
      claudeIncidentCategory: aiPreview?.detectedCategory ?? undefined,
      claudeSituationSummary: aiPreview?.situationDescription ?? undefined,
      claudeVisibleHazards: aiPreview?.visibleHazards ?? undefined,
      claudeUncertaintyNotes: aiPreview?.uncertaintyNotes ?? undefined,
      pointerIconType: aiPreview?.pointerIconType ?? undefined,
      clientRequestId,
    };

    const dispatchLabel =
      dispatchMode === 'AUTO'
        ? `AI Auto-Dispatch (${effectiveAgencies.join(', ')})`
        : `Manual (${effectiveAgencies.join(', ')})`;

    setIsSubmitting(true);
    try {
      const net = await NetInfo.fetch();
      const isOnline = Boolean(net.isConnected) && net.isInternetReachable !== false;

      if (!isOnline) {
        await enqueueOutboxItem('CREATE_REPORT', payload, clientRequestId);
        await refreshOutboxCount();
        setConfirmModalOpen(false);
        setReceipt({
          referenceCode: `OFFLINE-${clientRequestId.slice(0, 8).toUpperCase()}`,
          title: finalTitle,
          isOffline: true,
          isAiVerified: false,
          statusLabel: 'Queued Offline (SQLite)',
          plusCodeLocation: activePlusCode,
          latitude: payload.latitude,
          longitude: payload.longitude,
          dispatchLabel,
          visibilityScope: effectiveVisibilityScope,
          contactNumber: trimmedContact,
          beaconActive: false,
        });
        showToast('QUEUED OFFLINE — WILL AUTO-SYNC when online.', 'warning');
        return;
      }

      const created = await createReport(payload);
      const createdReport = created.report as ReportItemExtended;
      const isVerified =
        createdReport.status === 'Verified' || Boolean(createdReport.aiAutoApproved);
      const statusLabel = isVerified
        ? 'AI Verified'
        : createdReport.aiVerificationStatus || 'Command Review';

      await refreshBootstrap();
      void startBackgroundDistressBeacon(createdReport.id).catch(() => undefined);

      setConfirmModalOpen(false);
      setReceipt({
        referenceCode: createdReport.referenceCode,
        title: createdReport.title || finalTitle,
        isOffline: false,
        isAiVerified: isVerified,
        statusLabel,
        plusCodeLocation: activePlusCode,
        latitude: createdReport.latitude ?? payload.latitude,
        longitude: createdReport.longitude ?? payload.longitude,
        dispatchLabel,
        visibilityScope: effectiveVisibilityScope,
        contactNumber: trimmedContact,
        beaconActive: true,
      });
      showToast(`Incident ${createdReport.referenceCode} submitted!`, 'success');
    } catch {
      await enqueueOutboxItem('CREATE_REPORT', payload, clientRequestId);
      await refreshOutboxCount();
      setConfirmModalOpen(false);
      setReceipt({
        referenceCode: `OFFLINE-${clientRequestId.slice(0, 8).toUpperCase()}`,
        title: finalTitle,
        isOffline: true,
        isAiVerified: false,
        statusLabel: 'Queued Offline (SQLite)',
        plusCodeLocation: activePlusCode,
        latitude: payload.latitude,
        longitude: payload.longitude,
        dispatchLabel,
        visibilityScope: effectiveVisibilityScope,
        contactNumber: trimmedContact,
        beaconActive: false,
      });
      showToast('Network issue — Report saved to offline outbox for auto-sync.', 'warning');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForNewReport = (): void => {
    setReceipt(null);
    setStep(0);
    setCapture(null);
    setAiPreview(null);
    setNonIncidentBlocked(false);
    setNonIncidentModalOpen(false);
    setNonIncidentReason('');
    setTitle('');
    setNote('');
    setCategory('MedicalEmergency');
    setSeverity('High');
    setDispatchMode('AUTO');
    setManualAgencies(['RHU', 'PNP']);
    setSelectedBarangay('');
    setCustomLandmark('');
    setOverrideCoords(null);
    setEditedPlusCode(plusCode);
    setIsPlusCodeEdited(false);
  };

  if (receipt) {
    return (
      <View style={styles.root}>
        <TacticalHeader title="Submission Receipt" subtitle="Incident Report Logged" />
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            buildFluidContainerStyle(layout),
            { paddingBottom: SPACING.xl },
          ]}
        >
          <ClayCard variant="ivory" style={[styles.card, { gap: layout.fluidGap }]}>
            <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
              <View style={styles.rowIcon}>
                {receipt.isAiVerified ? (
                  <CheckCircle2 size={22} color={COLORS.successDark} />
                ) : (
                  <Clock size={22} color={COLORS.surfaceHigh} />
                )}
                <Text style={[styles.ivoryTitle, styles.flexShrinkText, { fontSize: layout.fluidTitle }]}>
                  {receipt.referenceCode}
                </Text>
              </View>
              <StatusPill
                label={receipt.statusLabel}
                tone={
                  receipt.isOffline
                    ? 'warning'
                    : receipt.isAiVerified
                      ? 'success'
                      : 'info'
                }
                surface="light"
              />
            </View>

            <Text style={[styles.receiptTitle, { fontSize: layout.fluidBase }]}>
              {receipt.title}
            </Text>

            <View style={styles.receiptBox}>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Verification</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {receipt.statusLabel}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Plus Code</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {receipt.plusCodeLocation}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Coordinates</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {receipt.latitude.toFixed(5)}, {receipt.longitude.toFixed(5)}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Dispatch</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {receipt.dispatchLabel}
                </Text>
              </View>
              {receipt.contactNumber ? (
                <View style={styles.receiptRow}>
                  <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Contact</Text>
                  <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                    {receipt.contactNumber}
                  </Text>
                </View>
              ) : null}
            </View>

            {receipt.beaconActive ? (
              <View style={styles.beaconNoticeBox}>
                <Radio size={17} color={COLORS.errorContainer} />
                <Text style={[styles.beaconNoticeText, { fontSize: layout.fluidSm }]}>
                  1-BPM GPS tracking active
                </Text>
              </View>
            ) : (
              <View style={styles.warnBox}>
                <WifiOff size={17} color={COLORS.warningDark} />
                <Text style={[styles.warnText, { fontSize: layout.fluidSm }]}>
                  Queued for auto-sync
                </Text>
              </View>
            )}

            <View style={[styles.receiptActions, { gap: layout.fluidGap }]}>
              <ClayButton
                title="Track in My Reports"
                variant="cherry"
                icon={<ArrowRight size={16} color={COLORS.textOnDark} />}
                onPress={() => router.replace('/(civilian)/my-reports')}
              />
              <ClayButton
                title="Submit Another Report"
                variant="ivory"
                icon={<RotateCcw size={16} color={COLORS.primaryContainer} />}
                onPress={handleResetForNewReport}
                style={styles.lightOutlineBtn}
              />
            </View>
          </ClayCard>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <TacticalHeader
        title="Reports Incident"
        subtitle={`Step ${step + 1}/3 • Direct to LDRRMO, RHU, BFP, and PNP.`}
      />

      <View style={[styles.stepBarOuter, { paddingHorizontal: layout.fluidPad }]}>
        <View
          style={[
            styles.stepBar,
            {
              gap: layout.fluidGap * 0.6,
              maxWidth: layout.contentMaxWidth,
              width: '100%',
              alignSelf: 'center',
            },
            layout.isCompactPhone && styles.rowWrap,
          ]}
        >
          {[
            '1. GPS Location',
            '2. Scene Photo',
            capture && dispatchMode === 'AUTO' ? '3. Auto-Dispatch' : '3. Details',
          ].map(
            (label, idx) => {
              const active = idx === step;
              const done = idx < step;
              return (
                <View
                  key={label}
                  style={[
                    styles.stepPill,
                    layout.isCompactPhone && styles.stepPillCompact,
                    active && styles.stepPillActive,
                    done && styles.stepPillDone,
                  ]}
                >
                  <Text
                    style={[styles.stepPillText, { fontSize: layout.fluidXs }]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </View>
              );
            }
          )}
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            buildFluidContainerStyle(layout),
            { paddingBottom: SPACING.xl },
          ]}
        >
          {step === 0 ? (
            <ClayCard variant="ivory" style={[styles.card, { gap: layout.fluidGap }]}>
              <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                <Text
                  style={[
                    styles.ivoryTitle,
                    styles.flexShrinkText,
                    { fontSize: layout.fluidTitle },
                  ]}
                >
                  1. GPS Location
                </Text>
                <StatusPill
                  label={isHardwareLocked ? signalQuality.toUpperCase() : 'SEARCHING'}
                  tone={isHardwareLocked ? 'success' : 'warning'}
                  surface="light"
                />
              </View>

              <View style={[styles.gpsWell, { gap: layout.fluidGap, padding: layout.fluidPad }]}>
                <MapPin size={17} color={COLORS.surfaceHigh} />
                <View style={styles.flexMinZero}>
                  <Text style={[styles.gpsMain, { fontSize: layout.fluidBase }]}>
                    {activePlusCode || streetAddress || locationLabel}
                  </Text>
                  <Text style={[styles.gpsSub, { fontSize: layout.fluidSm }]}>
                    {activeCoords.latitude.toFixed(5)}, {activeCoords.longitude.toFixed(5)} •{' '}
                    {resolveDisplayLocationLabel(
                      resolvedLocationText || streetAddress,
                      activeCoords.latitude,
                      activeCoords.longitude
                    )}
                  </Text>
                  {activePinPreview.valid && activePinPreview.landmarkOrPurok ? (
                    <Text style={[styles.gpsHintSub, { fontSize: layout.fluidXs }]}>
                      {activePinPreview.landmarkOrPurok} • {activePinPreview.barangay}
                    </Text>
                  ) : null}
                </View>
              </View>

              <Text style={[styles.fieldHint, { fontSize: layout.fluidXs }]}>
                Direct to LDRRMO, RHU, BFP, and PNP.
              </Text>

              <ClayButton
                title="Refresh GPS Sensor"
                variant="ivory"
                icon={<RefreshCw size={16} color={COLORS.primaryContainer} />}
                onPress={() => void refreshLocation()}
                style={styles.lightOutlineBtn}
              />

              <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Plus Code Location
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Use GPS Plus Code"
                  onPress={handleResetPlusCode}
                  style={({ pressed }) => [styles.resetChip, pressed && styles.pressed]}
                >
                  <RotateCcw size={13} color={COLORS.surfaceHigh} />
                  <Text style={[styles.resetChipText, { fontSize: layout.fluidXs }]}>
                    Use GPS Plus Code
                  </Text>
                </Pressable>
              </View>
              <TextInput
                value={editedPlusCode}
                onChangeText={handlePlusCodeChange}
                placeholder="e.g. 6QW5G77M+VMP or G77M+VMP"
                placeholderTextColor={COLORS.outline}
                autoCapitalize="characters"
                style={[
                  styles.ivoryInput,
                  { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                ]}
              />

              <ClayButton
                title="Decode Plus Code"
                variant="cherry"
                onPress={handleDecodePlusCode}
              />

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                Barangay (Optional)
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.chipRow, { gap: layout.fluidGap * 0.6 }]}
              >
                {KATIPUNAN_BARANGAYS.map((b) => {
                  const selected = selectedBarangay === b.name;
                  return (
                    <Pressable
                      key={b.name}
                      accessibilityRole="button"
                      onPress={() => setSelectedBarangay(selected ? '' : b.name)}
                      style={[
                        styles.chip,
                        { minHeight: TOUCH_MIN },
                        selected && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { fontSize: layout.fluidXs },
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {b.displayName}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                Quick Purok / Landmark Chips
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.chipRow, { gap: layout.fluidGap * 0.6 }]}
              >
                {quickCatalogEntries.map((entry) => {
                  const selected =
                    customLandmark.trim().toLowerCase() === entry.name.toLowerCase();
                  return (
                    <Pressable
                      key={entry.id}
                      accessibilityRole="button"
                      onPress={() => handleSelectCatalogChip(entry)}
                      style={[
                        styles.chip,
                        { minHeight: TOUCH_MIN },
                        selected && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { fontSize: layout.fluidXs },
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {entry.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                Nearby Landmark / Purok
              </Text>
              <TextInput
                value={customLandmark}
                onChangeText={setCustomLandmark}
                placeholder="e.g. Purok 2 / Katipunan Municipal Hall"
                placeholderTextColor={COLORS.outline}
                style={[
                  styles.ivoryInput,
                  { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                ]}
              />

              <ClayButton
                title="Exchange to Plus Code"
                variant="ivory"
                onPress={() => handleExchangeLandmarkToPlusCode()}
                style={styles.lightOutlineBtn}
              />

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                Tap Map to Pin Incident Location
              </Text>
              <MapViewPanel
                reports={[]}
                userCoords={activeCoords}
                userAccuracyMeters={coords.accuracy ?? 24}
                pickedCoords={overrideCoords}
                shelters={KATIPUNAN_LANDMARKS}
                isCivilianViewer={true}
                onPickCoordinate={handleMapPickCoordinate}
                height={210}
              />
            </ClayCard>
          ) : null}

          {step === 1 ? (
            <ClayCard variant="ivory" style={[styles.card, { gap: layout.fluidGap }]}>
              <Text style={[styles.ivoryTitle, { fontSize: layout.fluidTitle }]}>
                2. Scene Photo
              </Text>
              <Text style={[styles.fieldHint, { fontSize: layout.fluidSm }]}>
                Live GPS camera only
              </Text>

              <ClayButton
                title={capture ? 'Retake Scene Photo' : 'Open Live Camera'}
                variant="cherry"
                loading={isAnalyzing}
                icon={<Camera size={18} color={COLORS.textOnDark} />}
                onPress={() => setCameraOpen(true)}
              />

              {nonIncidentBlocked ? (
                <View style={styles.nonIncidentBanner}>
                  <AlertTriangle size={18} color={COLORS.lightRoseInk} />
                  <View style={styles.flexMinZero}>
                    <Text style={[styles.nonIncidentBannerTitle, { fontSize: layout.fluidSm }]}>
                      This Is Not an Incident — Submission Blocked
                    </Text>
                    <Text style={[styles.nonIncidentBannerBody, { fontSize: layout.fluidXs }]}>
                      {nonIncidentReason ||
                        'Please capture a valid emergency scene photo using the live camera to proceed.'}
                    </Text>
                  </View>
                </View>
              ) : null}

              {capture ? (
                <View style={[styles.previewWrap, { gap: layout.fluidGap }]}>
                  <View style={styles.previewImage}>
                    <Image
                      source={{ uri: capture.dataUrl }}
                      style={[
                        styles.previewImage,
                        { height: Math.min(300, Math.max(180, Math.round(layout.height * 0.26))) },
                      ]}
                    />
                    {aiPreview && !nonIncidentBlocked ? (() => {
                      const extendedPreview = aiPreview as AnalyzeImageExtended;
                      const overlayPredictions: readonly RoboflowPredictionBox[] = Array.isArray(
                        extendedPreview.predictions
                      )
                        ? extendedPreview.predictions
                        : [];
                      return (
                        <RoboflowDetectionOverlay
                          predictions={overlayPredictions}
                          datasetLabel={
                            aiPreview.roboflowModelId ||
                            (aiPreview.roboflowPrediction
                              ? `${aiPreview.roboflowPrediction}${
                                  typeof aiPreview.roboflowConfidence === 'number'
                                    ? ` (${Math.round(aiPreview.roboflowConfidence * 100)}%)`
                                    : ''
                                }`
                              : null)
                          }
                          claudeModelLabel={aiPreview.claudeModelUsed || null}
                        />
                      );
                    })() : null}
                  </View>
                  <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                    <StatusPill
                      label={`Clarity ${capture.clarityScore}/100`}
                      tone={capture.isBlurry ? 'warning' : 'success'}
                      surface="light"
                    />
                    <Text
                      style={[
                        styles.gpsSub,
                        styles.flexShrinkText,
                        { fontSize: layout.fluidSm },
                      ]}
                    >
                      {resolveDisplayLocationLabel(
                        resolvedLocationText || capture.locationLabel,
                        activeCoords.latitude,
                        activeCoords.longitude
                      )}
                    </Text>
                  </View>
                </View>
              ) : null}

              {aiPreview && !nonIncidentBlocked ? (
                <ClayCard variant="well" style={styles.aiBox}>
                  <View style={[styles.rowIcon, styles.flexShrinkWrap]}>
                    <Sparkles size={16} color={COLORS.cherry} />
                    <Text
                      style={[
                        styles.ivoryTitle,
                        styles.flexShrinkText,
                        { fontSize: layout.fluidTitle },
                      ]}
                    >
                      AI Scene Vision
                    </Text>
                  </View>
                  <Text style={[styles.aiText, { fontSize: layout.fluidSm }]}>
                    Category: {aiPreview.detectedCategory} • Severity:{' '}
                    {aiPreview.recommendedSeverity} • Unit: {aiPreview.recommendedAgencyUnit}
                  </Text>
                  {aiPreview.roboflowPrediction || aiPreview.claudeModelUsed ? (
                    <Text style={[styles.aiText, { fontSize: layout.fluidXs }]}>
                      {`Shared Vision: ${aiPreview.roboflowPrediction || 'Incident'}${
                        typeof aiPreview.roboflowConfidence === 'number'
                          ? ` (${Math.round(aiPreview.roboflowConfidence * 100)}%)`
                          : ''
                      } • ${aiPreview.claudeModelUsed || 'claude-haiku-4-5'}`}
                    </Text>
                  ) : null}
                  <Text style={[styles.aiDesc, { fontSize: layout.fluidSm }]}>
                    {aiPreview.situationDescription}
                  </Text>
                  {aiPreview.visibleLandmarks ||
                  aiPreview.roadContext ||
                  aiPreview.locationContextUsed ? (
                    <View style={styles.aiLocationBox}>
                      <View style={styles.aiLocationHeader}>
                        <Compass size={14} color={COLORS.cherry} />
                        <Text style={[styles.aiLocationTitle, { fontSize: layout.fluidXs }]}>
                          AI Surroundings & Location
                        </Text>
                      </View>
                      {aiPreview.visibleLandmarks ? (
                        <Text style={[styles.aiLocationText, { fontSize: layout.fluidXs }]}>
                          <Text style={styles.aiLocationKey}>Landmarks: </Text>
                          {aiPreview.visibleLandmarks}
                        </Text>
                      ) : null}
                      {aiPreview.roadContext ? (
                        <Text style={[styles.aiLocationText, { fontSize: layout.fluidXs }]}>
                          <Text style={styles.aiLocationKey}>Road Context: </Text>
                          {aiPreview.roadContext}
                        </Text>
                      ) : null}
                      {aiPreview.locationContextUsed ? (
                        <Text style={[styles.aiLocationText, { fontSize: layout.fluidXs }]}>
                          <Text style={styles.aiLocationKey}>GPS Grounding: </Text>
                          {aiPreview.locationContextUsed}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  {aiPreview.isNonIncidentRejection ? (
                    <View style={styles.warnBox}>
                      <AlertTriangle size={15} color={COLORS.warningDark} />
                      <Text style={[styles.warnText, { fontSize: layout.fluidSm }]}>
                        AI flagged blurry scene for manual command verification.
                      </Text>
                    </View>
                  ) : null}
                </ClayCard>
              ) : null}
            </ClayCard>
          ) : null}

          {step === 2 ? (
            <ClayCard variant="ivory" style={[styles.card, { gap: layout.fluidGap }]}>
              <Text style={[styles.ivoryTitle, { fontSize: layout.fluidTitle }]}>
                {capture && dispatchMode === 'AUTO' ? '3. Auto-Dispatch' : '3. Details'}
              </Text>

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                Incident Category
              </Text>
              <View style={[styles.chipGrid, { gap: layout.fluidGap * 0.6 }]}>
                {CATEGORIES.map((cat) => {
                  const active = category === cat.value;
                  return (
                    <Pressable
                      key={cat.value}
                      accessibilityRole="button"
                      onPress={() => setCategory(cat.value)}
                      style={[
                        styles.chip,
                        { minHeight: TOUCH_MIN },
                        active && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { fontSize: layout.fluidXs },
                          active && styles.chipTextActive,
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>Severity</Text>
              <View style={[styles.chipGrid, { gap: layout.fluidGap * 0.6 }]}>
                {SEVERITIES.map((sev) => {
                  const active = severity === sev;
                  return (
                    <Pressable
                      key={sev}
                      accessibilityRole="button"
                      onPress={() => setSeverity(sev)}
                      style={[
                        styles.chip,
                        { minHeight: TOUCH_MIN },
                        active && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { fontSize: layout.fluidXs },
                          active && styles.chipTextActive,
                        ]}
                      >
                        {sev}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                Select Unit(s)
              </Text>
              <View style={[styles.chipGrid, { gap: layout.fluidGap * 0.6 }]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDispatchMode('AUTO')}
                  style={[
                    styles.chip,
                    { minHeight: TOUCH_MIN },
                    dispatchMode === 'AUTO' && styles.chipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { fontSize: layout.fluidXs },
                      dispatchMode === 'AUTO' && styles.chipTextActive,
                    ]}
                  >
                    AI Auto-Dispatch
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDispatchMode('MANUAL')}
                  style={[
                    styles.chip,
                    { minHeight: TOUCH_MIN },
                    dispatchMode === 'MANUAL' && styles.chipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { fontSize: layout.fluidXs },
                      dispatchMode === 'MANUAL' && styles.chipTextActive,
                    ]}
                  >
                    Select Unit(s)
                  </Text>
                </Pressable>
              </View>

              {dispatchMode === 'MANUAL' ? (
                <View style={styles.agencySection}>
                  <Text style={[styles.fieldHint, { fontSize: layout.fluidXs }]}>
                    Select units ({effectiveVisibilityScope})
                  </Text>
                  <View style={[styles.chipGrid, { gap: layout.fluidGap * 0.6 }]}>
                    {AGENCY_OPTIONS.map((opt) => {
                      const active = manualAgencies.includes(opt.code);
                      return (
                        <Pressable
                          key={opt.code}
                          accessibilityRole="button"
                          onPress={() => handleToggleManualAgency(opt.code)}
                          style={[
                            styles.agencyChip,
                            {
                              minHeight: TOUCH_MIN,
                              backgroundColor: active ? opt.brandColor : opt.idleBg,
                              borderColor: opt.brandColor,
                            },
                          ]}
                        >
                          {renderAgencyIcon(opt.code, active, opt.brandColor)}
                          <Text
                            style={[
                              styles.chipText,
                              {
                                fontSize: layout.fluidXs,
                                color: active ? COLORS.textOnDark : opt.brandColor,
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.legendCard}>
                    <View style={styles.legendHeader}>
                      <Info size={14} color={COLORS.mutedCherry} />
                      <Text style={[styles.legendTitle, { fontSize: layout.fluidXs }]}>
                        Responder Tag Legend
                      </Text>
                    </View>
                    <View style={styles.legendRows}>
                      {RESPONDER_TAG_LEGEND.map((row) => (
                        <View key={row.incidentType} style={styles.legendRow}>
                          <View style={styles.legendLeft}>
                            <View
                              style={[styles.legendDot, { backgroundColor: row.accentColor }]}
                            />
                            <Text
                              style={[styles.legendType, { fontSize: layout.fluidXs }]}
                              numberOfLines={1}
                            >
                              {row.incidentType}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.legendTags,
                              { fontSize: layout.fluidXs, color: row.accentColor },
                            ]}
                            numberOfLines={1}
                          >
                            {row.tagsLabel}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </View>
              ) : (
                <Text style={[styles.fieldHint, { fontSize: layout.fluidXs }]}>
                  AI units: {effectiveAgencies.join(', ')}
                </Text>
              )}

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>Incident Title</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Brief summary of emergency"
                placeholderTextColor={COLORS.outline}
                style={[
                  styles.ivoryInput,
                  { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                ]}
              />

              <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>Field Details</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Describe hazards and injuries..."
                placeholderTextColor={COLORS.outline}
                multiline
                style={[
                  styles.ivoryInput,
                  styles.multilineInput,
                  { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                ]}
              />

              <View style={styles.rowIcon}>
                <Phone size={15} color={COLORS.surfaceHigh} />
                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Contact Number (Optional)
                </Text>
              </View>
              <TextInput
                value={reporterContactNumber}
                onChangeText={setReporterContactNumber}
                placeholder="Optional callback number"
                placeholderTextColor={COLORS.outline}
                keyboardType="phone-pad"
                style={[
                  styles.ivoryInput,
                  { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                ]}
              />

              <View style={styles.offlineHint}>
                <WifiOff size={15} color={COLORS.ivorySubtleInk} />
                <Text style={[styles.offlineHintText, { fontSize: layout.fluidSm }]}>
                  Saves offline for auto-sync
                </Text>
              </View>

              <ClayButton
                title={dispatchMode === 'AUTO' ? 'Send Auto-Dispatch' : 'Submit Report'}
                variant="cherry"
                loading={isSubmitting}
                disabled={nonIncidentBlocked}
                icon={<Send size={17} color={COLORS.textOnDark} />}
                onPress={handleOpenConfirmModal}
              />
            </ClayCard>
          ) : null}

          <View
            style={[
              styles.navRow,
              { gap: layout.fluidGap },
              layout.isCompactPhone && styles.compactCol,
            ]}
          >
            {step > 0 ? (
              <ClayButton
                title="Back"
                variant="outline"
                icon={<ArrowLeft size={16} color={COLORS.textOnDark} />}
                onPress={() => setStep((p) => Math.max(0, p - 1))}
                style={!layout.isCompactPhone ? styles.flex : undefined}
              />
            ) : !layout.isCompactPhone ? (
              <View style={styles.flex} />
            ) : null}

            {step < 2 ? (
              <ClayButton
                title="Next"
                variant="ivory"
                icon={<ArrowRight size={16} color={COLORS.ivoryInk} />}
                onPress={() => {
                  if (step === 1 && !capture) {
                    showToast('Capture a live scene photo first.', 'warning');
                    return;
                  }
                  if (step === 1 && nonIncidentBlocked) {
                    setNonIncidentModalOpen(true);
                    return;
                  }
                  setStep((p) => Math.min(2, p + 1));
                }}
                style={!layout.isCompactPhone ? styles.flex : undefined}
              />
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <AntiSpoofIncidentCamera
        visible={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(res) => void handleCaptureSuccess(res)}
      />

      {/* Non-Incident Blocker Modal */}
      <Modal
        visible={nonIncidentModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNonIncidentModalOpen(false)}
      >
        <View style={[styles.modalBackdrop, { padding: layout.fluidPad }]}>
          <ClayCard
            variant="ivory"
            style={[
              styles.blockerModalCard,
              { maxWidth: layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
            ]}
          >
            <View style={styles.rowBetween}>
              <View style={styles.rowIcon}>
                <AlertTriangle size={20} color={COLORS.lightRoseInk} />
                <Text style={[styles.ivoryTitle, styles.flexShrinkText, { fontSize: layout.fluidTitle }]}>
                  This Is Not an Incident
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => setNonIncidentModalOpen(false)}
                style={styles.closeBtn}
              >
                <X size={20} color={COLORS.cherry} />
              </Pressable>
            </View>

            <Text style={[styles.blockerBody, { fontSize: layout.fluidSm }]}>
              AI Vision detected a non-incident scene (such as a selfie, indoor portrait, or
              non-emergency view). Valid emergency evidence must be captured via the live camera
              before submission is allowed.
            </Text>

            {nonIncidentReason ? (
              <View style={styles.blockerReasonBox}>
                <Text style={[styles.blockerReasonText, { fontSize: layout.fluidXs }]}>
                  AI Assessment: {nonIncidentReason}
                </Text>
              </View>
            ) : null}

            <ClayButton
              title="Retake Live Emergency Photo"
              variant="cherry"
              icon={<Camera size={17} color={COLORS.textOnDark} />}
              onPress={() => {
                setNonIncidentModalOpen(false);
                setCameraOpen(true);
              }}
            />
          </ClayCard>
        </View>
      </Modal>

      {/* Pre-Submission Confirmation Modal */}
      <Modal
        visible={confirmModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setConfirmModalOpen(false)}
      >
        <View style={[styles.modalBackdrop, { padding: layout.fluidPad }]}>
          <ClayCard
            variant="ivory"
            style={[
              styles.confirmModalCard,
              { maxWidth: layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.ivoryTitle, styles.flexShrinkText, { fontSize: layout.fluidTitle }]}>
                Confirm Reports Incident
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setConfirmModalOpen(false)}
                style={styles.closeBtn}
              >
                <X size={20} color={COLORS.ivoryInk} />
              </Pressable>
            </View>

            <View style={styles.receiptBox}>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Location</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {resolvedLocationText}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Plus Code</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {activePlusCode}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Severity</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {severity} ({category})
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Dispatch Mode</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {dispatchMode === 'AUTO'
                    ? `AI Auto-Dispatch (${effectiveAgencies.join(', ')})`
                    : `Manual (${effectiveAgencies.join(', ')})`}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Visibility</Text>
                <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                  {effectiveVisibilityScope}
                </Text>
              </View>
              {reporterContactNumber.trim() ? (
                <View style={styles.receiptRow}>
                  <Text style={[styles.receiptKey, { fontSize: layout.fluidSm }]}>Contact</Text>
                  <Text style={[styles.receiptVal, { fontSize: layout.fluidSm }]}>
                    {reporterContactNumber.trim()}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={[styles.confirmActions, { gap: layout.fluidGap }]}>
              <ClayButton
                title={dispatchMode === 'AUTO' ? 'Send Auto-Dispatch' : 'Submit Report'}
                variant="cherry"
                loading={isSubmitting}
                icon={<Send size={17} color={COLORS.textOnDark} />}
                onPress={() => void handleConfirmedSubmit()}
              />
              <ClayButton
                title="Review / Edit"
                variant="ivory"
                disabled={isSubmitting}
                onPress={() => setConfirmModalOpen(false)}
                style={styles.lightOutlineBtn}
              />
            </View>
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
  flex: {
    flex: 1,
  },
  flexMinZero: {
    flex: 1,
    minWidth: 0,
  },
  rowWrap: {
    flexWrap: 'wrap',
  },
  compactCol: {
    flexDirection: 'column',
  },
  flexShrinkWrap: {
    minWidth: 0,
    flexShrink: 1,
  },
  flexShrinkText: {
    minWidth: 0,
    flexShrink: 1,
  },
  stepBarOuter: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surfaceDim,
  },
  stepBar: {
    flexDirection: 'row',
    gap: 6,
  },
  stepPill: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
  },
  stepPillCompact: {
    minWidth: '46%',
  },
  stepPillActive: {
    backgroundColor: COLORS.surfaceHighest,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  stepPillDone: {
    backgroundColor: COLORS.successDark,
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textOnDark,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  card: {
    gap: SPACING.sm + 4,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  rowIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ivoryTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  darkTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  darkSub: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textMutedOnDark,
  },
  gpsWell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  gpsMain: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  gpsSub: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  gpsHintSub: {
    fontWeight: '700',
    color: COLORS.surfaceHigh,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.82,
  },
  lightOutlineBtn: {
    borderColor: COLORS.ivorySubtleInk,
    backgroundColor: COLORS.ivoryWell,
  },
  resetChip: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.surfaceHigh,
  },
  resetChipText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  fieldHint: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  agencySection: {
    gap: SPACING.sm,
  },
  agencyChip: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryBeige,
  },
  legendCard: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: SPACING.xs + 2,
  },
  legendHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingBottom: SPACING.xs,
  },
  legendTitle: {
    fontWeight: '800',
    color: COLORS.cherry,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  legendRows: {
    gap: 4,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
  },
  legendType: {
    fontWeight: '700',
    color: COLORS.ivoryInk,
    flexShrink: 1,
  },
  legendTags: {
    fontWeight: '800',
    textAlign: 'right',
    flexShrink: 1,
  },
  chipRow: {
    flexDirection: 'row',
    gap: SPACING.xs + 2,
    paddingVertical: 2,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  chip: {
    minHeight: TOUCH_MIN,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  chipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  chipTextActive: {
    color: COLORS.textOnDark,
  },
  ivoryInput: {
    minHeight: TOUCH_MIN,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  multilineInput: {
    minHeight: 92,
    paddingTop: SPACING.sm + 4,
    textAlignVertical: 'top',
  },
  previewWrap: {
    gap: SPACING.sm,
  },
  previewImage: {
    width: '100%',
    height: 210,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceLowest,
  },
  aiBox: {
    gap: 6,
  },
  aiText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  aiDesc: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.ivoryInk,
  },
  aiLocationBox: {
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
    gap: 4,
    marginTop: 2,
  },
  aiLocationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiLocationTitle: {
    fontWeight: '800',
    color: COLORS.cherry,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  aiLocationText: {
    color: COLORS.ivoryInk,
    lineHeight: 17,
  },
  aiLocationKey: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.lightAmberBg,
    padding: SPACING.sm + 2,
    borderRadius: RADII.sm,
  },
  warnText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.warningDark,
    fontWeight: '600',
  },
  nonIncidentBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.lightRoseBg,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  nonIncidentBannerTitle: {
    fontWeight: '800',
    color: COLORS.lightRoseInk,
  },
  nonIncidentBannerBody: {
    color: COLORS.ivoryInk,
    lineHeight: 17,
    marginTop: 2,
  },
  offlineHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  offlineHintText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  navRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'center',
    padding: SPACING.md,
  },
  blockerModalCard: {
    gap: SPACING.md,
    borderColor: COLORS.lightRoseBorder,
  },
  blockerBody: {
    color: COLORS.ivoryInk,
    lineHeight: 19,
  },
  confirmModalCard: {
    gap: SPACING.md,
    borderColor: COLORS.surfaceHigh,
  },
  blockerReasonBox: {
    backgroundColor: COLORS.lightRoseBg,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    padding: SPACING.sm + 2,
  },
  blockerReasonText: {
    color: COLORS.lightRoseInk,
    fontWeight: '700',
    lineHeight: 17,
  },
  closeBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptTitle: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  receiptBox: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.xs + 4,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  receiptKey: {
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  receiptVal: {
    flex: 1,
    textAlign: 'right',
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  beaconNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.lightRoseBg,
    borderWidth: 1,
    borderColor: COLORS.errorContainer,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  beaconNoticeText: {
    flex: 1,
    fontWeight: '700',
    color: COLORS.errorContainer,
  },
  receiptActions: {
    gap: SPACING.sm,
  },
  confirmActions: {
    gap: SPACING.sm,
  },
});

export default CivilianReportScreen;
