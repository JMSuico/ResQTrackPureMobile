// [Layer: App/Responder]
// triage.tsx -- Stitch Tab 3: START Triage Classification Bar, 2x2 Vitals Steppers, Trauma Tags & Closure Evidence.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Flame,
  HeartPulse,
  Hospital,
  Minus,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  Trash2,
  Truck,
  UserPlus,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/components/ui/TacticalHeader';
import { ClayCard } from '@/components/ui/ClayCard';
import {
  DEFAULT_TRIAGE_VITALS,
  TriageVitals,
  TriageVitalsGrid,
} from '@/components/Tactical/TriageVitalsGrid';
import { ClosureEvidenceModal } from '@/components/Tactical/ClosureEvidenceModal';
import { PoliceBlotterModal } from '@/components/Tactical/PoliceBlotterModal';
import { useSession } from '@/hooks/useSession';
import { useResponderActions } from '@/hooks/useResponderActions';
import { useToasts } from '@/hooks/useToasts';
import { getAgencyReports } from '@/api/reportsApi';
import { isIncidentVisibleToViewer } from '@/shared-domain/radarPointerCategories';
import { resolveAgency } from '@/shared-domain/uiSecurityHelpers';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/theme/tokens';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/theme/responsive';
import type { ReportItem } from '@/types/contracts';

type StartTriageLevel = 'RED' | 'YELLOW' | 'GREEN' | 'BLACK';

interface StartTriageMeta {
  code: StartTriageLevel;
  title: string;
  subtitle: string;
  bg: string;
  ink: string;
}

const START_LEVELS: readonly StartTriageMeta[] = [
  {
    code: 'RED',
    title: 'RED',
    subtitle: 'Immediate',
    bg: COLORS.errorContainer,
    ink: COLORS.onError,
  },
  {
    code: 'YELLOW',
    title: 'YELLOW',
    subtitle: 'Delayed',
    bg: COLORS.warning,
    ink: COLORS.ivoryInk,
  },
  {
    code: 'GREEN',
    title: 'GREEN',
    subtitle: 'Minor',
    bg: COLORS.successDark,
    ink: COLORS.onError,
  },
  {
    code: 'BLACK',
    title: 'BLACK',
    subtitle: 'Deceased',
    bg: COLORS.cherrySidebar,
    ink: COLORS.ivoryCard,
  },
];

const TRAUMA_REGIONS = [
  'Airway / C-Spine',
  'Head / Neuro',
  'Thorax / Breathing',
  'Abdomen / Pelvis',
  'Extremities / Fracture',
  'Active Hemorrhage',
  'Thermal / Burn',
] as const;

const PUPILS_AIRWAY_OPTIONS = ['PERRL / Clear', 'Unequal', 'Obstructed'] as const;
type PupilsAirwayOption = (typeof PUPILS_AIRWAY_OPTIONS)[number];

const RHU_TREATMENT_OPTIONS = [
  'Airway Mgmt',
  'Hemorrhage Control',
  'IV / Fluids',
  'Splinting',
  'CPR / AED',
  'O2 Therapy',
] as const;

const RHU_FACILITY_OPTIONS = [
  'Katipunan RHU Clinic',
  'Zamboanga del Norte Medical Center',
  'Dipolog City Hospital',
  'Home / Refused',
] as const;

interface PcrPatientEntry {
  id: string;
  patientLabel: string;
  startLevel: StartTriageLevel;
  pulseBpm: number;
  systolicBp: number;
  diastolicBp: number;
  spo2Pct: number;
  gcsTotal: number;
  respRateBpm: number;
  pupilsAirway: PupilsAirwayOption;
  chiefComplaint: string;
  treatments: string[];
  receivingFacility: string;
}

const FIRE_ALARM_LEVELS = [
  '1st Alarm',
  '2nd Alarm',
  '3rd Alarm',
  'Task Force Alpha',
  'General Alarm',
] as const;

const FIRE_OCCUPANCY_TYPES = [
  'Residential',
  'Commercial',
  'Vehicle / Brush',
  'HazMat',
] as const;

const FIRE_WATER_STATUS = [
  'Adequate Supply',
  'Tanker Shuttle',
  'Low Pressure',
] as const;

const FIRE_APPARATUS_UNITS = [
  'Engine 01',
  'Rescue Tender',
  'Water Tanker',
  'HazMat Unit',
] as const;

const FIRE_SMOKE_CLASSES = [
  'Light Smoke',
  'Dense Black Smoke',
  'Electrical / Class C',
  'HazMat / Chemical',
] as const;

const PNP_PERIMETER_OPTIONS = [
  'Perimeter Secured',
  'Active Threat / Fluid',
  'Traffic Diverted',
] as const;

