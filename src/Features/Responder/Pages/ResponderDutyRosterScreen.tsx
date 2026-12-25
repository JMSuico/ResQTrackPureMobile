// [Layer: App/Responder]
// duty-roster.tsx -- Agency Duty Roster, Colleagues Directory & PNP Police Blotter Ledger.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Filter,
  Flame,
  Gauge,
  GitBranch,
  LayoutGrid,
  Lock,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Table2,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import { ClayCard } from '@/Shared/ClayCard';
import { StatusPill, type StatusPillTone } from '@/Shared/StatusPill';
import { PoliceBlotterModal } from '@/Features/Tactical/Components/PoliceBlotterModal';
import { useSession } from '@/Hooks/useSession';
import { useResponderActions } from '@/Features/Responder/Hooks/useResponderActions';
import { useToasts } from '@/Hooks/useToasts';
import { resolveAgency } from '@/Libs/Domain/uiSecurityHelpers';
import { getAgencyReports } from '@/Endpoints/reportsApi';
import {
  getDutyRoster,
  getPoliceBlotters,
  getUnitColleagues,
  updateUnitDutyStatus,
  type PoliceBlotterEntry,
} from '@/Features/Responder/Endpoints/responderOpsApi';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import type { DutyStatus, DutyUnit, ReportItem } from '@/Types/contracts';

interface ColleagueView {
  id: string;
  fullName: string;
  displayName?: string;
  unit: string;
  rankOrTitle?: string;
  employeeOrResidentId?: string;
}

type StatusFilterOption = 'ALL' | DutyStatus;
type HierarchyTier = 1 | 2 | 3 | 4;
type RosterViewMode = 'card' | 'table';

interface HierarchyTierSpec {
  tier: HierarchyTier;
  code: string;
  title: string;
  subtitle: string;
}

interface EnrichedDutyUnit extends DutyUnit {
  resolvedAgency: 'RHU' | 'FIRE' | 'PNP';
  hierarchyTier: HierarchyTier;
  resolvedMissions: number;
  activeDispatches: number;
  missionSuccessRate: number;
  avgResponseSeconds: number;
  avgResponseTime: string;
  performanceScore: number;
  readinessScore: number;
  radioChannel: string;
}

const AGENCY_THEME: Record<
  'RHU' | 'FIRE' | 'PNP',
  {
    title: string;
    subtitle: string;
    badgeLabel: string;
    leaderboardLabel: string;
    rosterLabel: string;
    tiers: readonly HierarchyTierSpec[];
  }
> = {
  RHU: {
    title: 'RHU Medical Responders',
    subtitle: 'Unit roster & response leaderboard',
    badgeLabel: 'RHU Ambulance Crew',
    leaderboardLabel: 'RHU Leaderboard',
    rosterLabel: 'RHU Roster',
    tiers: [
      { tier: 1, code: 'Tier 1', title: 'Head Chief', subtitle: 'Municipal Health Officer' },
      { tier: 2, code: 'Tier 2', title: 'Medical Officer III', subtitle: 'Field Trauma Command' },
      { tier: 3, code: 'Tier 3', title: 'Senior Paramedic / Triage Lead', subtitle: 'Triage & ALS Lead' },
      { tier: 4, code: 'Tier 4', title: 'Ambulance Crew', subtitle: 'EMTs, Nurses & Drivers' },
    ],
  },
  FIRE: {
    title: 'BFP Fire Responders',
    subtitle: 'Unit roster & response leaderboard',
    badgeLabel: 'BFP Fire Suppression',
    leaderboardLabel: 'FIRE Leaderboard',
    rosterLabel: 'FIRE Roster',
    tiers: [
      { tier: 1, code: 'Tier 1', title: 'Fire Marshal', subtitle: 'Municipal Fire Command' },
      { tier: 2, code: 'Tier 2', title: 'Engine & Rescue Boss', subtitle: 'Suppression & Extrication' },
      { tier: 3, code: 'Tier 3', title: 'Fire Attack & HazMat Lead', subtitle: 'Interior & Containment' },
      { tier: 4, code: 'Tier 4', title: 'Apparatus & Hose Crew', subtitle: 'Pump Operators & Crew' },
    ],
  },
  PNP: {
    title: 'PNP Police Responders',
    subtitle: 'Unit roster & response leaderboard',
    badgeLabel: 'PNP Tactical Patrol',
    leaderboardLabel: 'PNP Leaderboard',
    rosterLabel: 'PNP Roster',
    tiers: [
      { tier: 1, code: 'Tier 1', title: 'Chief of Police', subtitle: 'Municipal Police Command' },
      { tier: 2, code: 'Tier 2', title: 'Operations & SOCO Lead', subtitle: 'Patrol & Investigation' },
      { tier: 3, code: 'Tier 3', title: 'Tactical & Maritime Lead', subtitle: 'Perimeter & Coastal SAR' },
      { tier: 4, code: 'Tier 4', title: 'Beat Patrol Responders', subtitle: 'Mobile & Barangay Patrol' },
    ],
  },
};

const formatDurationSeconds = (seconds: number): string => {
  if (seconds <= 0) return 'N/A';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
};

const DEFAULT_RADIO_CHANNEL: Record<'RHU' | 'FIRE' | 'PNP', string> = {
  RHU: 'RHU-TAC 1 · 155.160 MHz',
  FIRE: 'BFP-FIRE 2 · 154.250 MHz',
  PNP: 'PNP-PATROL 3 · 156.800 MHz',
};

const deriveHierarchyTier = (unit: DutyUnit, index: number): HierarchyTier => {
  const code = `${unit.unitCode} ${unit.unitName} ${unit.commanderName}`.toUpperCase();
  if (code.includes('HQ') || code.includes('CHIEF') || code.includes('MARSHAL')) return 1;
  if (code.includes('01') || code.includes('ALPHA') || code.includes('ENG')) return 2;
  if (code.includes('02') || code.includes('BRAVO') || code.includes('RSC') || code.includes('SOCO')) {
    return 3;
  }
  if (index === 0) return 1;
  return 4;
};

const resolveAgencyLabel = (agency: 'RHU' | 'FIRE' | 'PNP'): string => {
  if (agency === 'FIRE') return 'BFP Fire';
  if (agency === 'PNP') return 'PNP Police';
  return 'RHU Medic';
};

const formatDutyStatusLabel = (status: DutyStatus): string => {
  if (status === 'OnDuty') return 'On Duty';
  if (status === 'OffDuty') return 'Off Duty';
  return status;
};

const statusTone = (status: DutyStatus): StatusPillTone => {
  if (status === 'OnDuty') return 'success';
  if (status === 'Dispatched') return 'info';
  if (status === 'Standby') return 'warning';
  return 'neutral';
};

