// [Layer: Components/Tactical]
// DispatchOrderCard.tsx -- Warm Ivory & Crimson Clay tactical card for Admin Orders and Unit Backup Requests.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis.

import React from 'react';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  CornerUpLeft,
  MapPin,
  Navigation,
  Radio,
  ShieldAlert,
  XCircle,
} from 'lucide-react-native';
import { ClayCard } from '@/Shared/ClayCard';
import { ClayButton } from '@/Shared/ClayButton';
import { StatusPill, type StatusPillTone } from '@/Shared/StatusPill';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/LayoutStyles/tokens';
import type { DispatchRequestRecord } from '@/Types/contracts';
import {
  calculateDynamicEtaMinutes,
  calculateHaversineDistanceKm,
} from '@/Libs/Domain/mapAccuracy';
import { isTerminalDispatchStatus } from '@/Libs/Domain/dispatchStateHelpers';

export interface DispatchOrderCardProps {
  record: DispatchRequestRecord;
  unitCoords?: { latitude: number; longitude: number } | null;
  busy?: boolean;
  onAccept?: (record: DispatchRequestRecord) => void;
  onDecline?: (record: DispatchRequestRecord) => void;
  onMarkArrived?: (record: DispatchRequestRecord) => void;
  onOpenNav?: (record: DispatchRequestRecord) => void;
  onOpenClosure?: (record: DispatchRequestRecord) => void;
}

