// [Layer: App/Responder]
// dispatches.tsx -- Unit Dispatches Feed mimicking Web UnitIncidentsFeed.tsx across RHU, PNP, and BFP.
// Features agency scoping, filter tabs, sort selector, Card/Table view, 40-slot evidence upload,
// Mark Responded, PNP Blotter, Close/Evidence workflow, and global PaginationBar (10,20,30,60,100).
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
  AlertTriangle,
  Ambulance,
  ArrowUpDown,
  Camera,
  CheckCircle2,
  ClipboardList,
  Crosshair,
  Eye,
  FileCheck2,
  Flame,
  LayoutGrid,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Table2,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import { ClayCard } from '@/Shared/ClayCard';
import { StatusPill, type StatusPillTone } from '@/Shared/StatusPill';
import { PaginationBar } from '@/Shared/PaginationBar';
import { ClosureEvidenceModal } from '@/Features/Tactical/Components/ClosureEvidenceModal';
import { PoliceBlotterModal } from '@/Features/Tactical/Components/PoliceBlotterModal';
import {
  AntiSpoofIncidentCamera,
  type AntiSpoofIncidentCaptureResult,
} from '@/Shared/Vision/AntiSpoofIncidentCamera';
import { useSession } from '@/Hooks/useSession';
import { useResponderActions } from '@/Features/Responder/Hooks/useResponderActions';
import { usePagination } from '@/Hooks/usePagination';
import { useToasts } from '@/Hooks/useToasts';
import {
  getAgencyReports,
  getReportEvidences,
  uploadReportEvidence,
  type ReportEvidenceItem,
} from '@/Endpoints/reportsApi';
import {
  getDispatchRequests,
  updateDispatchRequestStatus,
} from '@/Features/Responder/Endpoints/responderOpsApi';
import {
  classifyDispatchAgency,
  isActiveDispatchRecord,
  isTerminalDispatchStatus,
} from '@/Libs/Domain/dispatchStateHelpers';
import {
  isIncidentVisibleToViewer,
  resolvePointerCategory,
} from '@/Libs/Domain/radarPointerCategories';
import { resolveDisplayLocationLabel } from '@/Libs/Domain/addressResolver';
import { encodePlusCode } from '@/Libs/Domain/plusCode';
import { PAGE_SIZE_OPTIONS, sortItemsDescendingByDate, toTimestampMs } from '@/Libs/Domain/pagination';
import {
  getReportStatusProgression,
  isTerminalReportRecord,
  resolveIncidentSeverityTone,
  resolveNormalizedStatusTone,
} from '@/Libs/Domain/reportStatusProgression';
import {
  openPhoneDialerSafely,
  resolveAgency,
} from '@/Libs/Domain/uiSecurityHelpers';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/LayoutStyles/tokens';
import type { DispatchRequestRecord, ReportItem } from '@/Types/contracts';

type AgencyCode = 'RHU' | 'FIRE' | 'PNP';
type DispatchFilterTab = 'ALL' | 'CRITICAL' | 'ACTIVE' | 'IN_PROGRESS' | 'RESOLVED';
type DispatchSortMode = 'NEWEST_FIRST' | 'CRITICAL_FIRST' | 'OLDEST_FIRST' | 'STATUS_ORDER';
type DispatchViewMode = 'card' | 'table';

const MAX_EVIDENCE_SLOTS = 40;

const FILTER_TABS: readonly { key: DispatchFilterTab; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'CRITICAL', label: 'Critical' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'IN_PROGRESS', label: 'Working' },
  { key: 'RESOLVED', label: 'Done' },
];

const SORT_OPTIONS: readonly { key: DispatchSortMode; label: string }[] = [
  { key: 'NEWEST_FIRST', label: 'Newest' },
  { key: 'CRITICAL_FIRST', label: 'Critical' },
  { key: 'OLDEST_FIRST', label: 'Oldest' },
  { key: 'STATUS_ORDER', label: 'Status' },
];

const AGENCY_LABELS: Record<AgencyCode, { header: string; sub: string; badge: string }> = {
  RHU: { header: 'RHU DISPATCHES', sub: 'Medical EMS Feed', badge: 'RHU MEDIC' },
  FIRE: { header: 'BFP DISPATCHES', sub: 'Fire & Rescue Feed', badge: 'BFP FIRE' },
  PNP: { header: 'PNP DISPATCHES', sub: 'Police Response Feed', badge: 'PNP POLICE' },
};

