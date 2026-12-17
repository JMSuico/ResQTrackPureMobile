// [Layer: App/Civilian]
// Civilian My Reports: 4-Stage Summary Strip, SVG Severity Breakdown Bar Chart, Status Filter Tabs,
// Search, Scene Photo Preview/Inspection, AI Vision Summary strip, Closure Verification summary card,
// 4-Stage Progression Tracker, & Gated 1-to-5 Star Feedback Modal.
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
import { useRouter } from 'expo-router';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Eye,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  MessageSquare,
  Navigation,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react-native';
import { getMyReports, submitReportFeedback } from '@/api/reportsApi';
import {
  BarGraphChart,
  type BarGraphSeverityData,
} from '@/components/ui/BarGraphChart';
import { ClayButton } from '@/components/ui/ClayButton';
import { ClayCard } from '@/components/ui/ClayCard';
import { HeatmapChart } from '@/components/ui/HeatmapChart';
import { StatusPill } from '@/components/ui/StatusPill';
import { TacticalHeader } from '@/components/ui/TacticalHeader';
import { useSession } from '@/hooks/useSession';
import { useToasts } from '@/hooks/useToasts';
import { resolveDisplayLocationLabel } from '@/shared-domain/addressResolver';
import { encodePlusCode } from '@/shared-domain/plusCode';
import {
  getReportStatusProgression,
  REPORT_STAGE_LABELS,
  type NormalizedReportStatus,
} from '@/shared-domain/reportStatusProgression';
import {
  buildSameOriginImageSource,
  formatSafeDateTime,
} from '@/shared-domain/uiSecurityHelpers';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/theme/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/theme/tokens';
import type { MobileIncidentSummary, ReportItem } from '@/types/contracts';

type CivilianReportEntry = MobileIncidentSummary | ReportItem;
type StatusFilterKey = 'ALL' | NormalizedReportStatus;
type ReportViewMode = 'card' | 'table';

const SEVERITY_TONE_MAP: Record<string, 'danger' | 'warning' | 'success' | 'info'> = {
  critical: 'danger',
  high: 'warning',
  medium: 'info',
  low: 'success',
};

const STATUS_FILTER_TABS: ReadonlyArray<{ key: StatusFilterKey; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'Submitted', label: 'Submitted' },
  { key: 'Verified', label: 'Verified' },
  { key: 'Dispatched', label: 'Dispatched' },
  { key: 'Working Progress', label: 'Working Progress' },
  { key: 'Done', label: 'Done' },
  { key: 'Rejected', label: 'Rejected' },
];

const resolveReportImagePath = (report: CivilianReportEntry): string | null => {
  if ('imageUrl' in report && report.imageUrl) {
    return report.imageUrl;
  }
  if ('imageCapturePath' in report && report.imageCapturePath) {
    const trimmed = report.imageCapturePath.trim();
    if (!trimmed) return null;
    return trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed) || /^data:/i.test(trimmed)
      ? trimmed
      : `/api/reports/${encodeURIComponent(report.id)}/image`;
  }
  return null;
};

