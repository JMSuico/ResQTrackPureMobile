// [Layer: App/Civilian]
// Civilian Live Map: ALL | MY_REPORTS | SHELTERS filter, merged Safe Zone fixtures,
// + SOS Report header CTA, native MapViewPanel, 1-BPM Beacon HUD, & My Reports list.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Building2,
  ChevronRight,
  Clock,
  MapPin,
  Radio,
  RefreshCw,
} from 'lucide-react-native';
import { getAllReports, getIncidentFixtures, getMyReports } from '@/api/reportsApi';
import { ClayButton } from '@/components/ui/ClayButton';
import { ClayCard } from '@/components/ui/ClayCard';
import { MapViewPanel } from '@/components/ui/MapViewPanel';
import { StatusPill } from '@/components/ui/StatusPill';
import { TacticalHeader } from '@/components/ui/TacticalHeader';
import { useDistressBeacon } from '@/hooks/useDistressBeacon';
import { useGpsLocation } from '@/hooks/useGpsLocation';
import { useSession } from '@/hooks/useSession';
import {
  exchangePlusCodeToLandmarkPurok,
  resolveDisplayLocationLabel,
} from '@/shared-domain/addressResolver';
import {
  isValidGeoCoords,
  isWithinKatipunanBounds,
  KATIPUNAN_LANDMARKS,
  type LandmarkReference,
} from '@/shared-domain/mapAccuracy';
import { formatLocationPlusCode } from '@/shared-domain/plusCode';
import { getReportStatusProgression } from '@/shared-domain/reportStatusProgression';
import { formatSafeDateTime } from '@/shared-domain/uiSecurityHelpers';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/theme/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/theme/tokens';
import type {
  IncidentFixtureItem,
  MobileIncidentSummary,
  ReportItem,
} from '@/types/contracts';

type MapFilterMode = 'ALL' | 'MY_REPORTS' | 'SHELTERS';
type CivilianMapReport = MobileIncidentSummary | ReportItem;

const TERMINAL_STATUSES = new Set(['Resolved', 'Closed', 'Rejected']);

const isFullReportItem = (report: CivilianMapReport): report is ReportItem =>
  'reporterRole' in report;