export const ResponderDutyRosterScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const { session } = useSession();
  const { showToast } = useToasts();
  const { filePoliceBlotterAction } = useResponderActions();

  const myAgency = resolveAgency(session?.unit);
  const agencyMeta = AGENCY_THEME[myAgency];
  const [scopeFilter, setScopeFilter] = useState<'MY_AGENCY' | 'ALL'>('MY_AGENCY');
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('ALL');
  const [selectedTierFilter, setSelectedTierFilter] = useState<HierarchyTier | 'ALL'>('ALL');
  const [rosterViewMode, setRosterViewMode] = useState<RosterViewMode>('card');
  const [showFullLeaderboard, setShowFullLeaderboard] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [units, setUnits] = useState<DutyUnit[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [colleagues, setColleagues] = useState<ColleagueView[]>([]);
  const [blotters, setBlotters] = useState<PoliceBlotterEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [updatingUnitId, setUpdatingUnitId] = useState<string | null>(null);
  const [blotterModalOpen, setBlotterModalOpen] = useState<boolean>(false);
  const [inspectedUnitId, setInspectedUnitId] = useState<string | null>(null);
  const [selectedBlotter, setSelectedBlotter] = useState<PoliceBlotterEntry | null>(null);

  const loadRosterData = useCallback(async (quiet = false): Promise<void> => {
    if (!quiet) setIsLoading(true);
    try {
      const agencyParam = scopeFilter === 'MY_AGENCY' ? myAgency : undefined;
      const [rosterRes, colleaguesRes, blottersRes, reportsRes] = await Promise.all([
        getDutyRoster(agencyParam).catch(() => []),
        getUnitColleagues(undefined, myAgency).catch(() => []),
        myAgency === 'PNP' ? getPoliceBlotters().catch(() => []) : Promise.resolve([]),
        getAgencyReports(myAgency).catch(() => []),
      ]);
      setUnits(Array.isArray(rosterRes) ? rosterRes : []);
      setColleagues(Array.isArray(colleaguesRes) ? colleaguesRes : []);
      setBlotters(Array.isArray(blottersRes) ? blottersRes : []);
      setReports(Array.isArray(reportsRes) ? reportsRes : []);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to fetch duty roster.',
        'error'
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [scopeFilter, myAgency, showToast]);

  useEffect(() => {
    void loadRosterData();
  }, [loadRosterData]);

  const enrichedUnits = useMemo<EnrichedDutyUnit[]>(() => {
    return units.map((unit, idx) => {
      const unitAgency = resolveAgency(unit.agency);
      const unitReports = reports.filter(
        (r) =>
          r.allocatedUnitId === unit.id ||
          (r.allocatedUnitCode &&
            r.allocatedUnitCode.trim().toUpperCase() === unit.unitCode.trim().toUpperCase())
      );
      const resolvedMissions = unitReports.filter(
        (r) => r.status === 'Resolved' || r.status === 'Closed' || Boolean(r.resolvedAt)
      ).length;
      const activeDispatches = unitReports.filter(
        (r) => r.status !== 'Resolved' && r.status !== 'Closed' && r.status !== 'Rejected'
      ).length;
      const totalTrackable = resolvedMissions + activeDispatches;
      const missionSuccessRate =
        totalTrackable > 0 ? Number(((resolvedMissions / totalTrackable) * 100).toFixed(1)) : 0;

      const responseDurationsSec: number[] = [];
      unitReports.forEach((r) => {
        const endIso = r.resolvedAt || r.verifiedAt;
        if (!endIso || !r.createdAt) return;
        const startMs = new Date(r.createdAt).getTime();
        const endMs = new Date(endIso).getTime();
        if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
          responseDurationsSec.push(Math.round((endMs - startMs) / 1000));
        }
      });
      const avgResponseSeconds =
        responseDurationsSec.length > 0
          ? Math.round(
              responseDurationsSec.reduce((sum, val) => sum + val, 0) /
                responseDurationsSec.length
            )
          : 0;
      const avgResponseTime = formatDurationSeconds(avgResponseSeconds);
      const speedPenalty = avgResponseSeconds > 0 ? avgResponseSeconds * 0.1 : 0;
      const performanceScore =
        resolvedMissions * 100 + missionSuccessRate - speedPenalty;

      const statusWeight =
        unit.status === 'OnDuty' ? 200 : unit.status === 'Dispatched' ? 150 : 0;
      const readinessScore =
        statusWeight +
        resolvedMissions * 50 +
        unit.activePersonnelCount * 10 +
        missionSuccessRate;

      return {
        ...unit,
        resolvedAgency: unitAgency,
        hierarchyTier: deriveHierarchyTier(unit, idx),
        resolvedMissions,
        activeDispatches,
        missionSuccessRate,
        avgResponseSeconds,
        avgResponseTime,
        performanceScore,
        readinessScore,
        radioChannel: unit.contactHotline || DEFAULT_RADIO_CHANNEL[unitAgency],
      };
    });
  }, [units, reports]);

  const statusCounts = useMemo(
    () => ({
      ALL: enrichedUnits.length,
      OnDuty: enrichedUnits.filter((u) => u.status === 'OnDuty').length,
      Dispatched: enrichedUnits.filter((u) => u.status === 'Dispatched').length,
      Standby: enrichedUnits.filter((u) => u.status === 'Standby').length,
      OffDuty: enrichedUnits.filter((u) => u.status === 'OffDuty').length,
    }),
    [enrichedUnits]
  );

  const organizationTiers = useMemo(
    () =>
      agencyMeta.tiers.map((tierSpec) => {
        const members = enrichedUnits.filter((u) => u.hierarchyTier === tierSpec.tier);
        const activeCount = members.filter(
          (m) => m.status === 'OnDuty' || m.status === 'Dispatched'
        ).length;
        const readinessPct =
          members.length > 0 ? Math.round((activeCount / members.length) * 100) : 0;
        const sharePct =
          enrichedUnits.length > 0
            ? Math.round((members.length / enrichedUnits.length) * 100)
            : 0;

        let heatLabel = 'Standby / Low';
        let heatTone: StatusPillTone = 'info';
        let barColor: string = COLORS.agencyRhu;

        if (members.length === 0) {
          heatLabel = 'Unassigned';
          heatTone = 'neutral';
          barColor = COLORS.outline;
        } else if (sharePct >= 40 || activeCount >= 3) {
          heatLabel = 'High Load';
          heatTone = 'danger';
          barColor = COLORS.cherry;
        } else if (readinessPct >= 60 || activeCount >= 2) {
          heatLabel = 'Active Ready';
          heatTone = 'success';
          barColor = COLORS.successDark;
        } else if (activeCount >= 1) {
          heatLabel = 'Moderate';
          heatTone = 'warning';
          barColor = COLORS.warning;
        }

        return {
          ...tierSpec,
          members,
          activeCount,
          readinessPct,
          sharePct,
          heatLabel,
          heatTone,
          barColor,
        };
      }),
    [agencyMeta.tiers, enrichedUnits]
  );

  const activeLeaderboard = useMemo<EnrichedDutyUnit[]>(
    () =>
      enrichedUnits
        .filter((u) => u.status === 'OnDuty' || u.status === 'Dispatched')
        .sort((a, b) => {
          const scoreDiff = b.performanceScore - a.performanceScore;
          if (Math.abs(scoreDiff) > 0.01) {
            return scoreDiff;
          }
          if (a.avgResponseSeconds !== b.avgResponseSeconds) {
            return a.avgResponseSeconds - b.avgResponseSeconds;
          }
          if (b.missionSuccessRate !== a.missionSuccessRate) {
            return b.missionSuccessRate - a.missionSuccessRate;
          }
          return b.activePersonnelCount - a.activePersonnelCount;
        }),
    [enrichedUnits]
  );

  const inspectedUnit = useMemo<EnrichedDutyUnit | null>(
    () =>
      inspectedUnitId
        ? enrichedUnits.find((u) => u.id === inspectedUnitId) ?? null
        : null,
    [enrichedUnits, inspectedUnitId]
  );

  const filteredUnits = useMemo<EnrichedDutyUnit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedUnits.filter((u) => {
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      if (selectedTierFilter !== 'ALL' && u.hierarchyTier !== selectedTierFilter) return false;
      if (!q) return true;
      return `${u.unitCode} ${u.unitName} ${u.commanderName} ${u.agency}`
        .toLowerCase()
        .includes(q);
    });
  }, [enrichedUnits, searchQuery, statusFilter, selectedTierFilter]);

  const filteredColleagues = useMemo<ColleagueView[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return colleagues;
    return colleagues.filter((c) =>
      `${c.fullName} ${c.displayName || ''} ${c.rankOrTitle || ''} ${c.employeeOrResidentId || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [colleagues, searchQuery]);

  const handleMutateUnitStatus = async (
    unit: DutyUnit,
    nextStatus: DutyStatus
  ): Promise<void> => {
    if (updatingUnitId) return;
    setUpdatingUnitId(unit.id);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateUnitDutyStatus(unit.id, nextStatus);
      setUnits((prev) =>
        prev.map((item) =>
          item.id === unit.id ? { ...item, status: nextStatus } : item
        )
      );
      showToast(`${unit.unitCode} updated to ${formatDutyStatusLabel(nextStatus)}.`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unit status mutation rejected.',
        'error'
      );
    } finally {
      setUpdatingUnitId(null);
    }
  };

  const handleShareBlotterSeal = async (blotter: PoliceBlotterEntry): Promise<void> => {
    try {
      await Share.share({
        message: [
          `PNP SEALED BLOTTER: ${blotter.blotterNumber}`,
          `Classification: ${blotter.incidentClassification}`,
          `Complainant: ${blotter.complainantName}`,
          `Location: ${blotter.incidentLocation}`,
          `Suspect: ${blotter.suspectName || 'Unidentified'}`,
          `Witnesses: ${blotter.witnesses || 'None recorded'}`,
          `Investigating Officer: ${blotter.investigatingOfficerName} (${blotter.investigatingOfficerBadge})`,
          `SHA-256 Seal: ${blotter.cryptographicSeal}`,
        ].join('\n'),
      });
    } catch {
      showToast('Unable to open system share sheet.', 'warning');
    }
  };

  const renderAgencyIcon = (rawAgency: string): React.ReactElement => {
    const code = resolveAgency(rawAgency);
    if (code === 'FIRE') return <Flame size={16} color={COLORS.agencyFire} />;
    if (code === 'PNP') return <Shield size={16} color={COLORS.agencyPnp} />;
    return <Ambulance size={16} color={COLORS.agencyRhu} />;
  };

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title="Responders"
        subtitle={agencyMeta.subtitle}
        rightElement={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to incidents"
              onPress={() => router.replace('/(responder)/incidents')}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={18} color={COLORS.textOnDark} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh duty roster"
              onPress={() => {
                setIsRefreshing(true);
                void loadRosterData(true);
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
          styles.scrollContent,
          buildFluidContainerStyle(layout),
          { paddingBottom: SPACING.xl },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              void loadRosterData(true);
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Agency Scope Header Banner matching Web DutyRosterView */}
        <ClayCard style={styles.ivoryCard}>
          <View style={styles.agencyBannerTop}>
            <View style={styles.agencyBadgePill}>
              {renderAgencyIcon(myAgency)}
              <Text style={[styles.agencyBadgeText, { fontSize: layout.fluidXs }]}>
                {agencyMeta.badgeLabel}
              </Text>
            </View>
            <Text style={[styles.activeUnitsCount, { fontSize: layout.fluidXs }]}>
              {activeLeaderboard.length} Active Units
            </Text>
          </View>
          <Text style={[styles.agencyBannerTitle, { fontSize: layout.fluidTitle }]}>
            {agencyMeta.title}
          </Text>
          <Text style={[styles.agencyBannerSub, { fontSize: layout.fluidSm }]}>
            {`${resolveAgencyLabel(myAgency)} · Katipunan, Zamboanga del Norte (7109)`}
          </Text>
        </ClayCard>

        {/* Scope & Search Controls */}
        <View style={styles.controlsBlock}>
          <View
            style={[
              styles.scopeRow,
              layout.isCompactPhone && styles.compactColumn,
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => setScopeFilter('MY_AGENCY')}
              style={({ pressed }) => [
                styles.scopeChip,
                layout.isCompactPhone && styles.compactFullWidth,
                scopeFilter === 'MY_AGENCY' && styles.scopeChipActive,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.scopeText,
                  { fontSize: layout.fluidXs },
                  scopeFilter === 'MY_AGENCY' && styles.scopeTextActive,
                ]}
              >
                {myAgency} UNITS
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setScopeFilter('ALL')}
              style={({ pressed }) => [
                styles.scopeChip,
                layout.isCompactPhone && styles.compactFullWidth,
                scopeFilter === 'ALL' && styles.scopeChipActive,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.scopeText,
                  { fontSize: layout.fluidXs },
                  scopeFilter === 'ALL' && styles.scopeTextActive,
                ]}
              >
                ALL AGENCIES
              </Text>
            </Pressable>
          </View>

          <View style={styles.searchBar}>
            <Search size={16} color={COLORS.ivorySubtleInk} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search units or officers..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              style={[styles.searchInput, { fontSize: layout.fluidBase }]}
            />
          </View>
        </View>

        {isLoading ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={[styles.loaderText, { fontSize: layout.fluidSm }]}>
              Loading duty roster...
            </Text>
          </View>
        ) : (
          <>
            {/* Duty Status Heatmap Matrix */}
            <ClayCard style={styles.ivoryCard}>
              <View style={styles.matrixHeaderRow}>
                <View style={styles.matrixTitleRow}>
                  <Filter size={15} color={COLORS.surfaceHigh} />
                  <Text style={[styles.matrixHeading, { fontSize: layout.fluidSm }]}>
                    DUTY STATUS HEATMAP MATRIX
                  </Text>
                </View>
                <Text style={[styles.matrixSummary, { fontSize: layout.fluidXs }]}>
                  {filteredUnits.length} of {enrichedUnits.length} units
                </Text>
              </View>

              <View style={styles.heatmapStack}>
                {(
                  [
                    { key: 'ALL', label: 'All', count: statusCounts.ALL, barColor: COLORS.surfaceHigh },
                    { key: 'OnDuty', label: 'On Duty', count: statusCounts.OnDuty, barColor: COLORS.successDark },
                    { key: 'Dispatched', label: 'Dispatched', count: statusCounts.Dispatched, barColor: COLORS.warning },
                    { key: 'Standby', label: 'Standby', count: statusCounts.Standby, barColor: COLORS.agencyRhu },
                    { key: 'OffDuty', label: 'Off Duty', count: statusCounts.OffDuty, barColor: COLORS.outline },
                  ] as const
                ).map((row) => {
                  const selected = statusFilter === row.key;
                  const pct =
                    statusCounts.ALL > 0
                      ? Math.round((row.count / statusCounts.ALL) * 100)
                      : 0;
                  return (
                    <Pressable
                      key={row.key}
                      accessibilityRole="button"
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setStatusFilter(row.key);
                      }}
                      style={({ pressed }) => [
                        styles.heatRow,
                        selected && styles.heatRowActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.heatRowTop}>
                        <View style={styles.heatLabelWrap}>
                          <View style={[styles.heatDot, { backgroundColor: row.barColor }]} />
                          <Text
                            style={[
                              styles.heatLabel,
                              { fontSize: layout.fluidSm },
                              selected && styles.heatLabelActive,
                            ]}
                          >
                            {row.label}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.heatCount,
                            { fontSize: layout.fluidXs },
                            selected && styles.heatLabelActive,
                          ]}
                        >
                          {row.count} ({pct}%)
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.heatTrack,
                          selected && styles.heatTrackActive,
                        ]}
                      >
                        <View
                          style={[
                            styles.heatFill,
                            {
                              width: `${pct}%`,
                              backgroundColor: selected ? COLORS.ivoryCard : row.barColor,
                            },
                          ]}
                        />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </ClayCard>

            {/* 4-Tier Agency Command Hierarchy */}
            <ClayCard style={styles.ivoryCard}>
              <View style={styles.matrixHeaderRow}>
                <View style={styles.matrixTitleRow}>
                  <GitBranch size={15} color={COLORS.surfaceHigh} />
                  <Text style={[styles.matrixHeading, { fontSize: layout.fluidSm }]}>
                    {myAgency} COMMAND HIERARCHY (4 TIERS)
                  </Text>
                </View>
                {selectedTierFilter !== 'ALL' && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSelectedTierFilter('ALL')}
                    style={({ pressed }) => [styles.clearFilterPill, pressed && styles.pressed]}
                  >
                    <Text style={[styles.clearFilterText, { fontSize: layout.fluidXs }]}>
                      All Tiers
                    </Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.tierGrid}>
                {organizationTiers.map((tierObj) => {
                  const selected = selectedTierFilter === tierObj.tier;
                  return (
                    <Pressable
                      key={tierObj.tier}
                      accessibilityRole="button"
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setSelectedTierFilter((prev) =>
                          prev === tierObj.tier ? 'ALL' : tierObj.tier
                        );
                      }}
                      style={({ pressed }) => [
                        styles.tierChipCard,
                        selected && styles.tierChipCardActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.tierTopRow}>
                        <View style={styles.tierLeftPills}>
                          <View style={[styles.tierCodePill, selected && styles.tierCodePillActive]}>
                            <Text
                              style={[
                                styles.tierCodeText,
                                { fontSize: layout.fluidXs },
                                selected && styles.tierCodeTextActive,
                              ]}
                            >
                              {tierObj.code}
                            </Text>
                          </View>
                          <StatusPill
                            label={tierObj.heatLabel}
                            tone={tierObj.heatTone}
                            surface="light"
                          />
                        </View>
                        <Text
                          style={[
                            styles.tierCountText,
                            { fontSize: layout.fluidXs },
                            selected && styles.tierTextActive,
                          ]}
                        >
                          {tierObj.activeCount}/{tierObj.members.length} Active
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.tierTitle,
                          { fontSize: layout.fluidSm },
                          selected && styles.tierTextActive,
                        ]}
                      >
                        {tierObj.title}
                      </Text>
                      <Text
                        style={[
                          styles.tierSub,
                          { fontSize: layout.fluidXs },
                          selected && styles.tierSubActive,
                        ]}
                      >
                        {tierObj.subtitle}
                      </Text>
                      <View
                        style={[
                          styles.tierProgressBox,
                          selected && styles.tierProgressBoxActive,
                        ]}
                      >
                        <View style={styles.tierProgressLabels}>
                          <Text
                            style={[
                              styles.tierProgressText,
                              { fontSize: layout.fluidXs },
                              selected && styles.tierTextActive,
                            ]}
                          >
                            {`Share: ${tierObj.sharePct}%`}
                          </Text>
                          <Text
                            style={[
                              styles.tierProgressText,
                              styles.tierReadyText,
                              { fontSize: layout.fluidXs },
                              selected && styles.tierTextActive,
                            ]}
                          >
                            {`Ready: ${tierObj.readinessPct}%`}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.heatTrack,
                            selected && styles.heatTrackActive,
                          ]}
                        >
                          <View
                            style={[
                              styles.heatFill,
                              {
                                width: `${Math.max(
                                  tierObj.sharePct,
                                  tierObj.members.length > 0 ? 8 : 0
                                )}%`,
                                backgroundColor: selected ? COLORS.ivoryCard : tierObj.barColor,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </ClayCard>

            {/* Top Responders Leaderboard Strip */}
            <ClayCard style={styles.ivoryCard}>
              <View style={styles.matrixHeaderRow}>
                <View style={styles.matrixTitleRow}>
                  <Trophy size={15} color={COLORS.surfaceHigh} />
                  <Text style={[styles.matrixHeading, { fontSize: layout.fluidSm }]}>
                    {agencyMeta.leaderboardLabel} ({activeLeaderboard.length})
                  </Text>
                </View>
                {activeLeaderboard.length > 5 && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowFullLeaderboard((prev) => !prev)}
                    style={({ pressed }) => [styles.clearFilterPill, pressed && styles.pressed]}
                  >
                    <Text style={[styles.clearFilterText, { fontSize: layout.fluidXs }]}>
                      {showFullLeaderboard
                        ? 'Show Top 5'
                        : `View All Active (${activeLeaderboard.length})`}
                    </Text>
                  </Pressable>
                )}
              </View>

              {activeLeaderboard.length === 0 ? (
                <Text style={[styles.emptyText, { fontSize: layout.fluidSm }]}>
                  No active units ranked
                </Text>
              ) : (
                <View style={styles.leaderboardList}>
                  {(showFullLeaderboard
                    ? activeLeaderboard
                    : activeLeaderboard.slice(0, 5)
                  ).map((leader, idx) => {
                    const rank = idx + 1;
                    return (
                      <Pressable
                        key={leader.id}
                        accessibilityRole="button"
                        onPress={() => setInspectedUnitId(leader.id)}
                        style={({ pressed }) => [
                          styles.leaderRowCard,
                          pressed && styles.pressed,
                        ]}
                      >
                        <View style={styles.leaderRow}>
                          <View
                            style={[
                              styles.rankBadge,
                              rank === 1 && styles.rankBadgeTop,
                            ]}
                          >
                            <Text
                              style={[
                                styles.rankBadgeText,
                                { fontSize: layout.fluidXs },
                                rank === 1 && styles.rankBadgeTextTop,
                              ]}
                            >
                              #{rank}
                            </Text>
                          </View>
                          <View style={styles.leaderInfo}>
                            <View style={styles.leaderTitleRow}>
                              <Text
                                style={[styles.leaderName, { fontSize: layout.fluidSm }]}
                                numberOfLines={1}
                              >
                                {leader.commanderName || leader.unitName}
                              </Text>
                              {rank <= 3 && <Award size={13} color={COLORS.surfaceHigh} />}
                            </View>
                            <Text
                              style={[styles.leaderMeta, { fontSize: layout.fluidXs }]}
                              numberOfLines={1}
                            >
                              {leader.unitCode} · {leader.unitName}
                            </Text>
                          </View>
                          <StatusPill
                            label={formatDutyStatusLabel(leader.status)}
                            tone={statusTone(leader.status)}
                            surface="light"
                          />
                        </View>

                        <View style={styles.leaderStatsStrip}>
                          <View style={styles.leaderStatCell}>
                            <Text style={[styles.leaderStatLabel, { fontSize: layout.fluidXs }]}>
                              Response Speed
                            </Text>
                            <View style={styles.leaderStatValueRow}>
                              <Gauge size={12} color={COLORS.surfaceHigh} />
                              <Text style={[styles.leaderStatValue, { fontSize: layout.fluidXs }]}>
                                {leader.avgResponseTime}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.leaderStatCell}>
                            <Text style={[styles.leaderStatLabel, { fontSize: layout.fluidXs }]}>
                              Success Rate
                            </Text>
                            <View style={styles.leaderStatValueRow}>
                              <TrendingUp size={12} color={COLORS.successDark} />
                              <Text
                                style={[
                                  styles.leaderStatValue,
                                  styles.leaderStatSuccess,
                                  { fontSize: layout.fluidXs },
                                ]}
                              >
                                {leader.missionSuccessRate.toFixed(1)}%
                              </Text>
                            </View>
                          </View>
                          <View style={styles.leaderStatCell}>
                            <Text style={[styles.leaderStatLabel, { fontSize: layout.fluidXs }]}>
                              Resolved
                            </Text>
                            <Text style={[styles.leaderStatValue, { fontSize: layout.fluidXs }]}>
                              {leader.resolvedMissions}
                            </Text>
                          </View>
                          <View style={styles.leaderStatCell}>
                            <Text style={[styles.leaderStatLabel, { fontSize: layout.fluidXs }]}>
                              Status
                            </Text>
                            <Text style={[styles.leaderStatValue, { fontSize: layout.fluidXs }]}>
                              {formatDutyStatusLabel(leader.status)}
                            </Text>
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </ClayCard>

            {/* Duty Units Section */}
            <View style={styles.sectionBlock}>
              <View style={styles.rosterToolbarRow}>
                <Text style={[styles.sectionHeading, { fontSize: layout.fluidSm }]}>
                  {agencyMeta.rosterLabel} ({filteredUnits.length})
                </Text>

                <View style={styles.viewToggleGroup}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: rosterViewMode === 'card' }}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setRosterViewMode('card');
                    }}
                    style={({ pressed }) => [
                      styles.viewToggleBtn,
                      rosterViewMode === 'card' && styles.viewToggleBtnActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <LayoutGrid
                      size={14}
                      color={rosterViewMode === 'card' ? COLORS.ivoryCard : COLORS.surfaceHigh}
                    />
                    <Text
                      style={[
                        styles.viewToggleText,
                        { fontSize: layout.fluidXs },
                        rosterViewMode === 'card' && styles.viewToggleTextActive,
                      ]}
                    >
                      Card
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: rosterViewMode === 'table' }}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setRosterViewMode('table');
                    }}
                    style={({ pressed }) => [
                      styles.viewToggleBtn,
                      rosterViewMode === 'table' && styles.viewToggleBtnActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Table2
                      size={14}
                      color={rosterViewMode === 'table' ? COLORS.ivoryCard : COLORS.surfaceHigh}
                    />
                    <Text
                      style={[
                        styles.viewToggleText,
                        { fontSize: layout.fluidXs },
                        rosterViewMode === 'table' && styles.viewToggleTextActive,
                      ]}
                    >
                      Table
                    </Text>
                  </Pressable>
                </View>
              </View>

              {filteredUnits.length === 0 ? (
                <ClayCard style={styles.emptyCard}>
                  <Text style={[styles.emptyText, { fontSize: layout.fluidSm }]}>
                    No matching duty units
                  </Text>
                </ClayCard>
              ) : rosterViewMode === 'table' ? (
                <ClayCard variant="ivory" style={styles.rosterTableCard}>
                  <ScrollView horizontal showsHorizontalScrollIndicator>
                    <View style={styles.rosterTableWrap}>
                      <View style={styles.rosterTableHeader}>
                        <Text style={[styles.rosterTh, styles.colUnit, { fontSize: layout.fluidXs }]}>
                          UNIT CODE
                        </Text>
                        <Text style={[styles.rosterTh, styles.colCommander, { fontSize: layout.fluidXs }]}>
                          COMMANDER
                        </Text>
                        <Text style={[styles.rosterTh, styles.colCrew, { fontSize: layout.fluidXs }]}>
                          CREW
                        </Text>
                        <Text style={[styles.rosterTh, styles.colStatus, { fontSize: layout.fluidXs }]}>
                          STATUS
                        </Text>
                        <Text style={[styles.rosterTh, styles.colSpeed, { fontSize: layout.fluidXs }]}>
                          SPEED / RATE
                        </Text>
                        <Text style={[styles.rosterTh, styles.colShift, { fontSize: layout.fluidXs }]}>
                          SHIFT
                        </Text>
                        <Text style={[styles.rosterTh, styles.colAction, { fontSize: layout.fluidXs }]}>
                          ACTION
                        </Text>
                      </View>
                      {filteredUnits.map((unit) => (
                        <View key={unit.id} style={styles.rosterTableRow}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Inspect unit ${unit.unitCode}`}
                            onPress={() => setInspectedUnitId(unit.id)}
                            style={({ pressed }) => [styles.rosterRowPressArea, pressed && styles.pressed]}
                          >
                            <View style={[styles.rosterTd, styles.colUnit]}>
                              <Text style={[styles.rosterCodeText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                                {unit.unitCode}
                              </Text>
                              <Text style={[styles.rosterSubText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                                {unit.unitName}
                              </Text>
                            </View>
                            <View style={[styles.rosterTd, styles.colCommander]}>
                              <Text style={[styles.rosterMainText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                                {unit.commanderName}
                              </Text>
                              <Text style={[styles.rosterSubText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                                {`Tier ${unit.hierarchyTier}`}
                              </Text>
                            </View>
                            <View style={[styles.rosterTd, styles.colCrew]}>
                              <Text style={[styles.rosterMainText, { fontSize: layout.fluidXs }]}>
                                {unit.activePersonnelCount}
                              </Text>
                            </View>
                            <View style={[styles.rosterTd, styles.colStatus]}>
                              <StatusPill
                                label={formatDutyStatusLabel(unit.status)}
                                tone={statusTone(unit.status)}
                                surface="light"
                              />
                            </View>
                            <View style={[styles.rosterTd, styles.colSpeed]}>
                              <Text style={[styles.rosterCodeText, { fontSize: layout.fluidXs }]}>
                                {unit.avgResponseTime}
                              </Text>
                              <Text style={[styles.rosterSuccessText, { fontSize: layout.fluidXs }]}>
                                {unit.missionSuccessRate.toFixed(1)}%
                              </Text>
                            </View>
                            <View style={[styles.rosterTd, styles.colShift]}>
                              <Text style={[styles.rosterSubText, { fontSize: layout.fluidXs }]} numberOfLines={2}>
                                {unit.shiftSchedule || 'Unscheduled'}
                              </Text>
                            </View>
                          </Pressable>
                          <View style={[styles.rosterTd, styles.colAction]}>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => setInspectedUnitId(unit.id)}
                              style={({ pressed }) => [styles.tableInspectBtn, pressed && styles.pressed]}
                            >
                              <Eye size={13} color={COLORS.ivoryCard} />
                              <Text style={[styles.tableInspectText, { fontSize: layout.fluidXs }]}>
                                Inspect
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                </ClayCard>
              ) : (
                filteredUnits.map((unit) => {
                  const isOwnAgency = unit.resolvedAgency === myAgency;
                  const busy = updatingUnitId === unit.id;
                  return (
                    <ClayCard key={unit.id} style={styles.unitCard}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Inspect unit ${unit.unitCode}`}
                        onPress={() => setInspectedUnitId(unit.id)}
                        style={({ pressed }) => [styles.unitInspectArea, pressed && styles.pressed]}
                      >
                        <View style={styles.unitTopRow}>
                          <View style={styles.unitIdentity}>
                            {renderAgencyIcon(unit.agency)}
                            <Text style={[styles.unitCode, { fontSize: layout.fluidTitle }]}>
                              {unit.unitCode}
                            </Text>
                            <View style={styles.tierInlineBadge}>
                              <Text style={[styles.tierInlineText, { fontSize: layout.fluidXs }]}>
                                T{unit.hierarchyTier}
                              </Text>
                            </View>
                          </View>
                          <StatusPill
                            label={formatDutyStatusLabel(unit.status)}
                            tone={statusTone(unit.status)}
                            surface="light"
                          />
                        </View>
                        <Text style={[styles.unitName, { fontSize: layout.fluidBase }]}>
                          {unit.unitName}
                        </Text>
                        <Text style={[styles.unitMeta, { fontSize: layout.fluidXs }]}>
                          Commander: {unit.commanderName} | Crew: {unit.activePersonnelCount}
                        </Text>
                        <View style={styles.scheduleRow}>
                          <Clock size={13} color={COLORS.ivorySubtleInk} />
                          <Text style={[styles.unitMeta, { fontSize: layout.fluidXs }]}>
                            {`${unit.shiftSchedule} • Tap to inspect`}
                          </Text>
                        </View>
                      </Pressable>

                      {isOwnAgency && (
                        <View
                          style={[
                            styles.unitStatusActions,
                            layout.isCompactPhone && styles.compactColumn,
                          ]}
                        >
                          {(['OnDuty', 'Standby', 'Dispatched'] as const).map((st) => {
                            const active = unit.status === st;
                            return (
                              <Pressable
                                key={st}
                                accessibilityRole="button"
                                disabled={busy}
                                onPress={() => void handleMutateUnitStatus(unit, st)}
                                style={({ pressed }) => [
                                  styles.miniStatusBtn,
                                  layout.isCompactPhone && styles.compactFullWidth,
                                  active && styles.miniStatusBtnActive,
                                  pressed && styles.pressed,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.miniStatusText,
                                    { fontSize: layout.fluidXs },
                                    active && styles.miniStatusTextActive,
                                  ]}
                                >
                                  {formatDutyStatusLabel(st)}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      )}
                    </ClayCard>
                  );
                })
              )}
            </View>

            {/* Colleagues Directory */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Users size={15} color={COLORS.primary} />
                <Text style={[styles.sectionHeading, { fontSize: layout.fluidSm }]}>
                  UNIT COLLEAGUES ({filteredColleagues.length})
                </Text>
              </View>

              {filteredColleagues.length === 0 ? (
                <ClayCard style={styles.emptyCard}>
                  <Text style={[styles.emptyText, { fontSize: layout.fluidSm }]}>
                    {`No ${myAgency} colleagues listed`}
                  </Text>
                </ClayCard>
              ) : (
                filteredColleagues.map((col) => (
                  <View
                    key={col.id}
                    style={[
                      styles.colleagueRow,
                      layout.isCompactPhone && styles.compactColumnStart,
                    ]}
                  >
                    <View
                      style={[
                        styles.colleagueInfo,
                        layout.isCompactPhone && styles.compactFullWidth,
                      ]}
                    >
                      <Text style={[styles.colleagueName, { fontSize: layout.fluidBase }]}>
                        {col.displayName || col.fullName}
                      </Text>
                      <Text style={[styles.colleagueMeta, { fontSize: layout.fluidXs }]}>
                        {col.rankOrTitle || 'Field Responder'} | ID:{' '}
                        {col.employeeOrResidentId || 'N/A'}
                      </Text>
                    </View>
                    <View style={styles.unitTag}>
                      <Text style={[styles.unitTagText, { fontSize: layout.fluidXs }]}>
                        {col.unit}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>

            {/* PNP Blotter Ledger (PNP Only) */}
            {myAgency === 'PNP' && (
              <View style={styles.sectionBlock}>
                <View style={styles.blotterHeaderRow}>
                  <View style={styles.sectionHeaderRow}>
                    <FileText size={15} color={COLORS.agencyPnpLight} />
                    <Text style={[styles.sectionHeading, { fontSize: layout.fluidSm }]}>
                      PNP SEALED BLOTTERS ({blotters.length})
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setBlotterModalOpen(true)}
                    style={({ pressed }) => [styles.newBlotterBtn, pressed && styles.pressed]}
                  >
                    <Shield size={14} color={COLORS.ivoryCard} />
                    <Text style={[styles.newBlotterText, { fontSize: layout.fluidXs }]}>
                      File Blotter
                    </Text>
                  </Pressable>
                </View>

                {blotters.length === 0 ? (
                  <ClayCard style={styles.emptyCard}>
                    <Text style={[styles.emptyText, { fontSize: layout.fluidSm }]}>
                      No sealed blotters yet
                    </Text>
                  </ClayCard>
                ) : (
                  blotters.map((b) => (
                    <Pressable
                      key={b.id}
                      accessibilityRole="button"
                      accessibilityLabel={`View sealed blotter ${b.blotterNumber}`}
                      onPress={() => setSelectedBlotter(b)}
                      style={({ pressed }) => [pressed && styles.pressed]}
                    >
                      <ClayCard style={styles.blotterCard}>
                        <View style={styles.blotterTop}>
                          <Text style={[styles.blotterNum, { fontSize: layout.fluidSm }]}>
                            {b.blotterNumber}
                          </Text>
                          <View style={styles.blotterBadges}>
                            {b.isSuspectEscaping && (
                              <View style={styles.escapingPill}>
                                <AlertTriangle size={11} color={COLORS.ivoryCard} />
                                <Text style={[styles.escapingPillText, { fontSize: layout.fluidXs }]}>
                                  PURSUIT
                                </Text>
                              </View>
                            )}
                            <View style={styles.sealPill}>
                              <Lock size={12} color={COLORS.agencyPnp} />
                              <Text style={[styles.sealPillText, { fontSize: layout.fluidXs }]}>
                                SEALED
                              </Text>
                            </View>
                          </View>
                        </View>
                        <Text style={[styles.blotterClass, { fontSize: layout.fluidBase }]}>
                          {b.incidentClassification}
                        </Text>
                        <Text style={[styles.blotterMeta, { fontSize: layout.fluidXs }]}>
                          Complainant: {b.complainantName} | {b.incidentLocation}
                        </Text>
                        <Text
                          style={[styles.sealHash, { fontSize: layout.fluidXs }]}
                          numberOfLines={1}
                        >
                          SHA-256: {b.cryptographicSeal}
                        </Text>
                      </ClayCard>
                    </Pressable>
                  ))
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Unit Inspection Modal */}
      <Modal
        visible={Boolean(inspectedUnit)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setInspectedUnitId(null)}
      >
        {inspectedUnit && (
          <View style={styles.modalRoot}>
            <View style={[styles.modalHeader, { paddingHorizontal: layout.fluidPad }]}>
              <View style={styles.modalHeaderText}>
                <Text style={[styles.modalEyebrow, { fontSize: layout.fluidXs }]}>
                  UNIT TELEMETRY INSPECTION
                </Text>
                <Text style={[styles.modalTitle, { fontSize: layout.fluidTitle }]} numberOfLines={1}>
                  {inspectedUnit.unitCode} — {inspectedUnit.unitName}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close unit inspection modal"
                onPress={() => setInspectedUnitId(null)}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              >
                <X size={18} color={COLORS.textOnDark} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={[
                styles.scrollContent,
                buildFluidContainerStyle(layout),
                { paddingBottom: SPACING.xl },
              ]}
            >
              <ClayCard style={styles.ivoryCard}>
                <View style={styles.unitTopRow}>
                  <View style={styles.unitIdentity}>
                    {renderAgencyIcon(inspectedUnit.agency)}
                    <Text style={[styles.unitCode, { fontSize: layout.fluidTitle }]}>
                      {inspectedUnit.commanderName}
                    </Text>
                  </View>
                  <StatusPill
                    label={formatDutyStatusLabel(inspectedUnit.status)}
                    tone={statusTone(inspectedUnit.status)}
                    surface="light"
                  />
                </View>
                <Text style={[styles.unitMeta, { fontSize: layout.fluidSm }]}>
                  Agency: {inspectedUnit.resolvedAgency} | Command Tier {inspectedUnit.hierarchyTier}
                </Text>

                <View style={styles.inspectGrid}>
                  <View style={styles.inspectStatBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      RESPONSE SPEED
                    </Text>
                    <Text style={[styles.inspectStatValue, { fontSize: layout.fluidTitle }]}>
                      {inspectedUnit.avgResponseTime}
                    </Text>
                  </View>
                  <View style={styles.inspectStatBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      SUCCESS RATE
                    </Text>
                    <Text style={[styles.inspectStatValue, { fontSize: layout.fluidTitle }]}>
                      {inspectedUnit.missionSuccessRate.toFixed(1)}%
                    </Text>
                  </View>
                </View>

                <View style={styles.inspectGrid}>
                  <View style={styles.inspectStatBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      CREW COUNT
                    </Text>
                    <Text style={[styles.inspectStatValue, { fontSize: layout.fluidTitle }]}>
                      {inspectedUnit.activePersonnelCount}
                    </Text>
                  </View>
                  <View style={styles.inspectStatBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      RESOLVED / ACTIVE
                    </Text>
                    <Text style={[styles.inspectStatValue, { fontSize: layout.fluidTitle }]}>
                      {inspectedUnit.resolvedMissions} / {inspectedUnit.activeDispatches}
                    </Text>
                  </View>
                </View>

                <View style={styles.inspectDetailBox}>
                  <View style={styles.inspectDetailRow}>
                    <Clock size={14} color={COLORS.surfaceHigh} />
                    <Text style={[styles.inspectDetailText, { fontSize: layout.fluidSm }]}>
                      Shift: {inspectedUnit.shiftSchedule || 'Unscheduled'}
                    </Text>
                  </View>
                  <View style={styles.inspectDetailRow}>
                    <MapPin size={14} color={COLORS.surfaceHigh} />
                    <Text
                      selectable
                      style={[styles.inspectDetailText, { fontSize: layout.fluidSm }]}
                    >
                      GPS: {inspectedUnit.baseLatitude.toFixed(6)},{' '}
                      {inspectedUnit.baseLongitude.toFixed(6)}
                    </Text>
                  </View>
                  <View style={styles.inspectDetailRow}>
                    <Radio size={14} color={COLORS.surfaceHigh} />
                    <Text style={[styles.inspectDetailText, { fontSize: layout.fluidSm }]}>
                      Radio Channel: {inspectedUnit.radioChannel}
                    </Text>
                  </View>
                </View>

                {inspectedUnit.resolvedAgency === myAgency && (
                  <View style={styles.inspectActionsWrap}>
                    <Text style={[styles.matrixHeading, { fontSize: layout.fluidXs }]}>
                      UPDATE UNIT STATUS
                    </Text>
                    <View
                      style={[
                        styles.unitStatusActions,
                        layout.isCompactPhone && styles.compactColumn,
                      ]}
                    >
                      {(['OnDuty', 'Standby', 'Dispatched', 'OffDuty'] as const).map((st) => {
                        const active = inspectedUnit.status === st;
                        const busy = updatingUnitId === inspectedUnit.id;
                        return (
                          <Pressable
                            key={st}
                            accessibilityRole="button"
                            disabled={busy}
                            onPress={() => void handleMutateUnitStatus(inspectedUnit, st)}
                            style={({ pressed }) => [
                              styles.miniStatusBtn,
                              layout.isCompactPhone && styles.compactFullWidth,
                              active && styles.miniStatusBtnActive,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text
                              style={[
                                styles.miniStatusText,
                                { fontSize: layout.fluidXs },
                                active && styles.miniStatusTextActive,
                              ]}
                            >
                              {st}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}
              </ClayCard>
            </ScrollView>
          </View>
        )}
      </Modal>

      {/* PNP Sealed Blotter Detail Modal */}
      {myAgency === 'PNP' && (
        <Modal
          visible={Boolean(selectedBlotter)}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setSelectedBlotter(null)}
        >
          {selectedBlotter && (
            <View style={styles.modalRoot}>
              <View style={[styles.modalHeader, { paddingHorizontal: layout.fluidPad }]}>
                <View style={styles.modalHeaderText}>
                  <Text style={[styles.modalEyebrow, { fontSize: layout.fluidXs }]}>
                    PNP CRYPTOGRAPHICALLY SEALED BLOTTER
                  </Text>
                  <Text style={[styles.modalTitle, { fontSize: layout.fluidTitle }]} numberOfLines={1}>
                    {selectedBlotter.blotterNumber}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close sealed blotter detail modal"
                  onPress={() => setSelectedBlotter(null)}
                  style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
                >
                  <X size={18} color={COLORS.textOnDark} />
                </Pressable>
              </View>

              <ScrollView
                contentContainerStyle={[
                  styles.scrollContent,
                  buildFluidContainerStyle(layout),
                  { paddingBottom: SPACING.xl },
                ]}
              >
                <ClayCard style={styles.ivoryCard}>
                  <View style={styles.blotterTop}>
                    <Text style={[styles.blotterNum, { fontSize: layout.fluidBase }]}>
                      {selectedBlotter.blotterNumber}
                    </Text>
                    <View style={styles.blotterBadges}>
                      {selectedBlotter.isSuspectEscaping && (
                        <View style={styles.escapingPill}>
                          <AlertTriangle size={12} color={COLORS.ivoryCard} />
                          <Text style={[styles.escapingPillText, { fontSize: layout.fluidXs }]}>
                            SUSPECT ESCAPING
                          </Text>
                        </View>
                      )}
                      <View style={styles.sealPill}>
                        <CheckCircle2 size={12} color={COLORS.agencyPnp} />
                        <Text style={[styles.sealPillText, { fontSize: layout.fluidXs }]}>
                          VERIFIED SEAL
                        </Text>
                      </View>
                    </View>
                  </View>

                  <Text style={[styles.blotterDetailHeading, { fontSize: layout.fluidBase }]}>
                    {selectedBlotter.incidentClassification}
                  </Text>

                  <View style={styles.inspectDetailBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      COMPLAINANT
                    </Text>
                    <Text style={[styles.inspectDetailText, { fontSize: layout.fluidSm }]}>
                      {selectedBlotter.complainantName}
                      {selectedBlotter.complainantContact
                        ? ` · ${selectedBlotter.complainantContact}`
                        : ''}
                    </Text>
                    {selectedBlotter.complainantAddress ? (
                      <Text style={[styles.unitMeta, { fontSize: layout.fluidXs }]}>
                        Address: {selectedBlotter.complainantAddress}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.inspectDetailBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      INCIDENT LOCATION
                    </Text>
                    <Text style={[styles.inspectDetailText, { fontSize: layout.fluidSm }]}>
                      {selectedBlotter.incidentLocation}
                    </Text>
                  </View>

                  <View style={styles.inspectDetailBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      SUSPECT INFORMATION
                    </Text>
                    <Text style={[styles.inspectDetailText, { fontSize: layout.fluidSm }]}>
                      {selectedBlotter.suspectName || 'Unidentified / At Large'}
                    </Text>
                    {selectedBlotter.suspectDescription ? (
                      <Text style={[styles.unitMeta, { fontSize: layout.fluidXs }]}>
                        Description: {selectedBlotter.suspectDescription}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.inspectDetailBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      WITNESSES
                    </Text>
                    <Text style={[styles.inspectDetailText, { fontSize: layout.fluidSm }]}>
                      {selectedBlotter.witnesses || 'None recorded'}
                    </Text>
                  </View>

                  <View style={styles.inspectDetailBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      SWORN NARRATIVE STATEMENT
                    </Text>
                    <Text
                      selectable
                      style={[styles.narrativeText, { fontSize: layout.fluidSm }]}
                    >
                      {selectedBlotter.narrativeStatement}
                    </Text>
                  </View>

                  <View style={styles.inspectDetailBox}>
                    <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                      INVESTIGATING OFFICER & STATION
                    </Text>
                    <Text style={[styles.inspectDetailText, { fontSize: layout.fluidSm }]}>
                      {selectedBlotter.investigatingOfficerName} (Badge:{' '}
                      {selectedBlotter.investigatingOfficerBadge})
                    </Text>
                    <Text style={[styles.unitMeta, { fontSize: layout.fluidXs }]}>
                      {selectedBlotter.station}
                    </Text>
                  </View>

                  <View style={styles.sealFullBox}>
                    <View style={styles.matrixTitleRow}>
                      <Lock size={14} color={COLORS.agencyPnp} />
                      <Text style={[styles.inspectStatLabel, { fontSize: layout.fluidXs }]}>
                        SHA-256 SEAL (HOLD COPY)
                      </Text>
                    </View>
                    <Text
                      selectable
                      style={[styles.sealHashFull, { fontSize: layout.fluidXs }]}
                    >
                      {selectedBlotter.cryptographicSeal}
                    </Text>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleShareBlotterSeal(selectedBlotter)}
                    style={({ pressed }) => [styles.shareSealBtn, pressed && styles.pressed]}
                  >
                    <Share2 size={16} color={COLORS.ivoryCard} />
                    <Text style={[styles.shareSealText, { fontSize: layout.fluidSm }]}>
                      SHARE / EXPORT SEALED RECORD
                    </Text>
                  </Pressable>
                </ClayCard>
              </ScrollView>
            </View>
          )}
        </Modal>
      )}

      {myAgency === 'PNP' && (
        <PoliceBlotterModal
          isOpen={blotterModalOpen}
          onClose={() => setBlotterModalOpen(false)}
          defaultOfficerName={session?.fullName || 'PNP Duty Officer'}
          defaultOfficerBadge={session?.employeeOrResidentId || 'PNP-KAT-01'}
          onSubmitBlotter={filePoliceBlotterAction}
          onSuccess={(created) => {
            showToast(`Blotter ${created.blotterNumber} sealed.`, 'success');
            void loadRosterData(true);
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
  controlsBlock: {
    gap: SPACING.sm,
  },
  scopeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  compactColumn: {
    flexDirection: 'column',
  },
  compactColumnStart: {
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  compactFullWidth: {
    flex: 0,
    width: '100%',
  },
  scopeChip: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceContainer,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xs,
  },
  scopeChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  scopeText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  scopeTextActive: {
    color: COLORS.onPrimary,
  },
  searchBar: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    gap: SPACING.xs,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.ivoryInk,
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
  sectionBlock: {
    gap: SPACING.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    color: COLORS.textMutedOnDark,
  },
  emptyCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.ivorySubtleInk,
  },
  unitCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 6,
  },
  unitTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  unitIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  unitCode: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.ivoryInk,
    flexShrink: 1,
  },
  unitName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  unitMeta: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  unitStatusActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: 6,
  },
  miniStatusBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xs,
  },
  miniStatusBtnActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  miniStatusText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  miniStatusTextActive: {
    color: COLORS.ivoryCard,
  },
  colleagueRow: {
    minHeight: TOUCH_MIN + 14,
    backgroundColor: COLORS.surfaceContainer,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    padding: SPACING.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  colleagueInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  colleagueName: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  colleagueMeta: {
    fontSize: 12,
    color: COLORS.textMutedOnDark,
  },
  unitTag: {
    backgroundColor: COLORS.surfaceHigh,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.sm,
  },
  unitTagText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  blotterHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  newBlotterBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newBlotterText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  blotterCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.agencyPnp,
  },
  blotterTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  blotterNum: {
    fontSize: 13,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.agencyPnp,
    flexShrink: 1,
  },
  sealPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.ivoryWell,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  sealPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.agencyPnp,
  },
  blotterClass: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  blotterMeta: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  sealHash: {
    fontSize: 12,
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
  },
  ivoryCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  matrixHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  matrixTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  matrixHeading: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.6,
  },
  matrixSummary: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivorySubtleInk,
  },
  heatmapStack: {
    gap: SPACING.xs,
  },
  heatRow: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    justifyContent: 'center',
    gap: 6,
  },
  heatRowActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  heatRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  heatLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heatDot: {
    width: 8,
    height: 8,
    borderRadius: RADII.full,
  },
  heatLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  heatLabelActive: {
    color: COLORS.ivoryCard,
  },
  heatCount: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.ivorySubtleInk,
  },
  heatTrack: {
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryBeige,
    overflow: 'hidden',
  },
  heatTrackActive: {
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  heatFill: {
    height: '100%',
    borderRadius: RADII.full,
  },
  clearFilterPill: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearFilterText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  tierGrid: {
    gap: SPACING.xs,
  },
  tierChipCard: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
    gap: 3,
  },
  tierChipCardActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  tierTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  tierLeftPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  tierProgressBox: {
    marginTop: 4,
    padding: 8,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    gap: 4,
  },
  tierProgressBoxActive: {
    backgroundColor: COLORS.surfaceContainer,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  tierProgressLabels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  tierProgressText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  tierReadyText: {
    color: COLORS.successDark,
  },
  rosterToolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  viewToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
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
  rosterTableCard: {
    padding: 0,
    overflow: 'hidden',
  },
  rosterTableWrap: {
    minWidth: 680,
  },
  rosterTableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
  rosterTh: {
    fontWeight: '900',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.4,
    paddingHorizontal: 6,
  },
  rosterTableRow: {
    minHeight: TOUCH_MIN + 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryCream,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
  },
  rosterRowPressArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rosterTd: {
    paddingHorizontal: 6,
    justifyContent: 'center',
    gap: 2,
  },
  colUnit: {
    width: 118,
  },
  colCommander: {
    width: 140,
  },
  colCrew: {
    width: 56,
    alignItems: 'center',
  },
  colStatus: {
    width: 122,
  },
  colSpeed: {
    width: 100,
  },
  colShift: {
    width: 120,
  },
  colAction: {
    width: 96,
    alignItems: 'flex-end',
  },
  rosterCodeText: {
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  rosterMainText: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  rosterSubText: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  rosterSuccessText: {
    fontWeight: '800',
    color: COLORS.successDark,
  },
  tableInspectBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tableInspectText: {
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  tierCodePill: {
    backgroundColor: COLORS.surfaceHigh,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  tierCodePillActive: {
    backgroundColor: COLORS.ivoryCard,
  },
  tierCodeText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  tierCodeTextActive: {
    color: COLORS.surfaceHigh,
  },
  tierCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.ivorySubtleInk,
  },
  tierTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  tierSub: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  tierTextActive: {
    color: COLORS.ivoryCard,
  },
  tierSubActive: {
    color: COLORS.onPrimaryContainer,
  },
  leaderboardList: {
    gap: SPACING.xs,
  },
  leaderRowCard: {
    minHeight: TOUCH_MIN + 8,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
    gap: 6,
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  leaderStatsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.ivoryBeige,
  },
  leaderStatCell: {
    flex: 1,
    minWidth: 72,
    gap: 1,
  },
  leaderStatLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  leaderStatValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  leaderStatValue: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  leaderStatSuccess: {
    color: COLORS.successDark,
  },
  agencyBannerTop: {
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
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  activeUnitsCount: {
    fontWeight: '800',
    color: COLORS.ivorySubtleInk,
  },
  agencyBannerTitle: {
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  agencyBannerSub: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  rankBadge: {
    minWidth: 34,
    height: 34,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeTop: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.surfaceHigh,
  },
  rankBadgeText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.ivoryInk,
    fontFamily: 'monospace',
  },
  rankBadgeTextTop: {
    color: COLORS.ivoryCard,
  },
  leaderInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  leaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  leaderName: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  leaderMeta: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  unitInspectArea: {
    minHeight: TOUCH_MIN,
    gap: 5,
  },
  tierInlineBadge: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  tierInlineText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  blotterBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  escapingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.errorContainer,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  escapingPillText: {
    fontSize: 11,
    fontWeight: '900',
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
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.md,
    backgroundColor: COLORS.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceHighest,
    gap: SPACING.sm,
  },
  modalHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  modalEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
    letterSpacing: 1,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.textOnDark,
  },
  inspectGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  inspectStatBox: {
    flex: 1,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
    gap: 2,
  },
  inspectStatLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.ivorySubtleInk,
    letterSpacing: 0.4,
  },
  inspectStatValue: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  inspectDetailBox: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
    gap: 4,
  },
  inspectDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inspectDetailText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  inspectActionsWrap: {
    gap: SPACING.xs,
    marginTop: 4,
  },
  blotterDetailHeading: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  narrativeText: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.ivoryInk,
  },
  sealFullBox: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.agencyPnp,
    padding: SPACING.sm,
    gap: 6,
  },
  sealHashFull: {
    fontSize: 12,
    fontFamily: 'monospace',
    fontWeight: '700',
    color: COLORS.agencyPnp,
  },
  shareSealBtn: {
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
  },
  shareSealText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  pressed: {
    opacity: 0.8,
  },
});

export default ResponderDutyRosterScreen;