const CivilianMyReportsScreen: React.FC = () => {
  const layout = useResponsiveLayout();
  const router = useRouter();
  const { bootstrap, token, serverUrl } = useSession();
  const { showToast } = useToasts();

  const [reports, setReports] = useState<CivilianReportEntry[]>(
    bootstrap?.activeReports ?? []
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<ReportViewMode>('card');
  const [expandedDetailIds, setExpandedDetailIds] = useState<Record<string, boolean>>({});
  const [ratedScores, setRatedScores] = useState<Record<string, number>>({});

  const [feedbackTarget, setFeedbackTarget] = useState<CivilianReportEntry | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState<string>('');
  const [submittingFeedback, setSubmittingFeedback] = useState<boolean>(false);

  const loadReports = useCallback(async (): Promise<void> => {
    try {
      const items = await getMyReports();
      const sorted = [...items].sort(
        (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
      );
      setReports(sorted);
    } catch {
      if (bootstrap?.activeReports) {
        setReports(bootstrap.activeReports);
      }
    } finally {
      setLoading(false);
    }
  }, [bootstrap?.activeReports]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleRefresh = async (): Promise<void> => {
    setRefreshing(true);
    await loadReports();
    setRefreshing(false);
  };

  const toggleInspectDetails = (reportId: string): void => {
    setExpandedDetailIds((prev) => ({
      ...prev,
      [reportId]: !prev[reportId],
    }));
  };

  const stageSummary = useMemo(() => {
    const counts: Record<NormalizedReportStatus, number> = {
      Submitted: 0,
      Verified: 0,
      Dispatched: 0,
      'Working Progress': 0,
      Done: 0,
      Rejected: 0,
    };

    reports.forEach((r) => {
      const prog = getReportStatusProgression(r);
      counts[prog.normalizedStatus] += 1;
    });

    return {
      counts,
      submitted: counts.Submitted,
      approved: counts.Verified,
      dispatchedOnly: counts.Dispatched,
      workingProgress: counts['Working Progress'],
      dispatched: counts.Dispatched + counts['Working Progress'],
      done: counts.Done,
    };
  }, [reports]);

  const severityData = useMemo<BarGraphSeverityData>(() => {
    let critical = 0;
    let high = 0;
    let medium = 0;
    let low = 0;

    for (const r of reports) {
      const sev = (r.severity || '').trim().toLowerCase();
      if (sev === 'critical') critical += 1;
      else if (sev === 'high') high += 1;
      else if (sev === 'medium') medium += 1;
      else if (sev === 'low') low += 1;
    }

    return { critical, high, medium, low };
  }, [reports]);

  const heatmapTimestamps = useMemo<Array<string | null | undefined>>(
    () => reports.map((r) => r.createdAt),
    [reports]
  );

  const filteredReports = useMemo<CivilianReportEntry[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((report) => {
      const prog = getReportStatusProgression(report);
      if (statusFilter !== 'ALL' && prog.normalizedStatus !== statusFilter) {
        return false;
      }
      if (q.length > 0) {
        const resolvedLoc = resolveDisplayLocationLabel(
          report.locationLabel,
          report.currentLatitude ?? report.latitude,
          report.currentLongitude ?? report.longitude
        );
        const refMatch = (report.referenceCode || '').toLowerCase().includes(q);
        const titleMatch = (report.title || '').toLowerCase().includes(q);
        const locMatch = resolvedLoc.toLowerCase().includes(q);
        const catMatch = (report.category || '').toLowerCase().includes(q);
        if (!refMatch && !titleMatch && !locMatch && !catMatch) {
          return false;
        }
      }
      return true;
    });
  }, [reports, statusFilter, searchQuery]);

  const handleSubmitFeedback = async (): Promise<void> => {
    if (!feedbackTarget) return;
    setSubmittingFeedback(true);
    try {
      await submitReportFeedback(feedbackTarget.id, rating, comment.trim() || undefined);
      setRatedScores((prev) => ({
        ...prev,
        [feedbackTarget.id]: rating,
      }));
      showToast('Thank you! Your response feedback was recorded.', 'success');
      setFeedbackTarget(null);
      setComment('');
      setRating(5);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to submit feedback.';
      showToast(msg, 'error');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  return (
    <View style={styles.root}>
      <TacticalHeader
        title="My Reports"
        subtitle={`${reports.length} report(s)`}
        rightElement={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reports Incident"
              onPress={() => router.push('/(civilian)/report')}
              style={({ pressed }) => [styles.reportHeaderBtn, pressed && styles.pressed]}
            >
              <Text style={[styles.reportHeaderBtnText, { fontSize: layout.fluidXs }]}>
                + Reports Incident
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh reports"
              onPress={() => void handleRefresh()}
              style={({ pressed }) => [styles.headerRefreshBtn, pressed && styles.pressed]}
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
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* My Incident & Community Trend Analytics */}
        <ClayCard variant="ivory" style={[styles.analyticsCard, { gap: layout.fluidGap }]}>
          <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
            <View style={styles.analyticsHeaderLeft}>
              <View style={styles.analyticsIconBox}>
                <BarChart3 size={18} color={COLORS.cherry} />
              </View>
              <View style={styles.flexShrinkWrap}>
                <Text
                  style={[styles.analyticsTitle, { fontSize: layout.fluidTitle }]}
                  numberOfLines={2}
                >
                  My Incident & Community Trend Analytics
                </Text>
                <Text style={[styles.analyticsSub, { fontSize: layout.fluidXs }]}>
                  PHT Severity, 7D x 4H Density & Progression
                </Text>
              </View>
            </View>
            <StatusPill
              label={reports.length === 0 ? 'NO DATA' : 'LIVE PHT LEDGER'}
              tone={reports.length === 0 ? 'neutral' : 'info'}
              surface="light"
            />
          </View>

          <View style={styles.progressionWell}>
            <Text style={[styles.summaryStripTitle, { fontSize: layout.fluidXs }]}>
              4-Stage Incident Progression
            </Text>

            <View style={[styles.summaryGrid, { gap: layout.fluidGap * 0.55 }]}>
              {/* Stage 1: Submitted (Amber) */}
              <View
                style={[
                  styles.stageTile,
                  styles.stageTileAmber,
                  layout.isTablet
                    ? styles.summaryTileQuarter
                    : layout.isCompactPhone
                      ? styles.summaryTileFull
                      : styles.summaryTileHalf,
                ]}
              >
                <View style={styles.stageTileTop}>
                  <View style={styles.stageLabelRow}>
                    <View style={[styles.stageDot, { backgroundColor: COLORS.warning }]} />
                    <Text
                      style={[
                        styles.stageTileLabel,
                        { color: COLORS.lightAmberInk, fontSize: layout.fluidXs },
                      ]}
                      numberOfLines={1}
                    >
                      1. {REPORT_STAGE_LABELS[0]}
                    </Text>
                  </View>
                  <Clock size={14} color={COLORS.warningDark} />
                </View>
                <View style={styles.stageMetricRow}>
                  <Text
                    style={[
                      styles.summaryTileValue,
                      { color: COLORS.lightAmberInk, fontSize: layout.fluidTitle },
                    ]}
                  >
                    {stageSummary.submitted}
                  </Text>
                  <Text style={[styles.stageSubTag, { color: COLORS.warningDark }]}>
                    Awaiting triage
                  </Text>
                </View>
                <View style={[styles.stageMiniTrack, { backgroundColor: COLORS.lightAmberBg }]}>
                  <View
                    style={[
                      styles.stageMiniFill,
                      {
                        backgroundColor: COLORS.warning,
                        opacity: stageSummary.submitted > 0 ? 1 : 0.45,
                      },
                    ]}
                  />
                </View>
              </View>

              {/* Stage 2: Approved (Emerald) */}
              <View
                style={[
                  styles.stageTile,
                  styles.stageTileEmerald,
                  layout.isTablet
                    ? styles.summaryTileQuarter
                    : layout.isCompactPhone
                      ? styles.summaryTileFull
                      : styles.summaryTileHalf,
                ]}
              >
                <View style={styles.stageTileTop}>
                  <View style={styles.stageLabelRow}>
                    <View style={[styles.stageDot, { backgroundColor: COLORS.success }]} />
                    <Text
                      style={[
                        styles.stageTileLabel,
                        { color: COLORS.lightSuccessInk, fontSize: layout.fluidXs },
                      ]}
                      numberOfLines={1}
                    >
                      2. Approved
                    </Text>
                  </View>
                  <CheckCircle2 size={14} color={COLORS.successDark} />
                </View>
                <View style={styles.stageMetricRow}>
                  <Text
                    style={[
                      styles.summaryTileValue,
                      { color: COLORS.lightSuccessInk, fontSize: layout.fluidTitle },
                    ]}
                  >
                    {stageSummary.approved}
                  </Text>
                  <Text style={[styles.stageSubTag, { color: COLORS.successDark }]}>
                    Verified ready
                  </Text>
                </View>
                <View style={[styles.stageMiniTrack, { backgroundColor: COLORS.lightSuccessBg }]}>
                  <View style={[styles.stageMiniFill, { backgroundColor: COLORS.success }]} />
                </View>
              </View>

              {/* Stage 3: Dispatched / Working Progress (Sky + Split Badges) */}
              <View
                style={[
                  styles.stageTile,
                  styles.stageTileSky,
                  layout.isTablet
                    ? styles.summaryTileQuarter
                    : layout.isCompactPhone
                      ? styles.summaryTileFull
                      : styles.summaryTileHalf,
                ]}
              >
                <View style={styles.stageTileTop}>
                  <View style={styles.stageLabelRow}>
                    <View style={[styles.stageDot, { backgroundColor: COLORS.agencyRhu }]} />
                    <Text
                      style={[
                        styles.stageTileLabel,
                        { color: COLORS.lightSkyInk, fontSize: layout.fluidXs },
                      ]}
                      numberOfLines={1}
                    >
                      3. Dispatched
                    </Text>
                  </View>
                  <Navigation size={14} color={COLORS.agencyRhu} />
                </View>
                <View style={styles.stageMetricRow}>
                  <Text
                    style={[
                      styles.summaryTileValue,
                      { color: COLORS.lightSkyInk, fontSize: layout.fluidTitle },
                    ]}
                  >
                    {stageSummary.dispatched}
                  </Text>
                  <View style={styles.splitBadgesRow}>
                    <View style={styles.splitBadgeSky}>
                      <Text style={styles.splitBadgeSkyText}>
                        Dispatched: {stageSummary.dispatchedOnly}
                      </Text>
                    </View>
                    <View style={styles.splitBadgeIndigo}>
                      <Text style={styles.splitBadgeIndigoText}>
                        Working: {stageSummary.workingProgress}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={[styles.stageMiniTrack, { backgroundColor: COLORS.lightSkyBg }]}>
                  <View
                    style={[
                      styles.stageMiniFill,
                      {
                        backgroundColor: COLORS.agencyRhu,
                        opacity: stageSummary.dispatched > 0 ? 1 : 0.55,
                      },
                    ]}
                  />
                </View>
              </View>

              {/* Stage 4: Done (Emerald / Cherry 100% Completed) */}
              <View
                style={[
                  styles.stageTile,
                  styles.stageTileDone,
                  layout.isTablet
                    ? styles.summaryTileQuarter
                    : layout.isCompactPhone
                      ? styles.summaryTileFull
                      : styles.summaryTileHalf,
                ]}
              >
                <View style={styles.stageTileTop}>
                  <View style={styles.stageLabelRow}>
                    <View style={[styles.stageDot, { backgroundColor: COLORS.ivoryCard }]} />
                    <Text
                      style={[
                        styles.stageTileLabel,
                        { color: COLORS.ivoryCard, fontSize: layout.fluidXs },
                      ]}
                      numberOfLines={1}
                    >
                      4. {REPORT_STAGE_LABELS[3]}
                    </Text>
                  </View>
                  <CheckCircle2 size={14} color={COLORS.ivoryCard} />
                </View>
                <View style={styles.stageMetricRow}>
                  <Text
                    style={[
                      styles.summaryTileValue,
                      { color: COLORS.ivoryCard, fontSize: layout.fluidTitle },
                    ]}
                  >
                    {stageSummary.done}
                  </Text>
                  <Text style={[styles.stageSubTag, { color: COLORS.blushOnCherry }]}>
                    100% Completed
                  </Text>
                </View>
                <View style={styles.stageDoneTrack}>
                  <View style={[styles.stageMiniFill, { backgroundColor: COLORS.ivoryCard }]} />
                </View>
              </View>
            </View>
          </View>

          <BarGraphChart data={severityData} title="Reports by Severity" />
          <HeatmapChart
            timestamps={heatmapTimestamps}
            title="7-Day x 4-Hour Incident Activity Heatmap (PHT)"
          />
        </ClayCard>

        {/* Status Filter Tabs + Search Input + Card/Table Toggle */}
        <ClayCard variant="ivory" style={[styles.controlsCard, { gap: layout.fluidGap * 0.7 }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterTabsContent}
          >
            {STATUS_FILTER_TABS.map((tab) => {
              const count =
                tab.key === 'ALL' ? reports.length : stageSummary.counts[tab.key];
              const active = statusFilter === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  accessibilityRole="button"
                  onPress={() => setStatusFilter(tab.key)}
                  style={({ pressed }) => [
                    styles.filterTabBtn,
                    active && styles.filterTabBtnActive,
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
                    {tab.label} ({count})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={[styles.searchAndToggleRow, layout.isCompactPhone && styles.rowWrap]}>
            <View style={styles.searchWrap}>
              <Search size={16} color={COLORS.ivorySubtleInk} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search incident reports..."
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
                  <X size={16} color={COLORS.cherry} />
                </Pressable>
              )}
            </View>

            <View style={styles.viewToggleGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Card view"
                accessibilityState={{ selected: viewMode === 'card' }}
                onPress={() => setViewMode('card')}
                style={({ pressed }) => [
                  styles.viewToggleBtn,
                  viewMode === 'card' && styles.viewToggleBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <LayoutGrid
                  size={15}
                  color={viewMode === 'card' ? COLORS.ivoryCard : COLORS.cherry}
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
                accessibilityLabel="Table view"
                accessibilityState={{ selected: viewMode === 'table' }}
                onPress={() => setViewMode('table')}
                style={({ pressed }) => [
                  styles.viewToggleBtn,
                  viewMode === 'table' && styles.viewToggleBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <List
                  size={15}
                  color={viewMode === 'table' ? COLORS.ivoryCard : COLORS.cherry}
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
        </ClayCard>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={[styles.loadingText, { fontSize: layout.fluidSm }]}>
              Loading incident reports
            </Text>
          </View>
        ) : filteredReports.length === 0 ? (
          <ClayCard variant="dark" style={[styles.emptyCard, { gap: layout.fluidGap }]}>
            <Text style={[styles.emptyTitle, { fontSize: layout.fluidTitle }]}>
              {reports.length === 0 ? 'No Reports Yet' : 'No Matching Reports'}
            </Text>
            <Text style={[styles.emptySub, { fontSize: layout.fluidSm }]}>
              {reports.length === 0
                ? 'Submitted reports appear here'
                : 'Clear or change filters'}
            </Text>
            {reports.length === 0 ? (
              <ClayButton
                title="+ Reports Incident"
                variant="danger"
                onPress={() => router.push('/(civilian)/report')}
              />
            ) : null}
          </ClayCard>
        ) : viewMode === 'table' ? (
          <ClayCard variant="ivory" style={styles.tableCard}>
            <ScrollView horizontal showsHorizontalScrollIndicator={true}>
              <View style={styles.tableInner}>
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.tableHeaderCell, styles.colRef]}>Ref</Text>
                  <Text style={[styles.tableHeaderCell, styles.colLocation]}>Location</Text>
                  <Text style={[styles.tableHeaderCell, styles.colSeverity]}>Severity</Text>
                  <Text style={[styles.tableHeaderCell, styles.colStatus]}>Status</Text>
                </View>

                {filteredReports.map((report) => {
                  const prog = getReportStatusProgression(report);
                  const statusTone =
                    prog.normalizedStatus === 'Done'
                      ? 'success'
                      : prog.normalizedStatus === 'Rejected'
                        ? 'danger'
                        : prog.normalizedStatus === 'Submitted'
                          ? 'warning'
                          : 'info';
                  const sevKey = (report.severity || 'low').trim().toLowerCase();
                  const sevTone = SEVERITY_TONE_MAP[sevKey] ?? 'info';
                  const displayAddress = resolveDisplayLocationLabel(
                    report.locationLabel,
                    report.currentLatitude ?? report.latitude,
                    report.currentLongitude ?? report.longitude
                  );

                  return (
                    <Pressable
                      key={report.id}
                      accessibilityRole="button"
                      onPress={() => {
                        setExpandedDetailIds((prev) => ({
                          ...prev,
                          [report.id]: true,
                        }));
                        setViewMode('card');
                      }}
                      style={({ pressed }) => [styles.tableRow, pressed && styles.pressed]}
                    >
                      <View style={styles.colRef}>
                        <Text
                          style={[styles.tableRefText, { fontSize: layout.fluidXs }]}
                          numberOfLines={1}
                        >
                          #{report.referenceCode}
                        </Text>
                      </View>
                      <View style={styles.colLocation}>
                        <Text
                          style={[styles.tableTitleText, { fontSize: layout.fluidXs }]}
                          numberOfLines={1}
                        >
                          {report.title}
                        </Text>
                        <Text
                          style={[styles.tableSubText, { fontSize: layout.fluidXs }]}
                          numberOfLines={1}
                        >
                          {displayAddress}
                        </Text>
                      </View>
                      <View style={styles.colSeverity}>
                        <StatusPill
                          label={report.severity}
                          tone={sevTone}
                          surface="light"
                        />
                      </View>
                      <View style={styles.colStatus}>
                        <StatusPill
                          label={prog.pillLabel}
                          tone={statusTone}
                          surface="light"
                        />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </ClayCard>
        ) : (
          filteredReports.map((report) => {
            const prog = getReportStatusProgression(report);
            const pillTone =
              prog.normalizedStatus === 'Done'
                ? 'success'
                : prog.normalizedStatus === 'Rejected'
                  ? 'danger'
                  : prog.normalizedStatus === 'Submitted'
                    ? 'warning'
                    : 'info';

            const rawImagePath = resolveReportImagePath(report);
            const imageSource = buildSameOriginImageSource(rawImagePath, token, serverUrl);
            const isExpanded = Boolean(expandedDetailIds[report.id]);
            const isDone = prog.normalizedStatus === 'Done';
            const ratedScore =
              ratedScores[report.id] ??
              ('feedbackRating' in report && typeof report.feedbackRating === 'number'
                ? report.feedbackRating
                : undefined);

            const claudeCategory =
              'claudeIncidentCategory' in report ? report.claudeIncidentCategory : null;
            const claudeSummary =
              'claudeSituationSummary' in report ? report.claudeSituationSummary : null;
            const claudeHazards =
              'claudeVisibleHazards' in report ? report.claudeVisibleHazards : null;
            const hasAiVision = Boolean(claudeCategory || claudeSummary);

            const closureSummary =
              'closureSummary' in report ? report.closureSummary : null;
            const closureNotes =
              'closureNotes' in report ? report.closureNotes : null;
            const approvedBy = 'approvedBy' in report ? report.approvedBy : null;
            const resolvedAt = 'resolvedAt' in report ? report.resolvedAt : null;
            const closedAt = 'closedAt' in report ? report.closedAt : null;
            const closureApprovalMode =
              'closureApprovalMode' in report ? report.closureApprovalMode : null;
            const hasClosureCard = Boolean(
              closureNotes || closureSummary || approvedBy || resolvedAt || closedAt
            );

            const displayAddress = resolveDisplayLocationLabel(
              report.locationLabel,
              report.currentLatitude ?? report.latitude,
              report.currentLongitude ?? report.longitude
            );
            const plusCode = encodePlusCode(report.latitude, report.longitude, 11);

            return (
              <ClayCard
                key={report.id}
                variant="ivory"
                style={[styles.reportCard, { gap: layout.fluidGap }]}
              >
                <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                  <Text style={[styles.refCode, styles.flexShrinkText, { fontSize: layout.fluidSm }]}>
                    {report.referenceCode}
                  </Text>
                  <StatusPill label={prog.pillLabel} tone={pillTone} surface="light" />
                </View>

                <Text style={[styles.reportTitle, { fontSize: layout.fluidTitle }]}>
                  {report.title}
                </Text>

                <View style={styles.metaRow}>
                  <MapPin size={14} color={COLORS.ivorySubtleInk} />
                  <Text style={[styles.metaText, { fontSize: layout.fluidSm }]} numberOfLines={1}>
                    {displayAddress}
                  </Text>
                </View>

                <View style={styles.metaRow}>
                  <Clock size={14} color={COLORS.ivorySubtleInk} />
                  <Text style={[styles.metaText, { fontSize: layout.fluidSm }]}>
                    {formatSafeDateTime(report.createdAt)} • {report.severity}
                  </Text>
                </View>

                {/* Compact AI Vision Summary Strip */}
                {hasAiVision ? (
                  <View style={styles.aiVisionStrip}>
                    <View style={styles.aiVisionHeader}>
                      <Sparkles size={14} color={COLORS.surfaceHigh} />
                      <Text style={[styles.aiVisionTitle, { fontSize: layout.fluidXs }]}>
                        AI Vision{claudeCategory ? ` • ${claudeCategory}` : ''}
                      </Text>
                    </View>
                    {claudeSummary ? (
                      <Text style={[styles.aiVisionBody, { fontSize: layout.fluidXs }]}>
                        {claudeSummary}
                      </Text>
                    ) : null}
                    {claudeHazards ? (
                      <Text style={[styles.aiVisionHazards, { fontSize: layout.fluidXs }]}>
                        Hazards: {claudeHazards}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {/* Scene Thumbnail Preview & Inspect Toggle */}
                {imageSource ? (
                  <View style={styles.scenePreviewSection}>
                    <View style={[styles.thumbnailRow, layout.isCompactPhone && styles.rowWrap]}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Toggle scene photo inspection"
                        onPress={() => toggleInspectDetails(report.id)}
                        style={({ pressed }) => [styles.thumbnailWrap, pressed && styles.pressed]}
                      >
                        <Image
                          source={imageSource}
                          style={styles.thumbnailImg}
                          resizeMode="cover"
                        />
                      </Pressable>

                      <View style={styles.thumbnailMetaCol}>
                        <Text style={[styles.thumbnailLabel, { fontSize: layout.fluidXs }]}>
                          CAPTURED SCENE EVIDENCE
                        </Text>
                        <Text style={[styles.thumbnailCat, { fontSize: layout.fluidSm }]}>
                          {report.category}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => toggleInspectDetails(report.id)}
                          style={({ pressed }) => [
                            styles.inspectToggleBtn,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Eye size={14} color={COLORS.surfaceHigh} />
                          <Text style={[styles.inspectToggleText, { fontSize: layout.fluidXs }]}>
                            {isExpanded ? 'Hide Photo / Details' : 'Inspect Photo / Details'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>

                    {isExpanded ? (
                      <View style={styles.expandedInspectBox}>
                        <Image
                          source={imageSource}
                          style={[
                            styles.expandedInspectImg,
                            { height: layout.isTablet ? 260 : 190 },
                          ]}
                          resizeMode="cover"
                        />
                        {report.note ? (
                          <Text style={[styles.expandedNote, { fontSize: layout.fluidSm }]}>
                            Notes: {report.note}
                          </Text>
                        ) : null}
                        <Text style={[styles.expandedCoords, { fontSize: layout.fluidXs }]}>
                          GPS: {plusCode ? `${plusCode} | ` : ''}
                          {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.progressWrap}>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${prog.progressPercent}%`,
                          backgroundColor: prog.progressColor,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.stageSub, { fontSize: layout.fluidSm }]}>
                    {prog.stageSubtext}
                  </Text>
                </View>

                <View style={styles.stagesList}>
                  {REPORT_STAGE_LABELS.map((stageLabel, idx) => {
                    const reached = prog.currentStage >= idx;
                    return (
                      <View key={stageLabel} style={styles.stageItem}>
                        <CheckCircle2
                          size={15}
                          color={reached ? COLORS.successDark : COLORS.outline}
                        />
                        <Text
                          style={[
                            styles.stageItemText,
                            styles.flexShrinkText,
                            { fontSize: layout.fluidSm },
                            reached && styles.stageItemTextActive,
                          ]}
                        >
                          {stageLabel}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {report.allocatedUnitCode ? (
                  <View style={styles.unitWell}>
                    <Text style={[styles.unitWellText, { fontSize: layout.fluidSm }]}>
                      Assigned Unit: {report.allocatedUnitCode}
                    </Text>
                  </View>
                ) : null}

                {/* Closure Verification Summary Card */}
                {hasClosureCard ? (
                  <View style={styles.closureCard}>
                    <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                      <View style={styles.aiVisionHeader}>
                        <ShieldCheck size={15} color={COLORS.successDark} />
                        <Text style={[styles.closureTitle, { fontSize: layout.fluidXs }]}>
                          Closure Verification
                        </Text>
                      </View>
                      {closureApprovalMode ? (
                        <StatusPill label={closureApprovalMode} tone="success" surface="light" />
                      ) : null}
                    </View>
                    {closureNotes || closureSummary ? (
                      <Text style={[styles.closureBody, { fontSize: layout.fluidXs }]}>
                        {closureNotes || closureSummary}
                      </Text>
                    ) : null}
                    {approvedBy ? (
                      <Text style={[styles.closureMeta, { fontSize: layout.fluidXs }]}>
                        Approved by: {approvedBy}
                      </Text>
                    ) : null}
                    {resolvedAt || closedAt ? (
                      <Text style={[styles.closureMeta, { fontSize: layout.fluidXs }]}>
                        Completed: {formatSafeDateTime(resolvedAt || closedAt)}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {/* Feedback Rating Gate */}
                {isDone ? (
                  <View style={styles.ratingReadyBox}>
                    {ratedScore ? (
                      <View style={styles.ratedPill}>
                        <Star size={14} color={COLORS.warningDark} fill={COLORS.warning} />
                        <Text style={[styles.ratedPillText, { fontSize: layout.fluidXs }]}>
                          Rated ({ratedScore}/5)
                        </Text>
                      </View>
                    ) : null}
                    <ClayButton
                      title={
                        ratedScore
                          ? 'Update Rating'
                          : 'Rate Response'
                      }
                      variant="cherry"
                      icon={<MessageSquare size={16} color={COLORS.textOnDark} />}
                      onPress={() => {
                        setFeedbackTarget(report);
                        setRating(ratedScore ?? 5);
                        setComment('');
                      }}
                    />
                  </View>
                ) : (
                  <View style={styles.ratingGatePill}>
                    <Lock size={14} color={COLORS.ivorySubtleInk} />
                    <Text style={[styles.ratingGateText, { fontSize: layout.fluidXs }]}>
                      Rate after report closes
                    </Text>
                  </View>
                )}
              </ClayCard>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={Boolean(feedbackTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setFeedbackTarget(null)}
      >
        <View style={[styles.modalBackdrop, { padding: layout.fluidPad }]}>
          <ClayCard
            variant="ivory"
            style={[
              styles.modalCard,
              {
                gap: layout.fluidGap,
                maxWidth: layout.contentMaxWidth,
                width: '100%',
                alignSelf: 'center',
              },
            ]}
          >
            <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
              <Text
                style={[styles.modalTitle, styles.flexShrinkText, { fontSize: layout.fluidTitle }]}
              >
                Rate Response — {feedbackTarget?.referenceCode}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close feedback modal"
                onPress={() => setFeedbackTarget(null)}
                style={[styles.closeBtn, { minWidth: TOUCH_MIN, minHeight: TOUCH_MIN }]}
              >
                <X size={20} color={COLORS.cherry} />
              </Pressable>
            </View>

            {feedbackTarget ? (
              <View style={styles.feedbackSummaryWell}>
                <Text style={[styles.feedbackSummaryTitle, { fontSize: layout.fluidSm }]}>
                  #{feedbackTarget.referenceCode} — {feedbackTarget.title}
                </Text>
                <Text style={[styles.feedbackSummaryMeta, { fontSize: layout.fluidXs }]}>
                  Unit: {feedbackTarget.allocatedUnitCode || 'Municipal Unit'}
                </Text>
              </View>
            ) : null}

            <Text style={[styles.modalSub, { fontSize: layout.fluidSm }]}>
              Rate response (1-5 stars)
            </Text>

            <View style={[styles.starsRow, { gap: layout.fluidGap }]}>
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= rating;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityLabel={`Rate ${value} stars`}
                    onPress={() => setRating(value)}
                    style={[
                      styles.starBtn,
                      { minWidth: TOUCH_MIN, minHeight: TOUCH_MIN },
                    ]}
                  >
                    <Star
                      size={layout.isCompactPhone ? 24 : 28}
                      color={active ? COLORS.cherry : COLORS.ivoryBeige}
                      fill={active ? COLORS.cherry : 'transparent'}
                    />
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder="Optional feedback comment..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              multiline
              style={[styles.commentInput, { fontSize: layout.fluidBase }]}
            />

            <ClayButton
              title="Submit Feedback"
              variant="cherry"
              loading={submittingFeedback}
              onPress={() => void handleSubmitFeedback()}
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reportHeaderBtn: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.full,
    backgroundColor: COLORS.errorContainer,
    borderWidth: 1,
    borderColor: COLORS.error,
  },
  reportHeaderBtnText: {
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  headerRefreshBtn: {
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
  analyticsCard: {
    gap: SPACING.sm,
  },
  analyticsHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
    minWidth: 0,
  },
  analyticsIconBox: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  analyticsTitle: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  analyticsSub: {
    fontWeight: '600',
    color: COLORS.mutedCherry,
  },
  progressionWell: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.lg,
    padding: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  flexShrinkWrap: {
    minWidth: 0,
    flexShrink: 1,
  },
  summaryStripTitle: {
    fontWeight: '800',
    color: COLORS.cherry,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  stageTile: {
    borderRadius: RADII.md,
    borderWidth: 1.5,
    padding: SPACING.sm + 2,
    gap: 6,
    justifyContent: 'space-between',
  },
  stageTileAmber: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.lightAmberBorder,
  },
  stageTileEmerald: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.lightSuccessBorder,
  },
  stageTileSky: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.lightSkyBorder,
  },
  stageTileDone: {
    backgroundColor: COLORS.successDark,
    borderColor: COLORS.cherry,
  },
  stageTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  stageLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  stageDot: {
    width: 8,
    height: 8,
    borderRadius: RADII.full,
  },
  stageTileLabel: {
    fontWeight: '800',
    flexShrink: 1,
  },
  stageMetricRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  summaryTileFull: {
    width: '100%',
  },
  summaryTileHalf: {
    width: '48.5%',
  },
  summaryTileQuarter: {
    width: '23.8%',
  },
  summaryTileValue: {
    fontWeight: '900',
  },
  stageSubTag: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  splitBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    justifyContent: 'flex-end',
  },
  splitBadgeSky: {
    backgroundColor: COLORS.lightSkyBg,
    borderWidth: 1,
    borderColor: COLORS.lightSkyBorder,
    borderRadius: RADII.sm,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  splitBadgeSkyText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.lightSkyInk,
  },
  splitBadgeIndigo: {
    backgroundColor: COLORS.lightIndigoBg,
    borderWidth: 1,
    borderColor: COLORS.lightIndigoBorder,
    borderRadius: RADII.sm,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  splitBadgeIndigoText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.lightIndigoInk,
  },
  stageMiniTrack: {
    height: 5,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  stageDoneTrack: {
    height: 5,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(247, 241, 234, 0.25)',
    overflow: 'hidden',
  },
  stageMiniFill: {
    width: '100%',
    height: '100%',
    borderRadius: RADII.full,
  },
  controlsCard: {
    paddingVertical: SPACING.sm + 2,
  },
  filterTabsContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  filterTabBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTabBtnActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherry,
  },
  filterTabText: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  filterTabTextActive: {
    color: COLORS.ivoryCard,
  },
  searchAndToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  searchWrap: {
    flex: 1,
    minWidth: 180,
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
  viewToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    padding: 3,
    gap: 4,
  },
  viewToggleBtn: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN + 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.sm,
  },
  viewToggleBtnActive: {
    backgroundColor: COLORS.cherry,
  },
  viewToggleText: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  viewToggleTextActive: {
    color: COLORS.ivoryCard,
  },
  tableCard: {
    padding: 0,
    overflow: 'hidden',
  },
  tableInner: {
    minWidth: 540,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  tableHeaderCell: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.cherry,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tableRow: {
    minHeight: TOUCH_MIN + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
    gap: SPACING.sm,
  },
  colRef: {
    width: 112,
  },
  colLocation: {
    width: 190,
    gap: 2,
  },
  colSeverity: {
    width: 105,
  },
  colStatus: {
    width: 145,
  },
  tableRefText: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  tableTitleText: {
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  tableSubText: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  centered: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  loadingText: {
    fontSize: 13,
    color: COLORS.textMutedOnDark,
  },
  emptyCard: {
    gap: SPACING.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textMutedOnDark,
  },
  reportCard: {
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
  refCode: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  reportTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  aiVisionStrip: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.surfaceHigh,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  aiVisionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiVisionTitle: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  aiVisionBody: {
    color: COLORS.ivoryInk,
    lineHeight: 17,
  },
  aiVisionHazards: {
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  scenePreviewSection: {
    gap: SPACING.xs,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
  },
  thumbnailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  thumbnailWrap: {
    width: 78,
    height: 78,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceLowest,
  },
  thumbnailImg: {
    width: '100%',
    height: '100%',
  },
  thumbnailMetaCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  thumbnailLabel: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  thumbnailCat: {
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  inspectToggleBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  inspectToggleText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  expandedInspectBox: {
    gap: 6,
    paddingTop: SPACING.xs,
  },
  expandedInspectImg: {
    width: '100%',
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceLowest,
  },
  expandedNote: {
    color: COLORS.ivoryInk,
    lineHeight: 19,
  },
  expandedCoords: {
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  progressWrap: {
    gap: 6,
    paddingTop: 2,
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
  stageSub: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  stagesList: {
    gap: 4,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  stageItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stageItemText: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  stageItemTextActive: {
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  unitWell: {
    backgroundColor: COLORS.surfaceHigh,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 6,
  },
  unitWellText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textOnDark,
  },
  closureCard: {
    backgroundColor: COLORS.lightMintBg,
    borderWidth: 1,
    borderColor: COLORS.lightMintBorder,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  closureTitle: {
    fontWeight: '800',
    color: COLORS.successDark,
  },
  closureBody: {
    color: COLORS.ivoryInk,
    lineHeight: 17,
    fontWeight: '600',
  },
  closureMeta: {
    fontWeight: '700',
    color: COLORS.successDark,
  },
  ratingReadyBox: {
    gap: SPACING.xs,
  },
  ratedPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.lightAmberBg,
    borderWidth: 1,
    borderColor: COLORS.warning,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
  },
  ratedPillText: {
    fontWeight: '800',
    color: COLORS.warningDark,
  },
  ratingGatePill: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
  },
  ratingGateText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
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
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  feedbackSummaryWell: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 2,
  },
  feedbackSummaryTitle: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  feedbackSummaryMeta: {
    fontWeight: '600',
    color: COLORS.mutedCherry,
  },
  closeBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSub: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  starsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  starBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentInput: {
    minHeight: 88,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
    color: COLORS.ivoryInk,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  pressed: {
    opacity: 0.82,
  },
});

export default CivilianMyReportsScreen;