const formatTimestamp = (iso?: string | null): string => {
  if (!iso) return 'Just now';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  const date = new Date(parsed);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${date.toLocaleDateString()} ${hh}:${mm}`;
};

const resolveSeverityColor = (severity: string): string => {
  const norm = severity.trim().toUpperCase();
  if (norm === 'CRITICAL') return COLORS.errorContainer;
  if (norm === 'HIGH') return COLORS.agencyFire;
  if (norm === 'MEDIUM') return COLORS.warningDark;
  return COLORS.successDark;
};

const resolveStatusTone = (status: string): StatusPillTone => {
  const upper = status.trim().toUpperCase();
  if (upper === 'DEPLOY' || upper === 'DISPATCHED' || upper === 'ACCEPTED') {
    return 'info';
  }
  if (upper === 'RESPONDED' || upper === 'CLOSED') {
    return 'success';
  }
  if (upper === 'DECLINED' || upper === 'CANCELLED') {
    return 'danger';
  }
  if (upper === 'TO BE DEPLOYED' || upper === 'APPROVED') {
    return 'warning';
  }
  return 'neutral';
};

export const DispatchOrderCard = ({
  record,
  unitCoords,
  busy = false,
  onAccept,
  onDecline,
  onMarkArrived,
  onOpenNav,
  onOpenClosure,
}: DispatchOrderCardProps): React.ReactElement => {
  const layout = useResponsiveLayout();
  const upperStatus = (record.status || 'PENDING').trim().toUpperCase();
  const isAdminOrder = record.direction === 'ADMIN_ORDER';
  const isTerminal = isTerminalDispatchStatus(upperStatus);

  const canRespondToOrder =
    isAdminOrder &&
    (upperStatus === 'TO BE DEPLOYED' || upperStatus === 'PENDING' || upperStatus === 'APPROVED');

  const isEnRoute =
    upperStatus === 'DEPLOY' || upperStatus === 'DISPATCHED' || upperStatus === 'ACCEPTED';
  const isOnScene = upperStatus === 'RESPONDED';

  const hasValidTargetCoords =
    Number.isFinite(record.latitude) &&
    Number.isFinite(record.longitude) &&
    !(record.latitude === 0 && record.longitude === 0);

  const distanceKm =
    unitCoords && hasValidTargetCoords
      ? calculateHaversineDistanceKm(
          unitCoords.latitude,
          unitCoords.longitude,
          record.latitude,
          record.longitude
        )
      : null;

  const etaMinutes = distanceKm !== null ? calculateDynamicEtaMinutes(distanceKm) : null;

  return (
    <ClayCard
      variant="ivory"
      style={[
        styles.card,
        {
          padding: layout.fluidPad,
          gap: layout.fluidGap,
          maxWidth: layout.contentMaxWidth,
          width: '100%',
          alignSelf: 'center',
        },
      ]}
    >
      <View style={[styles.headerRow, { gap: layout.fluidGap }]}>
        <View style={[styles.badgeCluster, { gap: layout.fluidGap * 0.6 }]}>
          <View
            style={[
              styles.directionBadge,
              {
                backgroundColor: isAdminOrder ? COLORS.surfaceHigh : COLORS.ivoryWell,
              },
            ]}
          >
            {isAdminOrder ? (
              <ShieldAlert size={13} color={COLORS.ivoryCard} />
            ) : (
              <Radio size={13} color={COLORS.ivoryInk} />
            )}
            <Text
              style={[
                styles.directionText,
                {
                  fontSize: layout.fluidXs,
                  color: isAdminOrder ? COLORS.ivoryCard : COLORS.ivoryInk,
                },
              ]}
              numberOfLines={1}
            >
              {isAdminOrder ? 'ADMIN ORDER' : 'UNIT REQUEST'}
            </Text>
          </View>

          <View
            style={[
              styles.severityBadge,
              { backgroundColor: resolveSeverityColor(record.severity) },
            ]}
          >
            <AlertTriangle size={12} color={COLORS.ivoryCard} />
            <Text style={[styles.severityText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
              {(record.severity || 'HIGH').toUpperCase()}
            </Text>
          </View>
        </View>

        <StatusPill
          label={upperStatus === 'PENDING' ? 'SUBMITTED' : upperStatus}
          tone={resolveStatusTone(upperStatus)}
        />
      </View>

      <View style={[styles.codeRow, { gap: layout.fluidGap }]}>
        <Text style={[styles.requestCode, { fontSize: layout.fluidXs }]} numberOfLines={1}>
          {record.requestCode || record.id.slice(0, 8)}
        </Text>
        <View style={styles.routePill}>
          <Text style={[styles.routeText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
            {record.originUnit || 'UNIT'} {'->'} {record.targetUnit || 'LDRRMO'}
          </Text>
        </View>
      </View>

      <Text style={[styles.title, { fontSize: layout.fluidBase }]}>
        {record.title || 'Tactical Dispatch Order'}
      </Text>

      {Boolean(record.description) && (
        <Text style={[styles.description, { fontSize: layout.fluidSm }]} numberOfLines={3}>
          {record.description}
        </Text>
      )}

      <View
        style={[
          styles.metaWell,
          {
            padding: layout.isCompactPhone ? SPACING.xs + 2 : SPACING.sm,
            gap: layout.fluidGap * 0.6,
          },
        ]}
      >
        <View style={styles.metaRow}>
          <MapPin size={15} color={COLORS.surfaceHigh} />
          <Text style={[styles.metaText, { fontSize: layout.fluidSm }]} numberOfLines={2}>
            {record.locationLabel || 'Katipunan Municipal Sector'}
          </Text>
        </View>

        <View
          style={[
            styles.telemetrySplit,
            layout.gridColumns >= 2 && styles.telemetryMultiCol,
            { gap: layout.fluidGap * 0.6 },
          ]}
        >
          <View style={styles.metaInline}>
            <Clock size={14} color={COLORS.ivorySubtleInk} />
            <Text style={[styles.metaSubtle, { fontSize: layout.fluidXs }]}>
              {formatTimestamp(record.createdAtUtc)}
            </Text>
          </View>

          {distanceKm !== null && etaMinutes !== null && (
            <View style={styles.metaInline}>
              <Compass size={14} color={COLORS.surfaceHigh} />
              <Text style={[styles.metaBold, { fontSize: layout.fluidXs }]}>
                {distanceKm.toFixed(2)} km ({etaMinutes} min)
              </Text>
            </View>
          )}
        </View>

        <Text style={[styles.requesterText, { fontSize: layout.fluidXs }]}>
          Requested by: {record.requestedByName || 'Command Center'}
          {record.respondedByName ? ` | Handler: ${record.respondedByName}` : ''}
        </Text>
      </View>

      {upperStatus === 'DECLINED' && Boolean(record.declineReason?.trim()) && (
        <View style={styles.declineReasonWell}>
          <View style={styles.declineReasonHeader}>
            <View style={styles.declineReasonTitleRow}>
              <XCircle size={14} color={COLORS.lightRoseInk} />
              <Text style={[styles.declineReasonLabel, { fontSize: layout.fluidXs }]}>
                DECLINE REASON
              </Text>
            </View>
            {Boolean(record.isAutoDeclined) && (
              <View style={styles.autoDeclinedBadge}>
                <CornerUpLeft size={11} color={COLORS.lightAmberInk} />
                <Text style={[styles.autoDeclinedBadgeText, { fontSize: layout.fluidXs }]}>
                  Auto-declined
                </Text>
              </View>
            )}
          </View>
          <Text style={[styles.declineReasonBody, { fontSize: layout.fluidSm }]}>
            {record.declineReason?.trim()}
          </Text>
          {Boolean(record.declinedAtUtc) && (
            <Text style={[styles.declineReasonMeta, { fontSize: layout.fluidXs }]}>
              Logged: {formatTimestamp(record.declinedAtUtc)}
            </Text>
          )}
        </View>
      )}

      {!isTerminal && (
        <View style={[styles.actionsColumn, { gap: layout.fluidGap * 0.6 }]}>
          {canRespondToOrder && (
            <View
              style={[
                styles.dualActionRow,
                {
                  flexDirection: layout.isCompactPhone ? 'column' : 'row',
                  alignItems: layout.isCompactPhone ? 'stretch' : 'center',
                  gap: layout.fluidGap,
                },
              ]}
            >
              {onAccept && (
                <View
                  style={
                    layout.isCompactPhone ? styles.fullWidthAction : styles.flexAction
                  }
                >
                  <ClayButton
                    title={busy ? 'ENGAGING...' : 'ACCEPT'}
                    onPress={() => onAccept(record)}
                    disabled={busy}
                  />
                </View>
              )}
              {onDecline && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => onDecline(record)}
                  style={({ pressed }) => [
                    styles.declineButton,
                    { minHeight: layout.touchMin },
                    layout.isCompactPhone && styles.fullWidthAction,
                    pressed && styles.pressedState,
                    busy && styles.disabledState,
                  ]}
                >
                  <XCircle size={16} color={COLORS.errorContainer} />
                  <Text style={[styles.declineText, { fontSize: layout.fluidSm }]}>DECLINE</Text>
                </Pressable>
              )}
            </View>
          )}

          {(isEnRoute || isOnScene) && (
            <View
              style={[
                styles.dualActionRow,
                {
                  flexDirection: layout.isCompactPhone ? 'column' : 'row',
                  alignItems: layout.isCompactPhone ? 'stretch' : 'center',
                  gap: layout.fluidGap,
                },
              ]}
            >
              {isEnRoute && onMarkArrived && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => onMarkArrived(record)}
                  style={({ pressed }) => [
                    styles.arrivedButton,
                    { minHeight: layout.touchMin },
                    layout.isCompactPhone && styles.fullWidthAction,
                    pressed && styles.pressedState,
                    busy && styles.disabledState,
                  ]}
                >
                  <CheckCircle2 size={16} color={COLORS.ivoryCard} />
                  <Text style={[styles.arrivedText, { fontSize: layout.fluidSm }]}>
                    {busy ? 'UPDATING...' : 'Mark Responded'}
                  </Text>
                </Pressable>
              )}

              {onOpenNav && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpenNav(record)}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    { minHeight: layout.touchMin },
                    layout.isCompactPhone && styles.fullWidthAction,
                    pressed && styles.pressedState,
                  ]}
                >
                  <Navigation size={15} color={COLORS.ivoryInk} />
                  <Text style={[styles.secondaryText, { fontSize: layout.fluidSm }]}>
                    Map Radar
                  </Text>
                </Pressable>
              )}

              {onOpenClosure && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpenClosure(record)}
                  style={({ pressed }) => [
                    styles.closureButton,
                    { minHeight: layout.touchMin },
                    layout.isCompactPhone && styles.fullWidthAction,
                    pressed && styles.pressedState,
                  ]}
                >
                  <CheckCircle2 size={15} color={COLORS.ivoryCard} />
                  <Text style={[styles.closureText, { fontSize: layout.fluidSm }]}>
                    {isOnScene ? 'Close / Evidence' : 'Submit Closure'}
                  </Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      )}
    </ClayCard>
  );
};

const styles = StyleSheet.create({
  card: {
    minWidth: 0,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    gap: SPACING.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    flexWrap: 'wrap',
  },
  badgeCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    flexShrink: 1,
    gap: SPACING.xs,
    flexWrap: 'wrap',
  },
  directionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.sm,
  },
  directionText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  severityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.sm,
  },
  severityText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  requestCode: {
    minWidth: 0,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.surfaceHigh,
    fontFamily: 'monospace',
  },
  routePill: {
    minWidth: 0,
    flexShrink: 1,
    backgroundColor: COLORS.ivoryWell,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  routeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  title: {
    minWidth: 0,
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  description: {
    minWidth: 0,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.ivorySubtleInk,
  },
  metaWell: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    minWidth: 0,
    gap: 6,
  },
  metaText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  telemetrySplit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  telemetryMultiCol: {
    justifyContent: 'flex-start',
  },
  metaInline: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: 5,
  },
  metaSubtle: {
    minWidth: 0,
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  metaBold: {
    minWidth: 0,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.surfaceHigh,
  },
  requesterText: {
    minWidth: 0,
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  declineReasonWell: {
    backgroundColor: COLORS.lightRoseSoftBg,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 5,
  },
  declineReasonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  declineReasonTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  declineReasonLabel: {
    fontWeight: '900',
    color: COLORS.lightRoseInk,
    letterSpacing: 0.4,
  },
  autoDeclinedBadge: {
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
  autoDeclinedBadgeText: {
    fontWeight: '800',
    color: COLORS.lightAmberInk,
  },
  declineReasonBody: {
    fontWeight: '600',
    color: COLORS.ivoryInk,
    lineHeight: 18,
  },
  declineReasonMeta: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  actionsColumn: {
    marginTop: SPACING.xs,
    gap: SPACING.xs,
  },
  dualActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  flexAction: {
    flex: 1,
    minWidth: 150,
  },
  fullWidthAction: {
    width: '100%',
    minWidth: 0,
  },
  declineButton: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    borderColor: COLORS.errorContainer,
    backgroundColor: COLORS.ivoryCream,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  declineText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.errorContainer,
  },
  arrivedButton: {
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
  arrivedText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  secondaryButton: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  closureButton: {
    flex: 1,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  closureText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  pressedState: {
    opacity: 0.82,
  },
  disabledState: {
    opacity: 0.5,
  },
});

export default DispatchOrderCard;
