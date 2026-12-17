// [Layer: App/Responder]
// comms.tsx -- Stitch Tab 4: 2x2 Mission Status Selector, Interactive PTT Hold, Alert/Radio Feed, Gear Checklist & Crew Mayday SOS.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  CheckCheck,
  CheckSquare,
  Mic,
  Radio,
  RefreshCw,
  ShieldAlert,
  Square,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/components/ui/TacticalHeader';
import { ClayCard } from '@/components/ui/ClayCard';
import { StatusPill } from '@/components/ui/StatusPill';
import { useSession } from '@/hooks/useSession';
import { useGpsLocation } from '@/hooks/useGpsLocation';
import { useToasts } from '@/hooks/useToasts';
import { getAlerts, markAlertRead, markAllAlertsRead } from '@/api/reportsApi';
import {
  createMedicDispatchRequest,
  getDutyRoster,
  updateDutyStatus,
} from '@/api/responderOpsApi';
import { resolveAgency } from '@/shared-domain/uiSecurityHelpers';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/theme/tokens';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/theme/responsive';
import type { AlertItem, DutyStatus, DutyUnit } from '@/types/contracts';

const RADIO_CHANNELS: Record<'RHU' | 'FIRE' | 'PNP', string> = {
  RHU: 'RHU-TAC 1 · 155.160 MHz',
  FIRE: 'BFP-FIRE 2 · 154.250 MHz',
  PNP: 'PNP-PATROL 3 · 156.800 MHz',
};

const GEAR_BY_AGENCY: Record<'RHU' | 'FIRE' | 'PNP', readonly string[]> = {
  RHU: [
    'Trauma Jump Bag & Hemostatic Dressings',
    'Portable AED & Pulse Oximeter',
    'Oxygen Cylinder (>= 1500 PSI)',
    'Cervical Collar & Spine Board',
  ],
  FIRE: [
    'SCBA Pack & Spare Air Cylinder',
    'Halligan Bar & Forcible Entry Axe',
    'Thermal Imaging Camera (Charged)',
    '2.5-in & 1.5-in Coupling Spanners',
  ],
  PNP: [
    'Body-Worn Camera (Recording Ready)',
    'Encrypted Handheld UHF Radio',
    'Crime Scene Perimeter Tape & Cones',
    'Digital Blotter Seal Tablet',
  ],
};

const formatMissionStatusLabel = (status: DutyStatus): string => {
  if (status === 'OnDuty') return 'On Duty';
  if (status === 'OffDuty') return 'Off Duty';
  return status;
};

const MISSION_OPTIONS: ReadonlyArray<{
  status: DutyStatus;
  label: string;
  sub: string;
}> = [
  { status: 'OnDuty', label: 'On Duty', sub: 'Available for dispatch' },
  { status: 'Standby', label: 'Standby', sub: 'Station staging' },
  { status: 'Dispatched', label: 'Dispatched', sub: 'En route / engaged' },
  { status: 'OffDuty', label: 'Off Duty', sub: 'Shift secured' },
];