const getSeverityRank = (sev?: string | null): number => {
  const s = (sev || '').trim().toLowerCase();
  if (s === 'critical') return 0;
  if (s === 'high') return 1;
  if (s === 'medium') return 2;
  return 3;
};

const getStatusOrderRank = (inc: ReportItem): number => {
  if (isTerminalReportRecord(inc)) return 4;
  const prog = getReportStatusProgression(inc);
  if (prog.isWorkingProgress) return 2;
  if (prog.isDispatched) return 1;
  return 0;
};

export const ResponderDispatchesScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const { session } = useSession();
  const { showToast } = useToasts();
  const {
    loadUnitColleagues,
    submitClosureEvidenceAction,
    filePoliceBlotterAction,
  } = useResponderActions();

  const agency = resolveAgency(session?.unit);
  const agencyInfo = AGENCY_LABELS[agency];

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [dispatchRequests, setDispatchRequests] = useState<DispatchRequestRecord[]>([]);
  const [evidenceCountMap, setEvidenceCountMap] = useState<Record<string, number>>({});
  const [filterTab, setFilterTab] = useState<DispatchFilterTab>('ALL');
  const [sortMode, setSortMode] = useState<DispatchSortMode>('NEWEST_FIRST');
  const [viewMode, setViewMode] = useState<DispatchViewMode>('card');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [busyDispatchId, setBusyDispatchId] = useState<string | null>(null);

  const [evidenceTarget, setEvidenceTarget] = useState<ReportItem | null>(null);
  const [isUploadingEvidence, setIsUploadingEvidence] = useState<boolean>(false);
  const [closureTarget, setClosureTarget] = useState<ReportItem | null>(null);
  const [blotterOpen, setBlotterOpen] = useState<boolean>(false);
  const [blotterTarget, setBlotterTarget] = useState<ReportItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<ReportItem | null>(null);
  const [detailEvidences, setDetailEvidences] = useState<ReportEvidenceItem[]>([]);

  const loadDispatchesData = useCallback(
    async (quiet = false): Promise<void> => {
      if (!quiet) setIsLoading(true);
      try {
        const [reportsRes, dispatchRes] = await Promise.allSettled([
          getAgencyReports(agency),
          getDispatchRequests(),
        ]);

        const nextReports =
          reportsRes.status === 'fulfilled' && Array.isArray(reportsRes.value)
            ? reportsRes.value
            : [];
        const nextDispatches =
          dispatchRes.status === 'fulfilled' && Array.isArray(dispatchRes.value)
            ? dispatchRes.value
            : [];

        setReports(sortItemsDescendingByDate(nextReports, (r) => r.createdAt));
        setDispatchRequests(nextDispatches);

        if (reportsRes.status === 'rejected' && dispatchRes.status === 'rejected') {
          showToast('Unable to load agency dispatches.', 'error');
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [agency, showToast]
  );

  useEffect(() => {
    void loadDispatchesData();
  }, [loadDispatchesData]);

  const scopedReports = useMemo<ReportItem[]>(() => {
    return reports.filter((r) =>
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
          allocatedUnitCode: r.allocatedUnitCode,
          dispatchedUnits: r.dispatchedUnits,
        },
        agency
      )
    );
  }, [reports, agency]);

  const agencyActiveOrders = useMemo<DispatchRequestRecord[]>(() => {
    return dispatchRequests.filter(
      (d) =>
        !isTerminalDispatchStatus(d.status) &&
        isActiveDispatchRecord(d) &&
        classifyDispatchAgency(d) === agency
    );
  }, [dispatchRequests, agency]);

  const findActiveDispatchForIncident = useCallback(
    (inc: ReportItem): DispatchRequestRecord | null =>
      agencyActiveOrders.find(
        (d) =>
          d.incidentId === inc.id ||
          (Boolean(inc.referenceCode) && d.requestCode === inc.referenceCode)
      ) ?? null,
    [agencyActiveOrders]
  );

  const filteredAndSorted = useMemo<ReportItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = scopedReports.filter((inc) => {
      const prog = getReportStatusProgression(inc);
      const terminal = isTerminalReportRecord(inc);
      const working = prog.isWorkingProgress;
      if (filterTab === 'CRITICAL') {
        if (terminal || (inc.severity || '').trim().toLowerCase() !== 'critical') return false;
      } else if (filterTab === 'ACTIVE') {
        if (terminal) return false;
      } else if (filterTab === 'IN_PROGRESS') {
        if (terminal || !working) return false;
      } else if (filterTab === 'RESOLVED') {
        if (!terminal) return false;
      }

      if (q.length > 0) {
        const hay = `${inc.referenceCode} ${inc.title} ${inc.locationLabel} ${inc.category} ${inc.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'OLDEST_FIRST') {
        return toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt);
      }
      if (sortMode === 'CRITICAL_FIRST') {
        const sevDiff = getSeverityRank(a.severity) - getSeverityRank(b.severity);
        if (sevDiff !== 0) return sevDiff;
        return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (sortMode === 'STATUS_ORDER') {
        const statusDiff = getStatusOrderRank(a) - getStatusOrderRank(b);
        if (statusDiff !== 0) return statusDiff;
        return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
    });
  }, [scopedReports, filterTab, searchQuery, sortMode]);

  const pagination = usePagination(filteredAndSorted, {
    initialPage: 1,
    initialPageSize: 10,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
  });

  const handleOpenDetail = async (inc: ReportItem): Promise<void> => {
    setDetailTarget(inc);
    setDetailEvidences([]);
    try {
      const list = await getReportEvidences(inc.id);
      const safeList = Array.isArray(list) ? list : [];
      setDetailEvidences(safeList);
      setEvidenceCountMap((prev) => ({ ...prev, [inc.id]: safeList.length }));
    } catch {
      setDetailEvidences([]);
    }
  };

  const handleMarkResponded = async (order: DispatchRequestRecord): Promise<void> => {
    if (busyDispatchId) return;
    setBusyDispatchId(order.id);
    try {
      await updateDispatchRequestStatus(order.id, 'RESPONDED');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(`Marked ${order.requestCode} as Responded.`, 'success');
      await loadDispatchesData(true);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to mark responded.', 'error');
    } finally {
      setBusyDispatchId(null);
    }
  };

  const handleEvidenceCaptured = async (capture: AntiSpoofIncidentCaptureResult): Promise<void> => {
    const target = evidenceTarget;
    setEvidenceTarget(null);
    if (!target) return;
    setIsUploadingEvidence(true);
    try {
      await uploadReportEvidence(
        target.id,
        capture.dataUrl,
        `${agency} field evidence (${target.referenceCode})`
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setEvidenceCountMap((prev) => ({
        ...prev,
        [target.id]: Math.min(MAX_EVIDENCE_SLOTS, (prev[target.id] ?? 0) + 1),
      }));
      showToast(`Evidence uploaded for ${target.referenceCode}.`, 'success');
      await loadDispatchesData(true);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Evidence upload failed.', 'error');
    } finally {
      setIsUploadingEvidence(false);
    }
  };

  const renderAgencyBadgeIcon = (): React.ReactElement => {
    if (agency === 'FIRE') return <Flame size={14} color={COLORS.cherry} />;
    if (agency === 'PNP') return <Shield size={14} color={COLORS.cherry} />;
    return <Ambulance size={14} color={COLORS.cherry} />;
  };

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title={agencyInfo.header}
        subtitle={agencyInfo.sub}
        rightElement={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh dispatches"
            onPress={() => {
              setIsRefreshing(true);
              void loadDispatchesData(true);
            }}
            style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed]}
          >
            <RefreshCw size={18} color={COLORS.textOnDark} />
          </Pressable>
        }
      />

      <ScrollView
        contentContainerStyle={[
          buildFluidContainerStyle(layout),
          { paddingBottom: SPACING.xl + 88, gap: layout.fluidGap },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              void loadDispatchesData(true);
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        <ClayCard variant="ivory" style={styles.toolbarCard}>
          <View style={styles.toolbarTopRow}>
            <View style={styles.agencyTitleWrap}>
              <ClipboardList size={18} color={COLORS.cherry} />
              <Text style={[styles.sectionTitle, { fontSize: layout.fluidTitle }]}>
                UNIT DISPATCHES ({filteredAndSorted.length})
              </Text>
            </View>
            <View style={styles.viewToggleRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setViewMode('card')}
                style={({ pressed }) => [
                  styles.viewBtn,
                  viewMode === 'card' && styles.viewBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <LayoutGrid size={14} color={viewMode === 'card' ? COLORS.ivoryCard : COLORS.cherry} />
                <Text style={[styles.viewBtnText, viewMode === 'card' && styles.viewBtnTextActive]}>
                  Card
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setViewMode('table')}
                style={({ pressed }) => [
                  styles.viewBtn,
                  viewMode === 'table' && styles.viewBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <Table2 size={14} color={viewMode === 'table' ? COLORS.ivoryCard : COLORS.cherry} />
                <Text style={[styles.viewBtnText, viewMode === 'table' && styles.viewBtnTextActive]}>
                  Table
                </Text>
              </Pressable>
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {FILTER_TABS.map((tab) => {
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
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.searchRow}>
            <Search size={16} color={COLORS.ivorySubtleInk} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search code, title, sector..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              style={[styles.searchInput, { fontSize: layout.fluidSm }]}
            />
            {searchQuery.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setSearchQuery('')}
                style={({ pressed }) => [styles.clearSearchBtn, pressed && styles.pressed]}
              >
                <X size={15} color={COLORS.cherry} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            <View style={styles.sortBadge}>
              <ArrowUpDown size={13} color={COLORS.cherry} />
              <Text style={styles.sortBadgeText}>Sort:</Text>
            </View>
            {SORT_OPTIONS.map((opt) => {
              const active = sortMode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  accessibilityRole="button"
                  onPress={() => setSortMode(opt.key)}
                  style={({ pressed }) => [
                    styles.sortChip,
                    active && styles.sortChipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.sortChipText, active && styles.sortChipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </ClayCard>

        {isLoading ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loaderText}>Syncing unit dispatches...</Text>
          </View>
        ) : pagination.paginatedItems.length === 0 ? (
          <ClayCard variant="ivory" style={styles.emptyCard}>
            <Crosshair size={26} color={COLORS.cherry} />
            <Text style={styles.emptyTitle}>No matching dispatches</Text>
            <Text style={styles.emptySub}>Pull down to refresh feed</Text>
          </ClayCard>
        ) : viewMode === 'table' ? (
          <ClayCard variant="ivory" style={styles.tableCard}>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={styles.tableInner}>
                <View style={styles.tableHeadRow}>
                  <Text style={[styles.tableHeadCell, styles.colRef]}>REF</Text>
                  <Text style={[styles.tableHeadCell, styles.colTitle]}>INCIDENT</Text>
                  <Text style={[styles.tableHeadCell, styles.colStatus]}>STATUS</Text>
                  <Text style={[styles.tableHeadCell, styles.colAction]}>ACTIONS</Text>
                </View>
                {pagination.paginatedItems.map((inc, idx) => {
                  const prog = getReportStatusProgression(inc);
                  const activeOrder = findActiveDispatchForIncident(inc);
                  const canClose = !isTerminalReportRecord(inc);
                  return (
                    <View
                      key={inc.id}
                      style={[styles.tableBodyRow, idx % 2 === 1 && styles.tableBodyRowAlt]}
                    >
                      <Pressable
                        onPress={() => void handleOpenDetail(inc)}
                        style={styles.tableRowTap}
                      >
                        <Text style={[styles.tableRef, styles.colRef]} numberOfLines={1}>
                          {inc.referenceCode}
                        </Text>
                        <View style={styles.colTitle}>
                          <Text style={styles.tableTitle} numberOfLines={1}>
                            {inc.title}
                          </Text>
                          <Text style={styles.tableSub} numberOfLines={1}>
                            {resolveDisplayLocationLabel(inc.locationLabel, inc.latitude, inc.longitude)}
                          </Text>
                        </View>
                        <View style={styles.colStatus}>
                          <StatusPill
                            label={prog.pillLabel}
                            tone={resolveNormalizedStatusTone(prog.normalizedStatus)}
                            surface="light"
                          />
                        </View>
                      </Pressable>
                      <View style={[styles.colAction, styles.tableActionsRow]}>
                        {activeOrder && activeOrder.status?.toUpperCase() !== 'RESPONDED' ? (
                          <Pressable
                            onPress={() => void handleMarkResponded(activeOrder)}
                            style={styles.tableBtnSuccess}
                          >
                            <Text style={styles.tableBtnTextLight}>Responded</Text>
                          </Pressable>
                        ) : null}
                        {canClose ? (
                          <Pressable
                            onPress={() => setClosureTarget(inc)}
                            style={styles.tableBtnCherry}
                          >
                            <Text style={styles.tableBtnTextLight}>Close</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </ClayCard>
        ) : (
          pagination.paginatedItems.map((inc) => {
            const pointerMeta = resolvePointerCategory({
              category: inc.category,
              title: inc.title,
              description: inc.note,
              severity: inc.severity,
              pointerIconType: inc.pointerIconType,
            });
            const prog = getReportStatusProgression(inc);
            const resolvedAddress = resolveDisplayLocationLabel(
              inc.locationLabel,
              inc.latitude,
              inc.longitude
            );
            const plusCode = encodePlusCode(inc.latitude, inc.longitude, 11) || '----';
            const evidenceCount = evidenceCountMap[inc.id] ?? 0;
            const activeOrder = findActiveDispatchForIncident(inc);
            const canOperate = !isTerminalReportRecord(inc);
            const canMarkResponded =
              Boolean(activeOrder) &&
              (activeOrder?.status || '').trim().toUpperCase() !== 'RESPONDED';
            const contactPhone = inc.reporterContactNumber?.trim() || '';

            return (
              <ClayCard key={inc.id} variant="ivory" style={styles.dispatchCard}>
                <View style={styles.cardBadgeRow}>
                  <Text style={styles.refBadge}>{inc.referenceCode}</Text>
                  <View style={styles.agencyPill}>
                    {renderAgencyBadgeIcon()}
                    <Text style={styles.agencyPillText}>{agencyInfo.badge}</Text>
                  </View>
                  <StatusPill label={pointerMeta.shortLabel} tone="info" surface="light" />
                  <StatusPill
                    label={(inc.severity || 'Medium').toUpperCase()}
                    tone={resolveIncidentSeverityTone(inc.severity)}
                    surface="light"
                  />
                  <StatusPill
                    label={prog.pillLabel}
                    tone={resolveNormalizedStatusTone(prog.normalizedStatus)}
                    surface="light"
                  />
                </View>

                <Text style={[styles.cardTitle, { fontSize: layout.fluidTitle }]}>{inc.title}</Text>
                <Text style={[styles.cardNote, { fontSize: layout.fluidSm }]} numberOfLines={2}>
                  {inc.note || 'No dispatch notes.'}
                </Text>

                {inc.claudeSituationSummary || inc.claudeVisibleHazards || inc.roboflowPrediction ? (
                  <View style={styles.aiWell}>
                    <View style={styles.aiHeaderRow}>
                      <Sparkles size={13} color={COLORS.cherry} />
                      <Text style={styles.aiTitle}>
                        {inc.roboflowPrediction
                          ? `AI Scene (${inc.roboflowPrediction})`
                          : 'AI Scene'}
                      </Text>
                    </View>
                    <Text style={styles.aiBody} numberOfLines={2}>
                      {inc.claudeVisibleHazards || inc.claudeSituationSummary || inc.note}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.metaRow}>
                  <MapPin size={14} color={COLORS.cherry} />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {`${resolvedAddress} · ${plusCode}`}
                  </Text>
                </View>

                {contactPhone ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void openPhoneDialerSafely(contactPhone)}
                    style={({ pressed }) => [styles.contactRow, pressed && styles.pressed]}
                  >
                    <Phone size={14} color={COLORS.cherry} />
                    <Text style={styles.contactText}>{`Contact No.: ${contactPhone}`}</Text>
                  </Pressable>
                ) : null}

                <View style={styles.actionRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleOpenDetail(inc)}
                    style={({ pressed }) => [styles.btnOutline, pressed && styles.pressed]}
                  >
                    <Eye size={14} color={COLORS.ivoryInk} />
                    <Text style={styles.btnOutlineText}>Inspect</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      router.push({
                        pathname: '/(responder)/navigation-gis',
                        params: { reportId: inc.id },
                      })
                    }
                    style={({ pressed }) => [styles.btnOutline, pressed && styles.pressed]}
                  >
                    <Navigation size={14} color={COLORS.ivoryInk} />
                    <Text style={styles.btnOutlineText}>Map Radar</Text>
                  </Pressable>

                  {canMarkResponded && activeOrder ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={busyDispatchId === activeOrder.id}
                      onPress={() => void handleMarkResponded(activeOrder)}
                      style={({ pressed }) => [styles.btnSuccess, pressed && styles.pressed]}
                    >
                      <CheckCircle2 size={14} color={COLORS.ivoryCard} />
                      <Text style={styles.btnLightText}>Mark Responded</Text>
                    </Pressable>
                  ) : null}

                  {canOperate ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={isUploadingEvidence}
                      onPress={() => setEvidenceTarget(inc)}
                      style={({ pressed }) => [styles.btnOutline, pressed && styles.pressed]}
                    >
                      <Camera size={14} color={COLORS.cherry} />
                      <Text style={styles.btnOutlineText}>
                        {`Evidence (${evidenceCount}/${MAX_EVIDENCE_SLOTS})`}
                      </Text>
                    </Pressable>
                  ) : null}

                  {agency === 'PNP' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setBlotterTarget(inc);
                        setBlotterOpen(true);
                      }}
                      style={({ pressed }) => [styles.btnPnp, pressed && styles.pressed]}
                    >
                      <Shield size={14} color={COLORS.ivoryCard} />
                      <Text style={styles.btnLightText}>File Blotter</Text>
                    </Pressable>
                  ) : null}

                  {canOperate ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setClosureTarget(inc)}
                      style={({ pressed }) => [styles.btnCherry, pressed && styles.pressed]}
                    >
                      <FileCheck2 size={14} color={COLORS.ivoryCard} />
                      <Text style={styles.btnLightText}>Close / Evidence</Text>
                    </Pressable>
                  ) : null}
                </View>
              </ClayCard>
            );
          })
        )}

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
      </ScrollView>

      <Modal
        visible={Boolean(detailTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setDetailTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxWidth: Math.min(layout.contentMaxWidth, 540) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {detailTarget?.referenceCode} · {detailTarget?.title}
              </Text>
              <Pressable onPress={() => setDetailTarget(null)} style={styles.modalClose}>
                <X size={18} color={COLORS.cherry} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              <Text style={styles.modalText}>{detailTarget?.note || 'No dispatch details.'}</Text>
              <Text style={styles.modalSub}>
                {`Evidence files uploaded: ${detailEvidences.length}/${MAX_EVIDENCE_SLOTS}`}
              </Text>
              {detailTarget && !isTerminalReportRecord(detailTarget) ? (
                <Pressable
                  onPress={() => {
                    const target = detailTarget;
                    setDetailTarget(null);
                    setClosureTarget(target);
                  }}
                  style={styles.btnCherry}
                >
                  <FileCheck2 size={15} color={COLORS.ivoryCard} />
                  <Text style={styles.btnLightText}>Open Closure Evidence</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <AntiSpoofIncidentCamera
        visible={Boolean(evidenceTarget)}
        onClose={() => setEvidenceTarget(null)}
        onCapture={(cap) => void handleEvidenceCaptured(cap)}
      />

      <ClosureEvidenceModal
        isOpen={Boolean(closureTarget)}
        onClose={() => setClosureTarget(null)}
        incident={closureTarget}
        responderUnit={agency}
        onLoadColleagues={loadUnitColleagues}
        onSubmitEvidence={submitClosureEvidenceAction}
        onSubmitted={() => {
          showToast('Case closure submitted.', 'success');
          void loadDispatchesData(true);
        }}
      />

      {agency === 'PNP' ? (
        <PoliceBlotterModal
          isOpen={blotterOpen}
          onClose={() => setBlotterOpen(false)}
          reportId={blotterTarget?.id}
          defaultLocation={blotterTarget?.locationLabel || 'Katipunan, Zamboanga del Norte'}
          defaultOfficerName={session?.fullName || 'PNP Duty Officer'}
          defaultOfficerBadge={session?.employeeOrResidentId || 'PNP-KAT-01'}
          onSubmitBlotter={filePoliceBlotterAction}
          onSuccess={(entry) => {
            showToast(`Blotter ${entry.blotterNumber} sealed.`, 'success');
          }}
        />
      ) : null}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeRoot: { flex: 1, backgroundColor: COLORS.background },
  headerIconBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarCard: { gap: SPACING.sm },
  toolbarTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  agencyTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { fontWeight: '900', color: COLORS.ivoryInk },
  viewToggleRow: { flexDirection: 'row', gap: 6 },
  viewBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  viewBtnActive: { backgroundColor: COLORS.cherry, borderColor: COLORS.cherry },
  viewBtnText: { fontSize: 12, fontWeight: '800', color: COLORS.cherry },
  viewBtnTextActive: { color: COLORS.ivoryCard },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  filterChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
  },
  filterChipActive: { backgroundColor: COLORS.cherry, borderColor: COLORS.cherry },
  filterChipText: { fontSize: 12, fontWeight: '800', color: COLORS.ivoryInk },
  filterChipTextActive: { color: COLORS.ivoryCard },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  searchInput: { flex: 1, color: COLORS.ivoryInk, paddingVertical: 6 },
  clearSearchBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  sortBadgeText: { fontSize: 11, fontWeight: '800', color: COLORS.cherry },
  sortChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
  },
  sortChipActive: { backgroundColor: COLORS.surfaceHigh, borderColor: COLORS.surfaceHigh },
  sortChipText: { fontSize: 12, fontWeight: '700', color: COLORS.ivoryInk },
  sortChipTextActive: { color: COLORS.ivoryCard },
  loaderBox: { paddingVertical: SPACING.xl, alignItems: 'center', gap: SPACING.sm },
  loaderText: { color: COLORS.textOnDark, fontWeight: '700' },
  emptyCard: { alignItems: 'center', gap: SPACING.xs, paddingVertical: SPACING.lg },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ivoryInk },
  emptySub: { fontSize: 13, color: COLORS.ivorySubtleInk },
  dispatchCard: { gap: SPACING.xs + 2 },
  cardBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  refBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryWell,
    color: COLORS.cherry,
    fontWeight: '900',
    fontSize: 12,
  },
  agencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  agencyPillText: { fontSize: 11, fontWeight: '900', color: COLORS.cherry },
  cardTitle: { fontWeight: '900', color: COLORS.ivoryInk },
  cardNote: { color: COLORS.ivorySubtleInk },
  aiWell: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.xs + 2,
    gap: 4,
  },
  aiHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  aiTitle: { fontSize: 11, fontWeight: '900', color: COLORS.cherry },
  aiBody: { fontSize: 12, color: COLORS.ivoryInk },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { flex: 1, fontSize: 12, color: COLORS.ivoryInk, fontWeight: '700' },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: TOUCH_MIN - 8,
  },
  contactText: { fontSize: 12, fontWeight: '800', color: COLORS.cherry },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  btnOutline: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  btnOutlineText: { fontSize: 12, fontWeight: '800', color: COLORS.ivoryInk },
  btnSuccess: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.successDark,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  btnPnp: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  btnCherry: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cherry,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  btnLightText: { fontSize: 12, fontWeight: '900', color: COLORS.ivoryCard },
  tableCard: { padding: 0, overflow: 'hidden' },
  tableInner: { minWidth: 620 },
  tableHeadRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.ivoryWell,
    padding: SPACING.sm,
    borderBottomWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  tableHeadCell: { fontSize: 11, fontWeight: '900', color: COLORS.cherry },
  tableBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.sm,
    borderBottomWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  tableBodyRowAlt: { backgroundColor: COLORS.ivoryWell },
  tableRowTap: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  colRef: { width: 130, paddingRight: 8 },
  colTitle: { width: 200, paddingRight: 8 },
  colStatus: { width: 130, paddingRight: 8 },
  colAction: { width: 150 },
  tableRef: { fontSize: 12, fontWeight: '900', color: COLORS.cherry },
  tableTitle: { fontSize: 13, fontWeight: '800', color: COLORS.ivoryInk },
  tableSub: { fontSize: 11, color: COLORS.ivorySubtleInk },
  tableActionsRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  tableBtnSuccess: {
    minHeight: 36,
    paddingHorizontal: 8,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.successDark,
    justifyContent: 'center',
  },
  tableBtnCherry: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.cherry,
    justifyContent: 'center',
  },
  tableBtnTextLight: { fontSize: 11, fontWeight: '900', color: COLORS.ivoryCard },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  modalCard: {
    width: '100%',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  modalTitle: { flex: 1, fontSize: 15, fontWeight: '900', color: COLORS.ivoryInk },
  modalClose: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { gap: SPACING.sm },
  modalText: { fontSize: 13, color: COLORS.ivoryInk },
  modalSub: { fontSize: 12, fontWeight: '800', color: COLORS.cherry },
  pressed: { opacity: 0.8 },
});

export default ResponderDispatchesScreen;