const toMapReportItem = (report: CivilianMapReport): ReportItem => {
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

const CivilianLiveMapScreen: React.FC = () => {
  const layout = useResponsiveLayout();
  const router = useRouter();
  const { bootstrap } = useSession();
  const { coords, plusCode, locationLabel, streetAddress, refreshLocation } = useGpsLocation();
  const mapHeight = Math.min(460, Math.max(240, Math.round(layout.height * 0.42)));

  const [filterMode, setFilterMode] = useState<MapFilterMode>('ALL');
  const [allReports, setAllReports] = useState<CivilianMapReport[]>(
    bootstrap?.activeReports ?? []
  );
  const [myReports, setMyReports] = useState<CivilianMapReport[]>(
    bootstrap?.activeReports ?? []
  );
  const [fixtures, setFixtures] = useState<IncidentFixtureItem[]>([]);
  const [selectedReport, setSelectedReport] = useState<CivilianMapReport | null>(null);
  const [beaconMuted, setBeaconMuted] = useState<boolean>(false);

  const sortedMyReports = useMemo<CivilianMapReport[]>(
    () =>
      [...myReports].sort(
        (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
      ),
    [myReports]
  );

  const activeIncidentId = useMemo(() => {
    const active = sortedMyReports.find((r) => !TERMINAL_STATUSES.has(r.status));
    return active?.id ?? null;
  }, [sortedMyReports]);

  const { isActive, beaconCount, lastBeaconAt, startBeacon, stopBeacon, pingNow } =
    useDistressBeacon({
      activeIncidentId,
      enabled: Boolean(activeIncidentId) && !beaconMuted,
    });

  const loadMapData = useCallback(async (): Promise<void> => {
    const [allRes, mineRes, fixturesRes] = await Promise.allSettled([
      getAllReports(),
      getMyReports(),
      getIncidentFixtures(),
    ]);
    if (allRes.status === 'fulfilled') {
      setAllReports(allRes.value);
    }
    if (mineRes.status === 'fulfilled') {
      setMyReports(mineRes.value);
    }
    if (fixturesRes.status === 'fulfilled' && Array.isArray(fixturesRes.value)) {
      setFixtures(fixturesRes.value);
    }
  }, []);

  useEffect(() => {
    void loadMapData();
  }, [loadMapData]);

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

  const displayedReports = useMemo<CivilianMapReport[]>(() => {
    if (filterMode === 'MY_REPORTS') return sortedMyReports;
    if (filterMode === 'SHELTERS') return [];
    return allReports;
  }, [allReports, filterMode, sortedMyReports]);

  const mapReports = useMemo<ReportItem[]>(
    () => displayedReports.map(toMapReportItem),
    [displayedReports]
  );

  const activePinSummary = useMemo(() => {
    if (selectedReport) {
      const lat = selectedReport.currentLatitude ?? selectedReport.latitude;
      const lng = selectedReport.currentLongitude ?? selectedReport.longitude;
      const code = formatLocationPlusCode(lat, lng, isWithinKatipunanBounds(lat, lng));
      const decoded = exchangePlusCodeToLandmarkPurok(code, { latitude: lat, longitude: lng });
      const formattedAddress = resolveDisplayLocationLabel(selectedReport.locationLabel, lat, lng);
      return {
        heading: `${selectedReport.referenceCode} Pin`,
        shortPlusCode: decoded.shortPlusCode || code,
        landmarkOrPurok: decoded.landmarkOrPurok,
        barangay: decoded.barangay,
        formattedAddress,
      };
    }

    const decoded = exchangePlusCodeToLandmarkPurok(plusCode, coords);
    const formattedAddress = resolveDisplayLocationLabel(
      streetAddress || locationLabel,
      coords.latitude,
      coords.longitude
    );
    return {
      heading: 'Your Position',
      shortPlusCode: decoded.shortPlusCode || plusCode,
      landmarkOrPurok: decoded.landmarkOrPurok,
      barangay: decoded.barangay,
      formattedAddress,
    };
  }, [coords, locationLabel, plusCode, selectedReport, streetAddress]);

  const allLayerCount = allReports.length + mergedShelters.length;

  return (
    <View style={styles.root}>
      <TacticalHeader
        title="Live Map"
        subtitle={activePinSummary.formattedAddress}
        rightElement={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reports Incident"
              onPress={() => router.push('/(civilian)/report')}
              style={({ pressed }) => [styles.sosHeaderBtn, pressed && styles.pressed]}
            >
              <Text style={[styles.sosHeaderBtnText, { fontSize: layout.fluidXs }]}>
                + Reports Incident
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh map data"
              onPress={() => {
                void refreshLocation();
                void loadMapData();
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <RefreshCw size={18} color={COLORS.primary} />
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
      >
        <ClayCard variant="ivory" style={[styles.controlsCard, { gap: layout.fluidGap }]}>
          <View
            style={[
              styles.filterRow,
              { gap: layout.fluidGap },
              layout.isCompactPhone && styles.compactCol,
            ]}
          >
            {(['ALL', 'MY_REPORTS', 'SHELTERS'] as const).map((mode) => {
              const active = filterMode === mode;
              const label =
                mode === 'ALL'
                  ? `All (${allLayerCount})`
                  : mode === 'MY_REPORTS'
                    ? `My Reports (${sortedMyReports.length})`
                    : `Safe Zones (${mergedShelters.length})`;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  onPress={() => setFilterMode(mode)}
                  style={[
                    styles.filterChip,
                    layout.isCompactPhone && styles.compactChip,
                    active && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { fontSize: layout.fluidXs },
                      active && styles.filterTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.pinSummaryChip}>
            <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
              <View style={[styles.rowIcon, styles.flexShrinkWrap]}>
                <MapPin size={15} color={COLORS.cherry} />
                <Text style={[styles.pinSummaryHeading, { fontSize: layout.fluidSm }]}>
                  {activePinSummary.heading}
                </Text>
              </View>
              {activePinSummary.shortPlusCode ? (
                <StatusPill
                  label={activePinSummary.shortPlusCode}
                  tone="info"
                  surface="light"
                />
              ) : null}
            </View>
            {activePinSummary.landmarkOrPurok ? (
              <Text style={[styles.pinSummaryMeta, { fontSize: layout.fluidXs }]}>
                {activePinSummary.landmarkOrPurok}
                {activePinSummary.barangay ? ` • ${activePinSummary.barangay}` : ''}
              </Text>
            ) : null}
            <Text style={[styles.pinSummaryAddress, { fontSize: layout.fluidXs }]} numberOfLines={2}>
              {activePinSummary.formattedAddress}
            </Text>
          </View>
        </ClayCard>

        <MapViewPanel
          reports={mapReports}
          userCoords={coords}
          userAccuracyMeters={coords.accuracy ?? 24}
          shelters={filterMode === 'SHELTERS' || filterMode === 'ALL' ? mergedShelters : []}
          selectedReportId={selectedReport?.id ?? null}
          onSelectReport={(report) => setSelectedReport(report)}
          isCivilianViewer={true}
          height={mapHeight}
        />

        <ClayCard variant="ivory" style={[styles.hudCard, { gap: layout.fluidGap }]}>
          <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
            <View style={[styles.rowIcon, styles.flexShrinkWrap]}>
              <Radio size={18} color={isActive ? COLORS.lightRoseInk : COLORS.cherry} />
              <Text style={[styles.hudTitle, styles.flexShrinkText, { fontSize: layout.fluidTitle }]}>
                1-BPM Beacon HUD
              </Text>
            </View>
            <StatusPill
              label={isActive ? `LIVE • ${beaconCount}` : 'STANDBY'}
              tone={isActive ? 'danger' : 'neutral'}
              surface="light"
            />
          </View>

          {isActive ? (
            <View style={styles.beaconRosePill}>
              <Radio size={14} color={COLORS.lightRoseInk} />
              <Text style={[styles.beaconRoseText, { fontSize: layout.fluidXs }]}>
                1-BPM Beacon Active ({beaconCount})
                {lastBeaconAt ? ` • Last beat ${new Date(lastBeaconAt).toLocaleTimeString()}` : ''}
              </Text>
            </View>
          ) : (
            <View style={styles.hudTelemetryWell}>
              <Text style={[styles.hudSub, { fontSize: layout.fluidSm }]}>
                {activeIncidentId
                  ? `Active report tracking${
                      lastBeaconAt
                        ? ` • Last beat ${new Date(lastBeaconAt).toLocaleTimeString()}`
                        : ''
                    }`
                  : 'Submit SOS to track'}
              </Text>
            </View>
          )}

          {activeIncidentId ? (
            <View
              style={[
                styles.hudButtons,
                { gap: layout.fluidGap },
                layout.isCompactPhone && styles.compactCol,
              ]}
            >
              <ClayButton
                title="Ping GPS Now"
                variant="cherry"
                onPress={() => void pingNow(activeIncidentId)}
                style={!layout.isCompactPhone ? styles.flexBtn : undefined}
              />
              <ClayButton
                title={isActive ? 'Pause Beacon' : 'Resume Beacon'}
                variant={isActive ? 'ivory' : 'cherry'}
                onPress={() => {
                  if (isActive) {
                    setBeaconMuted(true);
                    void stopBeacon();
                  } else {
                    setBeaconMuted(false);
                    void startBeacon(activeIncidentId);
                  }
                }}
                style={[
                  !layout.isCompactPhone ? styles.flexBtn : undefined,
                  isActive ? styles.wellSecondaryBtn : undefined,
                ]}
              />
            </View>
          ) : null}
        </ClayCard>

        {filterMode === 'SHELTERS' ? (
          <ClayCard variant="ivory" style={[styles.listCard, { gap: layout.fluidGap }]}>
            <Text style={[styles.listHeading, { fontSize: layout.fluidTitle }]}>
              Safe Zones ({mergedShelters.length})
            </Text>
            {mergedShelters.slice(0, 12).map((landmark) => (
              <View key={landmark.id} style={styles.landmarkRow}>
                <Building2 size={16} color={COLORS.cherry} />
                <View style={styles.landmarkBody}>
                  <Text style={[styles.landmarkName, { fontSize: layout.fluidBase }]}>
                    {landmark.name}
                  </Text>
                  <Text style={[styles.landmarkCoords, { fontSize: layout.fluidSm }]}>
                    {landmark.latitude.toFixed(4)}, {landmark.longitude.toFixed(4)} •{' '}
                    {landmark.description || landmark.category}
                  </Text>
                </View>
              </View>
            ))}
          </ClayCard>
        ) : selectedReport ? (
          <ClayCard variant="ivory" style={[styles.listCard, { gap: layout.fluidGap }]}>
            <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
              <Text
                style={[
                  styles.listHeading,
                  styles.flexShrinkText,
                  { fontSize: layout.fluidTitle },
                ]}
              >
                {selectedReport.referenceCode}
              </Text>
              <StatusPill label={selectedReport.status} tone="info" surface="light" />
            </View>
            <Text style={[styles.selectedTitle, { fontSize: layout.fluidBase }]}>
              {selectedReport.title}
            </Text>
            <View style={styles.landmarkRow}>
              <MapPin size={15} color={COLORS.cherry} />
              <Text
                style={[
                  styles.landmarkCoords,
                  styles.flexShrinkText,
                  { fontSize: layout.fluidSm },
                ]}
              >
                {resolveDisplayLocationLabel(
                  selectedReport.locationLabel,
                  selectedReport.currentLatitude ?? selectedReport.latitude,
                  selectedReport.currentLongitude ?? selectedReport.longitude
                )}
              </Text>
            </View>
          </ClayCard>
        ) : null}

        {/* My Reports List (Newest to Oldest) */}
        <ClayCard variant="ivory" style={[styles.listCard, { gap: layout.fluidGap }]}>
          <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
            <Text style={[styles.listHeading, { fontSize: layout.fluidTitle }]}>
              My Reports ({sortedMyReports.length})
            </Text>
            <StatusPill label="NEWEST FIRST" tone="neutral" surface="light" />
          </View>

          {sortedMyReports.length === 0 ? (
            <View style={styles.emptyReportsBox}>
              <Text style={[styles.landmarkCoords, { fontSize: layout.fluidSm }]}>
                No reports yet
              </Text>
              <ClayButton
                title="+ Reports Incident"
                variant="cherry"
                onPress={() => router.push('/(civilian)/report')}
              />
            </View>
          ) : (
            sortedMyReports.map((report) => {
              const prog = getReportStatusProgression(report);
              const resolvedReportAddress = resolveDisplayLocationLabel(
                report.locationLabel,
                report.currentLatitude ?? report.latitude,
                report.currentLongitude ?? report.longitude
              );
              const tone =
                prog.normalizedStatus === 'Done'
                  ? 'success'
                  : prog.normalizedStatus === 'Rejected'
                    ? 'danger'
                    : prog.normalizedStatus === 'Submitted'
                      ? 'warning'
                      : 'info';

              return (
                <Pressable
                  key={report.id}
                  accessibilityRole="button"
                  onPress={() => router.push('/(civilian)/my-reports')}
                  style={({ pressed }) => [styles.myReportRow, pressed && styles.pressed]}
                >
                  <View style={styles.myReportBody}>
                    <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                      <Text style={[styles.myReportRef, { fontSize: layout.fluidXs }]}>
                        {report.referenceCode}
                      </Text>
                      <StatusPill label={prog.pillLabel} tone={tone} surface="light" />
                    </View>
                    <Text
                      style={[styles.landmarkName, { fontSize: layout.fluidBase }]}
                      numberOfLines={1}
                    >
                      {report.title}
                    </Text>
                    <View style={styles.myReportMetaRow}>
                      <MapPin size={13} color={COLORS.ivorySubtleInk} />
                      <Text
                        style={[styles.landmarkCoords, styles.flexShrinkText, { fontSize: layout.fluidXs }]}
                        numberOfLines={1}
                      >
                        {resolvedReportAddress}
                      </Text>
                    </View>
                    <View style={styles.myReportMetaRow}>
                      <Clock size={13} color={COLORS.ivorySubtleInk} />
                      <Text style={[styles.landmarkCoords, { fontSize: layout.fluidXs }]}>
                        {formatSafeDateTime(report.createdAt)} • {report.severity}
                      </Text>
                    </View>
                  </View>
                  <ChevronRight size={18} color={COLORS.surfaceHigh} />
                </Pressable>
              );
            })
          )}
        </ClayCard>
      </ScrollView>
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
  sosHeaderBtn: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.full,
    backgroundColor: COLORS.errorContainer,
    borderWidth: 1,
    borderColor: COLORS.error,
  },
  sosHeaderBtnText: {
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  iconBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  controlsCard: {
    gap: SPACING.sm,
  },
  filterRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  compactCol: {
    flexDirection: 'column',
  },
  compactChip: {
    flex: 0,
    width: '100%',
  },
  rowWrap: {
    flexWrap: 'wrap',
  },
  flexShrinkWrap: {
    minWidth: 0,
    flexShrink: 1,
  },
  flexShrinkText: {
    minWidth: 0,
    flexShrink: 1,
  },
  filterChip: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  filterChipActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherry,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.cherry,
  },
  filterTextActive: {
    color: COLORS.ivoryCard,
  },
  pinSummaryChip: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  pinSummaryHeading: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  pinSummaryMeta: {
    fontWeight: '700',
    color: COLORS.mutedCherry,
  },
  pinSummaryAddress: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  emptyReportsBox: {
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  hudCard: {
    gap: SPACING.sm,
  },
  hudTelemetryWell: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.sm,
  },
  beaconRosePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.lightRoseBg,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.sm,
  },
  beaconRoseText: {
    flex: 1,
    fontWeight: '800',
    color: COLORS.lightRoseInk,
  },
  wellSecondaryBtn: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryBeige,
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
  hudTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  hudSub: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  hudButtons: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
  listCard: {
    gap: SPACING.sm,
  },
  listHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  selectedTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  landmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
  },
  landmarkBody: {
    flex: 1,
    minWidth: 0,
  },
  landmarkName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  landmarkCoords: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  myReportRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  myReportBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  myReportRef: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  myReportMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pressed: {
    opacity: 0.82,
  },
});

export default CivilianLiveMapScreen;