export const ResponderCommsScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const { session, refreshBootstrap } = useSession();
  const { coords, locationLabel } = useGpsLocation();
  const { showToast } = useToasts();

  const agency = resolveAgency(session?.unit);
  const gearList = GEAR_BY_AGENCY[agency];

  const [activeUnit, setActiveUnit] = useState<DutyUnit | null>(null);
  const [missionState, setMissionState] = useState<DutyStatus>('OnDuty');
  const [isUpdatingDuty, setIsUpdatingDuty] = useState<boolean>(false);

  const [isPttActive, setIsPttActive] = useState<boolean>(false);
  const [pttSeconds, setPttSeconds] = useState<number>(0);
  const [lastTxStamp, setLastTxStamp] = useState<string | null>(null);
  const pttTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [isLoadingAlerts, setIsLoadingAlerts] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [markingAlertId, setMarkingAlertId] = useState<string | null>(null);
  const [isMarkingAllRead, setIsMarkingAllRead] = useState<boolean>(false);

  const [checkedGear, setCheckedGear] = useState<string[]>([]);
  const [maydayArmed, setMaydayArmed] = useState<boolean>(false);
  const [isSendingMayday, setIsSendingMayday] = useState<boolean>(false);

  const loadCommsData = useCallback(async (quiet = false): Promise<void> => {
    if (!quiet) setIsLoadingAlerts(true);
    try {
      const [rosterRes, alertsRes] = await Promise.all([
        getDutyRoster(agency).catch(() => []),
        getAlerts().catch(() => []),
      ]);
      if (Array.isArray(rosterRes) && rosterRes.length > 0) {
        const unit = rosterRes.find((u) => resolveAgency(u.agency) === agency) ?? rosterRes[0];
        setActiveUnit(unit);
        setMissionState(unit.status);
      }
      setAlerts(Array.isArray(alertsRes) ? alertsRes.slice(0, 12) : []);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to load radio feed.',
        'error'
      );
    } finally {
      setIsLoadingAlerts(false);
      setIsRefreshing(false);
    }
  }, [agency, showToast]);

  useEffect(() => {
    void loadCommsData();
    return () => {
      if (pttTimerRef.current) clearInterval(pttTimerRef.current);
    };
  }, [loadCommsData]);

  const handleSelectMissionState = async (next: DutyStatus): Promise<void> => {
    if (isUpdatingDuty) return;
    setIsUpdatingDuty(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateDutyStatus(next, activeUnit?.id, activeUnit?.unitCode);
      setMissionState(next);
      showToast(`Mission state synced: ${formatMissionStatusLabel(next)}`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update mission state.',
        'error'
      );
    } finally {
      setIsUpdatingDuty(false);
    }
  };

  const handlePttPressIn = (): void => {
    setIsPttActive(true);
    setPttSeconds(0);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (pttTimerRef.current) clearInterval(pttTimerRef.current);
    pttTimerRef.current = setInterval(() => {
      setPttSeconds((s) => s + 1);
    }, 1000);
  };

  const handlePttPressOut = (): void => {
    if (!isPttActive) return;
    setIsPttActive(false);
    if (pttTimerRef.current) {
      clearInterval(pttTimerRef.current);
      pttTimerRef.current = null;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    setLastTxStamp(`TX ${pttSeconds}s logged at ${hh}:${mm}:${ss}`);
  };

  const toggleGearItem = (item: string): void => {
    void Haptics.selectionAsync();
    setCheckedGear((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleConfirmMayday = async (): Promise<void> => {
    if (isSendingMayday) return;
    setIsSendingMayday(true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    try {
      await createMedicDispatchRequest({
        incidentTitle: `CREW MAYDAY SOS - ${activeUnit?.unitCode || agency}`,
        category: 'Emergency Dispatch',
        severity: 'Critical',
        location: locationLabel || 'Katipunan Municipal Sector',
        latitude: coords.latitude,
        longitude: coords.longitude,
        originUnit: agency,
        targetUnit: 'LDRRMO',
        responderName: session?.fullName || `${agency} Field Crew`,
        direction: 'MEDIC_REQUEST',
        status: 'PENDING',
        notes: `CREW MAYDAY DISTRESS TRIGGERED by ${session?.fullName || agency} at ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}. Immediate tactical extraction requested.`,
      });
      setMaydayArmed(false);
      showToast('CREW MAYDAY SOS DISPATCHED TO LDRRMO COMMAND.', 'error');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to transmit Mayday SOS.',
        'error'
      );
    } finally {
      setIsSendingMayday(false);
    }
  };

  const unreadAlertsCount = useMemo<number>(
    () => alerts.filter((a) => !a.isRead).length,
    [alerts]
  );

  const handleMarkAlertRead = async (alertId: string): Promise<void> => {
    if (!alertId || markingAlertId || isMarkingAllRead) return;
    setMarkingAlertId(alertId);
    void Haptics.selectionAsync();
    try {
      await markAlertRead(alertId);
      setAlerts((prev) =>
        prev.map((item) => (item.id === alertId ? { ...item, isRead: true } : item))
      );
      void refreshBootstrap();
      showToast('Alert marked as read.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to mark alert as read.',
        'error'
      );
    } finally {
      setMarkingAlertId(null);
    }
  };

  const handleMarkAllAlertsRead = async (): Promise<void> => {
    if (isMarkingAllRead || unreadAlertsCount === 0) return;
    setIsMarkingAllRead(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await markAllAlertsRead();
      setAlerts((prev) => prev.map((item) => ({ ...item, isRead: true })));
      void refreshBootstrap();
      showToast('All tactical alerts marked as read.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to mark all alerts as read.',
        'error'
      );
    } finally {
      setIsMarkingAllRead(false);
    }
  };

  const gearReadyPct = useMemo<number>(
    () =>
      gearList.length > 0
        ? Math.round((checkedGear.length / gearList.length) * 100)
        : 0,
    [checkedGear.length, gearList.length]
  );

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title="TACTICAL COMMS"
        subtitle={RADIO_CHANNELS[agency]}
        rightElement={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh comms alerts"
            onPress={() => {
              setIsRefreshing(true);
              void loadCommsData(true);
            }}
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
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              void loadCommsData(true);
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Mission State 2x2 Selector */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeading, { fontSize: layout.fluidSm }]}>
            UNIT MISSION STATE
          </Text>
          <View style={[styles.gridRow, layout.isCompactPhone && styles.compactColumn]}>
            {MISSION_OPTIONS.slice(0, 2).map((opt) => {
              const active = missionState === opt.status;
              return (
                <Pressable
                  key={opt.status}
                  accessibilityRole="button"
                  disabled={isUpdatingDuty}
                  onPress={() => void handleSelectMissionState(opt.status)}
                  style={({ pressed }) => [
                    styles.missionTile,
                    layout.isCompactPhone && styles.compactFullWidth,
                    active && styles.missionTileActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.missionTitle,
                      { fontSize: layout.fluidBase },
                      active && styles.missionTitleActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text
                    style={[
                      styles.missionSub,
                      { fontSize: layout.fluidXs },
                      active && styles.missionSubActive,
                    ]}
                  >
                    {opt.sub}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[styles.gridRow, layout.isCompactPhone && styles.compactColumn]}>
            {MISSION_OPTIONS.slice(2, 4).map((opt) => {
              const active = missionState === opt.status;
              return (
                <Pressable
                  key={opt.status}
                  accessibilityRole="button"
                  disabled={isUpdatingDuty}
                  onPress={() => void handleSelectMissionState(opt.status)}
                  style={({ pressed }) => [
                    styles.missionTile,
                    layout.isCompactPhone && styles.compactFullWidth,
                    active && styles.missionTileActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.missionTitle,
                      { fontSize: layout.fluidBase },
                      active && styles.missionTitleActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text
                    style={[
                      styles.missionSub,
                      { fontSize: layout.fluidXs },
                      active && styles.missionSubActive,
                    ]}
                  >
                    {opt.sub}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Interactive PTT Hold Pad */}
        <ClayCard style={styles.pttCard}>
          <View style={styles.pttHeader}>
            <Radio size={16} color={COLORS.surfaceHigh} />
            <Text style={[styles.pttChannel, { fontSize: layout.fluidXs }]}>
              {RADIO_CHANNELS[agency]}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Push to talk hold button"
            onPressIn={handlePttPressIn}
            onPressOut={handlePttPressOut}
            style={({ pressed }) => [
              styles.pttPad,
              { minHeight: layout.isCompactPhone ? 96 : 112 },
              (isPttActive || pressed) && styles.pttPadActive,
            ]}
          >
            <Mic
              size={34}
              color={isPttActive ? COLORS.ivoryCard : COLORS.surfaceHigh}
            />
            <Text
              style={[
                styles.pttLabel,
                { fontSize: layout.fluidBase },
                isPttActive && styles.pttLabelActive,
              ]}
            >
              {isPttActive ? `TRANSMITTING (${pttSeconds}s)` : 'HOLD TO TRANSMIT'}
            </Text>
          </Pressable>

          <Text style={[styles.pttStatusText, { fontSize: layout.fluidXs }]}>
            {lastTxStamp || 'Hold to transmit radio'}
          </Text>
        </ClayCard>

        {/* Alert / Radio Feed */}
        <View style={styles.sectionBlock}>
          <View style={styles.feedHeader}>
            <View style={styles.feedHeaderLeft}>
              <Text style={[styles.sectionHeading, { fontSize: layout.fluidSm }]}>
                RADIO & COMMAND ALERTS
              </Text>
              <StatusPill
                label={
                  unreadAlertsCount > 0
                    ? `${unreadAlertsCount} UNREAD`
                    : `${alerts.length} LOGS`
                }
                tone={unreadAlertsCount > 0 ? 'warning' : 'info'}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark all alerts read"
              disabled={isMarkingAllRead || unreadAlertsCount === 0}
              onPress={() => void handleMarkAllAlertsRead()}
              style={({ pressed }) => [
                styles.markAllBtn,
                (isMarkingAllRead || unreadAlertsCount === 0) && styles.markAllBtnDisabled,
                pressed && styles.pressed,
              ]}
            >
              <CheckCheck size={14} color={COLORS.ivoryCard} />
              <Text style={[styles.markAllText, { fontSize: layout.fluidXs }]}>
                {isMarkingAllRead ? 'SAVING...' : 'Mark All Read'}
              </Text>
            </Pressable>
          </View>

          {isLoadingAlerts ? (
            <ActivityIndicator color={COLORS.primary} />
          ) : alerts.length === 0 ? (
            <View style={styles.emptyFeedBox}>
              <Text style={[styles.emptyFeedText, { fontSize: layout.fluidSm }]}>
                No active radio alerts
              </Text>
            </View>
          ) : (
            alerts.map((alert) => {
              const isMarkingThis = markingAlertId === alert.id;
              return (
                <Pressable
                  key={alert.id}
                  accessibilityRole="button"
                  disabled={alert.isRead || isMarkingThis}
                  onPress={() => void handleMarkAlertRead(alert.id)}
                  style={({ pressed }) => [pressed && !alert.isRead && styles.pressed]}
                >
                  <ClayCard
                    style={[
                      styles.alertCard,
                      !alert.isRead && styles.alertCardUnread,
                    ]}
                  >
                    <View style={styles.alertTop}>
                      <Text style={[styles.alertRef, { fontSize: layout.fluidXs }]}>
                        {alert.referenceCode || 'ALERT'}
                      </Text>
                      <View style={styles.alertMetaRight}>
                        <Text style={[styles.alertSeverity, { fontSize: layout.fluidXs }]}>
                          {(alert.severity || 'INFO').toUpperCase()}
                        </Text>
                        <StatusPill
                          label={alert.isRead ? 'READ' : 'UNREAD'}
                          tone={alert.isRead ? 'neutral' : 'warning'}
                        />
                      </View>
                    </View>
                    <Text style={[styles.alertTitle, { fontSize: layout.fluidBase }]}>
                      {alert.title}
                    </Text>
                    <Text
                      style={[styles.alertMessage, { fontSize: layout.fluidSm }]}
                      numberOfLines={3}
                    >
                      {alert.message}
                    </Text>
                    {!alert.isRead && (
                      <View style={styles.alertFooterRow}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={isMarkingThis}
                          onPress={() => void handleMarkAlertRead(alert.id)}
                          style={({ pressed }) => [
                            styles.markReadBtn,
                            pressed && styles.pressed,
                          ]}
                        >
                          <CheckCheck size={14} color={COLORS.onPrimary} />
                          <Text style={[styles.markReadBtnText, { fontSize: layout.fluidXs }]}>
                            {isMarkingThis ? 'MARKING...' : 'Mark Read'}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </ClayCard>
                </Pressable>
              );
            })
          )}
        </View>

        {/* Rapid Gear Readiness Checklist */}
        <ClayCard style={styles.gearCard}>
          <View style={styles.gearHeader}>
            <Text style={[styles.gearTitle, { fontSize: layout.fluidSm }]}>
              RAPID GEAR READINESS ({agency})
            </Text>
            <Text style={[styles.gearPct, { fontSize: layout.fluidSm }]}>
              {gearReadyPct}%
            </Text>
          </View>
          {gearList.map((item) => {
            const checked = checkedGear.includes(item);
            return (
              <Pressable
                key={item}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                onPress={() => toggleGearItem(item)}
                style={({ pressed }) => [styles.gearRow, pressed && styles.pressed]}
              >
                {checked ? (
                  <CheckSquare size={20} color={COLORS.successDark} />
                ) : (
                  <Square size={20} color={COLORS.ivorySubtleInk} />
                )}
                <Text
                  style={[
                    styles.gearItemText,
                    { fontSize: layout.fluidSm },
                    checked && styles.gearItemChecked,
                  ]}
                >
                  {item}
                </Text>
              </Pressable>
            );
          })}
        </ClayCard>

        {/* Guarded Crew Mayday SOS */}
        <View style={styles.maydayWrap}>
          {!maydayArmed ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                setMaydayArmed(true);
              }}
              style={({ pressed }) => [styles.maydayArmBtn, pressed && styles.pressed]}
            >
              <ShieldAlert size={20} color={COLORS.ivoryCard} />
              <Text style={[styles.maydayBtnText, { fontSize: layout.fluidBase }]}>
                ARM CREW MAYDAY SOS
              </Text>
            </Pressable>
          ) : (
            <ClayCard style={styles.maydayConfirmCard}>
              <View style={styles.maydayWarnRow}>
                <AlertTriangle size={20} color={COLORS.errorContainer} />
                <Text style={[styles.maydayConfirmTitle, { fontSize: layout.fluidBase }]}>
                  CONFIRM CREW MAYDAY EXTRACTION?
                </Text>
              </View>
              <Text style={[styles.maydayConfirmSub, { fontSize: layout.fluidSm }]}>
                Transmits Critical GPS distress request directly to LDRRMO Command.
              </Text>
              <View
                style={[
                  styles.maydayDualRow,
                  layout.isCompactPhone && styles.compactColumn,
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMaydayArmed(false)}
                  style={({ pressed }) => [
                    styles.maydayCancelBtn,
                    layout.isCompactPhone && styles.compactFullWidth,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.maydayCancelText, { fontSize: layout.fluidSm }]}>
                    CANCEL
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isSendingMayday}
                  onPress={() => void handleConfirmMayday()}
                  style={({ pressed }) => [
                    styles.maydayFireBtn,
                    layout.isCompactPhone && styles.compactFullWidth,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.maydayBtnText, { fontSize: layout.fluidSm }]}>
                    {isSendingMayday ? 'SENDING...' : 'CONFIRM MAYDAY'}
                  </Text>
                </Pressable>
              </View>
            </ClayCard>
          )}
        </View>
      </ScrollView>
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
  sectionBlock: {
    gap: SPACING.xs,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    color: COLORS.textMutedOnDark,
  },
  gridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  compactColumn: {
    flexDirection: 'column',
  },
  compactFullWidth: {
    flex: 0,
    width: '100%',
  },
  missionTile: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN + 16,
    backgroundColor: COLORS.surfaceContainer,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    borderColor: COLORS.surfaceHighest,
    padding: SPACING.sm,
    justifyContent: 'center',
    gap: 2,
  },
  missionTileActive: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.primary,
  },
  missionTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.textOnDark,
  },
  missionTitleActive: {
    color: COLORS.ivoryInk,
  },
  missionSub: {
    fontSize: 12,
    color: COLORS.textMutedOnDark,
  },
  missionSubActive: {
    color: COLORS.ivorySubtleInk,
  },
  pttCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  pttHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pttChannel: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.surfaceHigh,
    flexShrink: 1,
  },
  pttPad: {
    width: '100%',
    minHeight: 112,
    borderRadius: RADII.xl,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 2,
    borderColor: COLORS.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pttPadActive: {
    backgroundColor: COLORS.errorContainer,
    borderColor: COLORS.primary,
  },
  pttLabel: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.8,
  },
  pttLabelActive: {
    color: COLORS.ivoryCard,
  },
  pttStatusText: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
    textAlign: 'center',
  },
  feedHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  feedHeaderLeft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
    flex: 1,
    minWidth: 0,
  },
  markAllBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceHigh,
    borderWidth: 1,
    borderColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  markAllBtnDisabled: {
    opacity: 0.45,
  },
  markAllText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  emptyFeedBox: {
    padding: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceLow,
  },
  emptyFeedText: {
    fontSize: 13,
    color: COLORS.textMutedOnDark,
  },
  alertCard: {
    backgroundColor: COLORS.surfaceContainer,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceHighest,
    padding: SPACING.md,
    gap: 4,
  },
  alertCardUnread: {
    borderColor: COLORS.warning,
    borderLeftWidth: 4,
  },
  alertTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  alertMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  alertRef: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.primary,
    flexShrink: 1,
  },
  alertSeverity: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.tertiary,
  },
  alertTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  alertMessage: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textMutedOnDark,
  },
  alertFooterRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 6,
  },
  markReadBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  markReadBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.onPrimary,
  },
  gearCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  gearHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.xs,
    marginBottom: 4,
  },
  gearTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.surfaceHigh,
  },
  gearPct: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.successDark,
  },
  gearRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 4,
  },
  gearItemText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  gearItemChecked: {
    color: COLORS.successDark,
    fontWeight: '800',
  },
  maydayWrap: {
    paddingTop: SPACING.xs,
  },
  maydayArmBtn: {
    minHeight: TOUCH_MIN + 8,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.errorContainer,
    borderWidth: 1.5,
    borderColor: COLORS.error,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  maydayBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.6,
  },
  maydayConfirmCard: {
    backgroundColor: COLORS.lightRoseSoftBg,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    borderWidth: 2,
    borderColor: COLORS.errorContainer,
    gap: SPACING.sm,
  },
  maydayWarnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  maydayConfirmTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.errorContainer,
  },
  maydayConfirmSub: {
    fontSize: 12,
    color: COLORS.ivoryInk,
  },
  maydayDualRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  maydayCancelBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  maydayCancelText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  maydayFireBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  pressed: {
    opacity: 0.8,
  },
});

export default ResponderCommsScreen;