const PNP_CUSTODY_OPTIONS = [
  'At Large',
  'Detained',
  'Injured / RHU Escort',
  'N/A',
] as const;

const PNP_PATROL_BEATS = [
  'Municipal Poblacion Beat',
  'National Highway Checkpoint',
  'Coastal Sector Patrol',
  'Barangay Precinct',
] as const;

const AGENCY_ROLE_META: Record<
  'RHU' | 'FIRE' | 'PNP',
  { badge: string; roleTitle: string; subtitle: string }
> = {
  RHU: {
    badge: 'RHU MEDICS',
    roleTitle: 'Emergency Medical & START Triage',
    subtitle: 'RHU MEDICS · START, VITALS & PCR',
  },
  PNP: {
    badge: 'PNP POLICE',
    roleTitle: 'Scene Security, Custodial & Blotter',
    subtitle: 'PNP POLICE · PERIMETER & BLOTTER',
  },
  FIRE: {
    badge: 'BFP FIRE',
    roleTitle: 'Fire Alarm, Apparatus & Suppression',
    subtitle: 'BFP FIRE · ALARM & SUPPRESSION',
  },
};

export const ResponderTriageScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const params = useLocalSearchParams<{ reportId?: string }>();
  const { session } = useSession();
  const { showToast } = useToasts();
  const {
    loadUnitColleagues,
    submitClosureEvidenceAction,
    filePoliceBlotterAction,
  } = useResponderActions();

  const agency = resolveAgency(session?.unit);
  const roleMeta = AGENCY_ROLE_META[agency];
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(
    params.reportId || null
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [startLevel, setStartLevel] = useState<StartTriageLevel>('RED');
  const [vitals, setVitals] = useState<TriageVitals>(DEFAULT_TRIAGE_VITALS);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [triageNotes, setTriageNotes] = useState<string>('');
  const [closureModalOpen, setClosureModalOpen] = useState<boolean>(false);
  const [blotterModalOpen, setBlotterModalOpen] = useState<boolean>(false);

  // RHU Multi-Casualty PCR State
  const [pcrChiefComplaint, setPcrChiefComplaint] = useState<string>('');
  const [pcrRespRate, setPcrRespRate] = useState<number>(16);
  const [pcrPupilsAirway, setPcrPupilsAirway] = useState<PupilsAirwayOption>('PERRL / Clear');
  const [rhuTreatments, setRhuTreatments] = useState<string[]>([]);
  const [rhuReceivingFacility, setRhuReceivingFacility] = useState<string>('Katipunan RHU Clinic');
  const [pcrEntries, setPcrEntries] = useState<PcrPatientEntry[]>([]);

  // FIRE Alarm & Suppression State
  const [fireAlarmLevel, setFireAlarmLevel] = useState<string>('1st Alarm');
  const [fireOccupancyType, setFireOccupancyType] = useState<string>('Residential');
  const [fireTrappedCount, setFireTrappedCount] = useState<number>(0);
  const [fireWaterStatus, setFireWaterStatus] = useState<string>('Adequate Supply');
  const [fireApparatusUnit, setFireApparatusUnit] = useState<string>('Engine 01');
  const [fireSmokeClasses, setFireSmokeClasses] = useState<string[]>([]);

  // PNP Tactical Security State
  const [pnpPerimeterTags, setPnpPerimeterTags] = useState<string[]>(['Perimeter Secured']);
  const [pnpSuspectCustody, setPnpSuspectCustody] = useState<string>('N/A');
  const [pnpPatrolBeat, setPnpPatrolBeat] = useState<string>('Municipal Poblacion Beat');

  const loadReports = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      const list = await getAgencyReports(agency).catch(() => []);
      const active = Array.isArray(list)
        ? list.filter((r) => {
            const st = (r.status || '').toLowerCase();
            return (
              st !== 'resolved' &&
              st !== 'closed' &&
              st !== 'rejected' &&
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
            );
          })
        : [];
      setReports(active);
      if (!selectedReportId && active.length > 0) {
        setSelectedReportId(active[0].id);
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to fetch triage incidents.',
        'error'
      );
    } finally {
      setIsLoading(false);
    }
  }, [agency, showToast, selectedReportId]);

  useEffect(() => {
    if (params.reportId) setSelectedReportId(params.reportId);
  }, [params.reportId]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const activeIncident = useMemo<ReportItem | null>(() => {
    if (reports.length === 0) return null;
    if (selectedReportId) {
      return reports.find((r) => r.id === selectedReportId) ?? reports[0];
    }
    return reports[0];
  }, [reports, selectedReportId]);

  const toggleRegion = (region: string): void => {
    void Haptics.selectionAsync();
    setSelectedRegions((prev) =>
      prev.includes(region) ? prev.filter((item) => item !== region) : [...prev, region]
    );
  };

  const adjustPcrRespRate = (delta: number): void => {
    void Haptics.selectionAsync();
    setPcrRespRate((prev) => Math.max(0, Math.min(60, prev + delta)));
  };

  const toggleRhuTreatment = (treatment: string): void => {
    void Haptics.selectionAsync();
    setRhuTreatments((prev) =>
      prev.includes(treatment)
        ? prev.filter((item) => item !== treatment)
        : [...prev, treatment]
    );
  };

  const toggleFireSmokeClass = (smokeClass: string): void => {
    void Haptics.selectionAsync();
    setFireSmokeClasses((prev) =>
      prev.includes(smokeClass)
        ? prev.filter((item) => item !== smokeClass)
        : [...prev, smokeClass]
    );
  };

  const handleAddPcrEntry = (): void => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const nextIndex = pcrEntries.length + 1;
    const entry: PcrPatientEntry = {
      id: `pcr-${Date.now()}-${nextIndex}`,
      patientLabel: `Patient #${nextIndex}`,
      startLevel,
      pulseBpm: vitals.pulseBpm,
      systolicBp: vitals.systolicBp,
      diastolicBp: vitals.diastolicBp,
      spo2Pct: vitals.spo2Pct,
      gcsTotal: vitals.gcsTotal,
      respRateBpm: pcrRespRate,
      pupilsAirway: pcrPupilsAirway,
      chiefComplaint: pcrChiefComplaint.trim() || 'Unspecified complaint',
      treatments: [...rhuTreatments],
      receivingFacility: rhuReceivingFacility.trim() || 'Katipunan RHU Clinic',
    };
    setPcrEntries((prev) => [...prev, entry]);
    setPcrChiefComplaint('');
    setPcrRespRate(16);
    setPcrPupilsAirway('PERRL / Clear');
    setRhuTreatments([]);
    showToast(`${entry.patientLabel} logged to PCR.`, 'success');
  };

  const handleRemovePcrEntry = (entryId: string): void => {
    void Haptics.selectionAsync();
    setPcrEntries((prev) => prev.filter((item) => item.id !== entryId));
  };

  const adjustFireTrapped = (delta: number): void => {
    void Haptics.selectionAsync();
    setFireTrappedCount((prev) => Math.max(0, Math.min(20, prev + delta)));
  };

  const togglePnpPerimeter = (option: string): void => {
    void Haptics.selectionAsync();
    setPnpPerimeterTags((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
  };

  const compiledClosureNotes = useMemo<string>(() => {
    const startMeta = START_LEVELS.find((l) => l.code === startLevel);
    const regionsText =
      selectedRegions.length > 0 ? selectedRegions.join(', ') : 'None tagged';
    const base = [
      `START Triage: ${startLevel} (${startMeta?.subtitle ?? 'Immediate'})`,
      `Vitals: Pulse ${vitals.pulseBpm} bpm | BP ${vitals.systolicBp}/${vitals.diastolicBp} mmHg | SpO2 ${vitals.spo2Pct}% | GCS ${vitals.gcsTotal}/15`,
      `Trauma Regions: ${regionsText}`,
    ];

    if (agency === 'RHU') {
      const pcrLines: string[] = ['[RHU PATIENT CARE RECORD (PCR) LOG]'];
      if (pcrEntries.length > 0) {
        pcrEntries.forEach((entry) => {
          const txText =
            entry.treatments.length > 0 ? entry.treatments.join(', ') : 'None';
          pcrLines.push(
            `- ${entry.patientLabel} [${entry.startLevel}] | HR ${entry.pulseBpm} bpm | BP ${entry.systolicBp}/${entry.diastolicBp} | SpO2 ${entry.spo2Pct}% | GCS ${entry.gcsTotal}/15 | RR ${entry.respRateBpm} bpm | Pupils/Airway: ${entry.pupilsAirway} | Complaint: ${entry.chiefComplaint} | Treatment: ${txText} | Receiving: ${entry.receivingFacility}`
          );
        });
      }
      const activeTxText =
        rhuTreatments.length > 0 ? rhuTreatments.join(', ') : 'None selected';
      pcrLines.push(
        `Current Assessment: RR ${pcrRespRate} bpm | Pupils/Airway: ${pcrPupilsAirway}${
          pcrChiefComplaint.trim() ? ` | Chief Complaint: ${pcrChiefComplaint.trim()}` : ''
        }`
      );
      pcrLines.push(`Treatment / Intervention Given: ${activeTxText}`);
      pcrLines.push(
        `Receiving Hospital / Facility: ${rhuReceivingFacility.trim() || 'Katipunan RHU Clinic'}`
      );
      base.push(pcrLines.join('\n'));
    } else if (agency === 'FIRE') {
      const smokeText =
        fireSmokeClasses.length > 0 ? fireSmokeClasses.join(', ') : 'Not specified';
      base.push(
        [
          '[BFP FIRE ALARM & SUPPRESSION LOG]',
          `Alarm Level: ${fireAlarmLevel}`,
          `Apparatus / Engine Unit: ${fireApparatusUnit.trim() || 'Engine 01'}`,
          `Structure / Occupancy: ${fireOccupancyType.trim() || 'Unspecified'}`,
          `Smoke / HazMat Class: ${smokeText}`,
          `Trapped Occupants: ${fireTrappedCount}`,
          `Water Supply / Hydrant: ${fireWaterStatus}`,
        ].join('\n')
      );
    } else if (agency === 'PNP') {
      const perimeterText =
        pnpPerimeterTags.length > 0 ? pnpPerimeterTags.join(', ') : 'None selected';
      base.push(
        [
          '[PNP SCENE SECURITY & CUSTODIAL LOG]',
          `Scene Perimeter: ${perimeterText}`,
          `Suspect Custody: ${pnpSuspectCustody}`,
          `Patrol Beat / Checkpoint: ${pnpPatrolBeat.trim() || 'Municipal Poblacion Beat'}`,
        ].join('\n')
      );
    }

    if (triageNotes.trim()) {
      base.push(`Field Notes: ${triageNotes.trim()}`);
    }
    return base.join('\n');
  }, [
    agency,
    fireAlarmLevel,
    fireApparatusUnit,
    fireOccupancyType,
    fireSmokeClasses,
    fireTrappedCount,
    fireWaterStatus,
    pcrChiefComplaint,
    pcrEntries,
    pcrPupilsAirway,
    pcrRespRate,
    pnpPatrolBeat,
    pnpPerimeterTags,
    pnpSuspectCustody,
    rhuReceivingFacility,
    rhuTreatments,
    selectedRegions,
    startLevel,
    triageNotes,
    vitals,
  ]);

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title="TACTICAL TRIAGE"
        subtitle={roleMeta.subtitle}
        rightElement={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh triage incidents"
            onPress={() => void loadReports()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          >
            <RefreshCw size={18} color={COLORS.textOnDark} />
          </Pressable>
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          buildFluidContainerStyle(layout),
          { paddingBottom: SPACING.xl },
        ]}
      >
        {/* Dynamic Role Specialization Banner */}
        <ClayCard style={styles.ivoryCard}>
          <View style={styles.roleSpecRow}>
            <View
              style={[
                styles.roleBadgePill,
                agency === 'FIRE'
                  ? styles.roleBadgeFire
                  : agency === 'PNP'
                    ? styles.roleBadgePnp
                    : styles.roleBadgeRhu,
              ]}
            >
              {agency === 'FIRE' ? (
                <Flame size={14} color={COLORS.ivoryCard} />
              ) : agency === 'PNP' ? (
                <Shield size={14} color={COLORS.ivoryCard} />
              ) : (
                <HeartPulse size={14} color={COLORS.ivoryCard} />
              )}
              <Text style={[styles.roleBadgeText, { fontSize: layout.fluidXs }]}>
                {roleMeta.badge}
              </Text>
            </View>
            <Text style={[styles.roleSpecTitle, { fontSize: layout.fluidSm }]}>
              {roleMeta.roleTitle}
            </Text>
          </View>
        </ClayCard>

        {/* Target Incident Selector */}
        {isLoading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={COLORS.primary} />
            <Text style={[styles.loadingText, { fontSize: layout.fluidSm }]}>
              Loading active incidents...
            </Text>
          </View>
        ) : reports.length === 0 ? (
          <ClayCard style={styles.emptyCard}>
            <CheckCircle2 size={24} color={COLORS.successDark} />
            <Text style={[styles.emptyTitle, { fontSize: layout.fluidBase }]}>
              No triage targets
            </Text>
            <Text style={[styles.emptySub, { fontSize: layout.fluidSm }]}>
              {`No open ${agency} incidents`}
            </Text>
          </ClayCard>
        ) : (
          <View style={styles.selectorWrap}>
            <Text style={[styles.sectionLabel, { fontSize: layout.fluidSm }]}>
              ACTIVE INCIDENT TARGET
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.targetStrip}
            >
              {reports.map((rep) => {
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
          </View>
        )}

        {/* START Triage Classification Bar */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionLabel, { fontSize: layout.fluidSm }]}>
            START TRIAGE CLASSIFICATION
          </Text>
          <View style={styles.startRow}>
            {START_LEVELS.map((lvl) => {
              const selected = startLevel === lvl.code;
              return (
                <Pressable
                  key={lvl.code}
                  accessibilityRole="button"
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setStartLevel(lvl.code);
                  }}
                  style={({ pressed }) => [
                    styles.startBtn,
                    layout.isCompactPhone && styles.startBtnCompact,
                    { backgroundColor: lvl.bg },
                    selected && styles.startBtnSelected,
                    !selected && styles.startBtnDimmed,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.startTitle,
                      { color: lvl.ink, fontSize: layout.fluidSm },
                    ]}
                  >
                    {lvl.title}
                  </Text>
                  <Text
                    style={[
                      styles.startSub,
                      { color: lvl.ink, fontSize: layout.fluidXs },
                    ]}
                  >
                    {lvl.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 2x2 Clay Vitals Steppers */}
        <TriageVitalsGrid vitals={vitals} onChange={setVitals} />

        {/* Anatomical Trauma Tags */}
        <ClayCard style={styles.ivoryCard}>
          <View style={styles.cardTitleRow}>
            <ClipboardList size={16} color={COLORS.surfaceHigh} />
            <Text style={[styles.cardHeading, { fontSize: layout.fluidSm }]}>
              TRAUMA & HAZARD TAGS
            </Text>
          </View>
          <View style={styles.regionsWrap}>
            {TRAUMA_REGIONS.map((region) => {
              const active = selectedRegions.includes(region);
              return (
                <Pressable
                  key={region}
                  accessibilityRole="button"
                  onPress={() => toggleRegion(region)}
                  style={({ pressed }) => [
                    styles.regionChip,
                    active && styles.regionChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.regionText,
                      { fontSize: layout.fluidXs },
                      active && styles.regionTextActive,
                    ]}
                  >
                    {region}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.cardHeading, { fontSize: layout.fluidSm }]}>
            CLINICAL / FIELD INTERVENTION NOTES
          </Text>
          <TextInput
            multiline
            numberOfLines={3}
            value={triageNotes}
            onChangeText={setTriageNotes}
            placeholder="Interventions and transport notes..."
            placeholderTextColor={COLORS.ivorySubtleInk}
            style={[styles.notesInput, { fontSize: layout.fluidBase }]}
            textAlignVertical="top"
          />
        </ClayCard>

        {/* Agency-Specific Field Log */}
        {agency === 'RHU' && (
          <ClayCard style={styles.ivoryCard}>
            <View style={styles.cardTitleRow}>
              <HeartPulse size={16} color={COLORS.agencyRhu} />
              <Text style={[styles.cardHeading, { fontSize: layout.fluidSm }]}>
                PATIENT CARE RECORD (PCR) — MULTI-CASUALTY LOG
              </Text>
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              CHIEF COMPLAINT
            </Text>
            <TextInput
              value={pcrChiefComplaint}
              onChangeText={setPcrChiefComplaint}
              placeholder="e.g., Blunt chest trauma, dyspnea, laceration..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              style={[styles.singleLineInput, { fontSize: layout.fluidBase }]}
            />

            <View style={styles.stepperBox}>
              <View style={styles.stepperMeta}>
                <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
                  RESPIRATORY RATE (BPM)
                </Text>
                <Text style={[styles.stepperValue, { fontSize: layout.fluidTitle }]}>
                  {pcrRespRate} bpm
                </Text>
              </View>
              <View style={styles.stepperControls}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Decrease respiratory rate"
                  onPress={() => adjustPcrRespRate(-2)}
                  style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}
                >
                  <Minus size={18} color={COLORS.ivoryInk} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Increase respiratory rate"
                  onPress={() => adjustPcrRespRate(2)}
                  style={({ pressed }) => [styles.stepperBtnPrimary, pressed && styles.pressed]}
                >
                  <Plus size={18} color={COLORS.ivoryCard} />
                </Pressable>
              </View>
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              PUPILS / AIRWAY
            </Text>
            <View style={styles.regionsWrap}>
              {PUPILS_AIRWAY_OPTIONS.map((option) => {
                const active = pcrPupilsAirway === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setPcrPupilsAirway(option);
                    }}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.regionChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              TREATMENT / INTERVENTION GIVEN
            </Text>
            <View style={styles.regionsWrap}>
              {RHU_TREATMENT_OPTIONS.map((treatment) => {
                const active = rhuTreatments.includes(treatment);
                return (
                  <Pressable
                    key={treatment}
                    accessibilityRole="button"
                    onPress={() => toggleRhuTreatment(treatment)}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.rhuChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {treatment}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.cardTitleRow}>
              <Hospital size={14} color={COLORS.agencyRhu} />
              <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
                RECEIVING HOSPITAL / FACILITY
              </Text>
            </View>
            <View style={styles.regionsWrap}>
              {RHU_FACILITY_OPTIONS.map((facility) => {
                const active = rhuReceivingFacility === facility;
                return (
                  <Pressable
                    key={facility}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setRhuReceivingFacility(facility);
                    }}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.rhuChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {facility}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={rhuReceivingFacility}
              onChangeText={setRhuReceivingFacility}
              placeholder="Receiving hospital or clinic..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              style={[styles.singleLineInput, { fontSize: layout.fluidBase }]}
            />

            <Pressable
              accessibilityRole="button"
              onPress={handleAddPcrEntry}
              style={({ pressed }) => [styles.addPcrBtn, pressed && styles.pressed]}
            >
              <UserPlus size={17} color={COLORS.ivoryCard} />
              <Text style={[styles.addPcrBtnText, { fontSize: layout.fluidSm }]}>
                Add Patient PCR Entry ({pcrEntries.length})
              </Text>
            </Pressable>

            {pcrEntries.length > 0 && (
              <View style={styles.pcrListWrap}>
                <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
                  LOGGED CASUALTIES ({pcrEntries.length})
                </Text>
                {pcrEntries.map((entry) => (
                  <View key={entry.id} style={styles.pcrEntryCard}>
                    <View style={styles.pcrEntryInfo}>
                      <Text style={[styles.pcrEntryTitle, { fontSize: layout.fluidSm }]}>
                        {entry.patientLabel} · {entry.startLevel} · RR {entry.respRateBpm} bpm
                      </Text>
                      <Text style={[styles.pcrEntryMeta, { fontSize: layout.fluidXs }]}>
                        HR {entry.pulseBpm} | BP {entry.systolicBp}/{entry.diastolicBp} | SpO2{' '}
                        {entry.spo2Pct}% | GCS {entry.gcsTotal}/15 | {entry.pupilsAirway}
                      </Text>
                      <Text style={[styles.pcrEntryComplaint, { fontSize: layout.fluidXs }]}>
                        Complaint: {entry.chiefComplaint}
                      </Text>
                      {entry.treatments.length > 0 && (
                        <Text style={[styles.pcrEntryMeta, { fontSize: layout.fluidXs }]}>
                          Tx: {entry.treatments.join(', ')}
                        </Text>
                      )}
                      <Text style={[styles.pcrEntryMeta, { fontSize: layout.fluidXs }]}>
                        Facility: {entry.receivingFacility}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${entry.patientLabel}`}
                      onPress={() => handleRemovePcrEntry(entry.id)}
                      style={({ pressed }) => [styles.deleteChipBtn, pressed && styles.pressed]}
                    >
                      <Trash2 size={16} color={COLORS.errorContainer} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </ClayCard>
        )}

        {agency === 'FIRE' && (
          <ClayCard style={styles.ivoryCard}>
            <View style={styles.cardTitleRow}>
              <Flame size={16} color={COLORS.agencyFire} />
              <Text style={[styles.cardHeading, { fontSize: layout.fluidSm }]}>
                BFP FIRE ALARM & SUPPRESSION LOG
              </Text>
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              ALARM LEVEL
            </Text>
            <View style={styles.regionsWrap}>
              {FIRE_ALARM_LEVELS.map((level) => {
                const active = fireAlarmLevel === level;
                return (
                  <Pressable
                    key={level}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setFireAlarmLevel(level);
                    }}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.fireChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {level}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              STRUCTURE / OCCUPANCY TYPE
            </Text>
            <View style={styles.regionsWrap}>
              {FIRE_OCCUPANCY_TYPES.map((occ) => {
                const active = fireOccupancyType === occ;
                return (
                  <Pressable
                    key={occ}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setFireOccupancyType(occ);
                    }}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.regionChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {occ}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={fireOccupancyType}
              onChangeText={setFireOccupancyType}
              placeholder="Residential, Commercial, Vehicle / Brush, HazMat..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              style={[styles.singleLineInput, { fontSize: layout.fluidBase }]}
            />

            <View style={styles.stepperBox}>
              <View style={styles.stepperMeta}>
                <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
                  TRAPPED OCCUPANTS
                </Text>
                <Text style={[styles.stepperValue, { fontSize: layout.fluidTitle }]}>
                  {fireTrappedCount}
                </Text>
              </View>
              <View style={styles.stepperControls}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Decrease trapped occupants"
                  onPress={() => adjustFireTrapped(-1)}
                  style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}
                >
                  <Minus size={18} color={COLORS.ivoryInk} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Increase trapped occupants"
                  onPress={() => adjustFireTrapped(1)}
                  style={({ pressed }) => [styles.stepperBtnPrimary, pressed && styles.pressed]}
                >
                  <Plus size={18} color={COLORS.ivoryCard} />
                </Pressable>
              </View>
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              WATER SUPPLY / HYDRANT STATUS
            </Text>
            <View style={styles.regionsWrap}>
              {FIRE_WATER_STATUS.map((water) => {
                const active = fireWaterStatus === water;
                return (
                  <Pressable
                    key={water}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setFireWaterStatus(water);
                    }}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.fireChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {water}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.cardTitleRow}>
              <Truck size={14} color={COLORS.agencyFire} />
              <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
                APPARATUS / ENGINE UNIT
              </Text>
            </View>
            <View style={styles.regionsWrap}>
              {FIRE_APPARATUS_UNITS.map((unit) => {
                const active = fireApparatusUnit === unit;
                return (
                  <Pressable
                    key={unit}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setFireApparatusUnit(unit);
                    }}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.fireChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {unit}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              SMOKE / HAZMAT CLASS
            </Text>
            <View style={styles.regionsWrap}>
              {FIRE_SMOKE_CLASSES.map((smokeClass) => {
                const active = fireSmokeClasses.includes(smokeClass);
                return (
                  <Pressable
                    key={smokeClass}
                    accessibilityRole="button"
                    onPress={() => toggleFireSmokeClass(smokeClass)}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.fireChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {smokeClass}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ClayCard>
        )}

        {agency === 'PNP' && (
          <ClayCard style={styles.ivoryCard}>
            <View style={styles.cardTitleRow}>
              <Shield size={16} color={COLORS.agencyPnp} />
              <Text style={[styles.cardHeading, { fontSize: layout.fluidSm }]}>
                PNP SCENE SECURITY & CUSTODIAL LOG
              </Text>
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              SCENE PERIMETER
            </Text>
            <View style={styles.regionsWrap}>
              {PNP_PERIMETER_OPTIONS.map((option) => {
                const active = pnpPerimeterTags.includes(option);
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    onPress={() => togglePnpPerimeter(option)}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.pnpChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              SUSPECT CUSTODY
            </Text>
            <View style={styles.regionsWrap}>
              {PNP_CUSTODY_OPTIONS.map((custody) => {
                const active = pnpSuspectCustody === custody;
                return (
                  <Pressable
                    key={custody}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setPnpSuspectCustody(custody);
                    }}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.pnpChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {custody}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldSubLabel, { fontSize: layout.fluidXs }]}>
              PATROL BEAT / CHECKPOINT
            </Text>
            <View style={styles.regionsWrap}>
              {PNP_PATROL_BEATS.map((beat) => {
                const active = pnpPatrolBeat === beat;
                return (
                  <Pressable
                    key={beat}
                    accessibilityRole="button"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setPnpPatrolBeat(beat);
                    }}
                    style={({ pressed }) => [
                      styles.regionChip,
                      active && styles.pnpChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        { fontSize: layout.fluidXs },
                        active && styles.regionTextActive,
                      ]}
                    >
                      {beat}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={pnpPatrolBeat}
              onChangeText={setPnpPatrolBeat}
              placeholder="Patrol beat or checkpoint..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              style={[styles.singleLineInput, { fontSize: layout.fluidBase }]}
            />
          </ClayCard>
        )}

        {/* Closure Evidence & PNP Blotter Triggers */}
        <View style={styles.actionsStack}>
          <Pressable
            accessibilityRole="button"
            disabled={!activeIncident}
            onPress={() => {
              if (!activeIncident) {
                showToast('Select an active incident before submitting closure.', 'warning');
                return;
              }
              setClosureModalOpen(true);
            }}
            style={({ pressed }) => [
              styles.closurePrimaryBtn,
              !activeIncident && styles.disabledBtn,
              pressed && styles.pressed,
            ]}
          >
            <Camera size={18} color={COLORS.ivoryCard} />
            <Text style={[styles.closurePrimaryText, { fontSize: layout.fluidSm }]}>
              Close / Evidence
            </Text>
          </Pressable>

          <View style={styles.governanceNotice}>
            <ShieldAlert size={15} color={COLORS.tertiary} />
            <Text style={[styles.governanceNoticeText, { fontSize: layout.fluidXs }]}>
              Closure submissions set status to InProgress — Awaiting Admin Manual Approval.
            </Text>
          </View>

          {agency === 'PNP' && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setBlotterModalOpen(true)}
              style={({ pressed }) => [styles.pnpBlotterBtn, pressed && styles.pressed]}
            >
              <Shield size={17} color={COLORS.ivoryCard} />
              <Text style={[styles.closurePrimaryText, { fontSize: layout.fluidSm }]}>
                File Blotter
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      <ClosureEvidenceModal
        isOpen={closureModalOpen}
        onClose={() => setClosureModalOpen(false)}
        incident={activeIncident}
        responderUnit={agency}
        initialNotes={compiledClosureNotes}
        onLoadColleagues={loadUnitColleagues}
        onSubmitEvidence={submitClosureEvidenceAction}
        onSubmitted={(res) => {
          showToast(
            `Submitted (${res.reportStatus}) — Awaiting Admin Manual Approval.`,
            'success'
          );
          void loadReports();
        }}
      />

      {agency === 'PNP' && (
        <PoliceBlotterModal
          isOpen={blotterModalOpen}
          onClose={() => setBlotterModalOpen(false)}
          reportId={activeIncident?.id}
          defaultLocation={activeIncident?.locationLabel || 'Katipunan, Zamboanga del Norte'}
          defaultOfficerName={session?.fullName || 'PNP Duty Officer'}
          defaultOfficerBadge={session?.employeeOrResidentId || 'PNP-KAT-01'}
          onSubmitBlotter={filePoliceBlotterAction}
          onSuccess={(blotter) => {
            showToast(`Blotter ${blotter.blotterNumber} sealed.`, 'success');
            router.push('/(responder)/duty-roster');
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
  iconBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
  },
  loadingText: {
    fontSize: 13,
    color: COLORS.textMutedOnDark,
  },
  emptyCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
    color: COLORS.ivorySubtleInk,
  },
  selectorWrap: {
    gap: SPACING.xs,
  },
  sectionBlock: {
    gap: SPACING.xs,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    color: COLORS.textMutedOnDark,
  },
  targetStrip: {
    gap: SPACING.xs,
  },
  targetChip: {
    minHeight: TOUCH_MIN,
    maxWidth: 230,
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
  startRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  startBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN + 14,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.xs,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  startBtnCompact: {
    minWidth: '47%',
  },
  startBtnSelected: {
    borderColor: COLORS.ivoryCard,
    transform: [{ scale: 1.02 }],
  },
  startBtnDimmed: {
    opacity: 0.62,
  },
  startTitle: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  startSub: {
    fontSize: 12,
    fontWeight: '700',
  },
  ivoryCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  cardTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  cardHeading: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.6,
  },
  regionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  regionChip: {
    minWidth: 0,
    maxWidth: '100%',
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
  },
  regionChipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  regionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  regionTextActive: {
    color: COLORS.ivoryCard,
  },
  notesInput: {
    minHeight: 84,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    backgroundColor: COLORS.ivoryCream,
    padding: SPACING.sm,
    fontSize: 14,
    color: COLORS.ivoryInk,
  },
  fieldSubLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: COLORS.ivorySubtleInk,
    marginTop: 2,
  },
  singleLineInput: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    backgroundColor: COLORS.ivoryCream,
    paddingHorizontal: SPACING.sm,
    fontSize: 14,
    color: COLORS.ivoryInk,
  },
  stepperBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
  },
  stepperMeta: {
    flex: 1,
    minWidth: 120,
    gap: 2,
  },
  stepperValue: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  stepperBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnPrimary: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPcrBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyRhu,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
  },
  addPcrBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  pcrListWrap: {
    gap: SPACING.xs,
    marginTop: 4,
  },
  pcrEntryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
  },
  pcrEntryInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  pcrEntryTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  pcrEntryMeta: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  pcrEntryComplaint: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.surfaceHigh,
  },
  deleteChipBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.lightRoseSoftBg,
    borderWidth: 1,
    borderColor: COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rhuChipActive: {
    backgroundColor: COLORS.agencyRhu,
    borderColor: COLORS.agencyRhu,
  },
  fireChipActive: {
    backgroundColor: COLORS.agencyFire,
    borderColor: COLORS.agencyFire,
  },
  pnpChipActive: {
    backgroundColor: COLORS.agencyPnp,
    borderColor: COLORS.agencyPnp,
  },
  roleSpecRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  roleBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
    borderRadius: RADII.sm,
  },
  roleBadgeRhu: {
    backgroundColor: COLORS.agencyRhu,
  },
  roleBadgeFire: {
    backgroundColor: COLORS.agencyFire,
  },
  roleBadgePnp: {
    backgroundColor: COLORS.agencyPnp,
  },
  roleBadgeText: {
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.5,
  },
  roleSpecTitle: {
    flex: 1,
    minWidth: 0,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  actionsStack: {
    gap: SPACING.sm,
  },
  closurePrimaryBtn: {
    minHeight: TOUCH_MIN + 8,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.surfaceHigh,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  closurePrimaryText: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.5,
  },
  pnpBlotterBtn: {
    minHeight: TOUCH_MIN + 6,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  governanceNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.sm,
  },
  governanceNoticeText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    color: COLORS.textMutedOnDark,
  },
  disabledBtn: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.82,
  },
});

export default ResponderTriageScreen;
