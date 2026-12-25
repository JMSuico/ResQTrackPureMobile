// [Layer: Components/Tactical]
// DeclineDispatchModal.tsx -- Warm Ivory & Cherry Clay confirmation modal for declining dispatch orders
// with mandatory sanitized reason (5..500 chars), quick-select reason chips, and wrong-agency auto-decline rerouting.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useMemo, useState } from 'react';
import {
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
import {
  AlertTriangle,
  Check,
  CornerUpLeft,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react-native';
import { ClayCard } from '@/Shared/ClayCard';
import { ClayButton } from '@/Shared/ClayButton';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';

export interface DeclineDispatchConfirmPayload {
  declineReason: string;
  isAutoDeclined: boolean;
}

export interface DeclineDispatchModalProps {
  visible: boolean;
  orderTitle: string;
  orderCode?: string;
  targetUnit?: string;
  callerUnit?: string;
  category?: string | null;
  submitting?: boolean;
  errorMessage?: string | null;
  onCancel: () => void;
  onConfirm: (payload: DeclineDispatchConfirmPayload) => Promise<void> | void;
}

export interface AgencyApplicabilityEvaluation {
  isWrongAgencyMismatch: boolean;
  recommendedReason: string;
  normalizedCallerUnit: string;
  normalizedTargetUnit: string;
  expectedCategoryAgency: string | null;
}

const MIN_DECLINE_REASON_LENGTH = 5;
const MAX_DECLINE_REASON_LENGTH = 500;

const QUICK_DECLINE_REASON_CHIPS: readonly string[] = [
  'Unit currently engaged',
  'Vehicle/equipment unavailable',
  'Insufficient crew',
  'Not applicable to this agency',
  'Duplicate request',
  'Accidental tap / other',
];

const normalizeAgencyUnit = (rawUnit?: string | null): string => {
  const cleaned = (rawUnit || '').trim().toUpperCase();
  if (!cleaned || cleaned === 'NONE') return '';

  if (cleaned.includes('FIRE') || cleaned.includes('BFP')) return 'FIRE';
  if (
    cleaned.includes('RHU') ||
    cleaned.includes('MEDIC') ||
    cleaned.includes('HEALTH') ||
    cleaned.includes('EMS')
  ) {
    return 'RHU';
  }
  if (cleaned.includes('PNP') || cleaned.includes('POLICE') || cleaned.includes('SECURITY')) {
    return 'PNP';
  }
  if (cleaned.includes('LDRRMO') || cleaned.includes('ADMIN') || cleaned.includes('COMMAND')) {
    return 'LDRRMO';
  }

  return cleaned;
};

const resolveSingleCategoryAgency = (category?: string | null): string | null => {
  const normalized = (category || '').trim().toUpperCase();
  if (!normalized) return null;

  if (
    normalized.includes('FIRE') ||
    normalized.includes('ARSON') ||
    normalized.includes('BLAZE')
  ) {
    return 'FIRE';
  }

  if (
    normalized.includes('TRAFFIC') ||
    normalized.includes('ROAD') ||
    normalized.includes('ACCIDENT') ||
    normalized.includes('VEHICULAR') ||
    normalized.includes('COLLISION')
  ) {
    return null;
  }

  if (
    normalized.includes('MEDICAL') ||
    normalized.includes('TRAUMA') ||
    normalized.includes('HEALTH') ||
    normalized.includes('CARDIAC') ||
    normalized.includes('AMBULANCE')
  ) {
    return 'RHU';
  }

  if (
    normalized.includes('CRIME') ||
    normalized.includes('VIOLENCE') ||
    normalized.includes('ROBBERY') ||
    normalized.includes('ASSAULT') ||
    normalized.includes('THEFT') ||
    normalized.includes('SECURITY')
  ) {
    return 'PNP';
  }

  return null;
};

export const evaluateDispatchAgencyApplicability = (
  callerUnit?: string | null,
  targetUnit?: string | null,
  category?: string | null
): AgencyApplicabilityEvaluation => {
  const normalizedCaller = normalizeAgencyUnit(callerUnit);
  const normalizedTarget = normalizeAgencyUnit(targetUnit);
  const expectedCategoryAgency = resolveSingleCategoryAgency(category);
  const isResponderCaller =
    normalizedCaller === 'FIRE' || normalizedCaller === 'RHU' || normalizedCaller === 'PNP';

  if (
    isResponderCaller &&
    normalizedTarget !== '' &&
    normalizedTarget !== 'LDRRMO' &&
    normalizedCaller !== normalizedTarget
  ) {
    return {
      isWrongAgencyMismatch: true,
      recommendedReason: `Not applicable to ${normalizedCaller} agency - dispatch targets ${normalizedTarget}; reroute to LDRRMO Admin.`,
      normalizedCallerUnit: normalizedCaller,
      normalizedTargetUnit: normalizedTarget,
      expectedCategoryAgency,
    };
  }

  if (
    isResponderCaller &&
    expectedCategoryAgency !== null &&
    normalizedCaller !== expectedCategoryAgency
  ) {
    const cleanCategory = (category || '').trim() || 'This incident';
    return {
      isWrongAgencyMismatch: true,
      recommendedReason: `Not applicable to ${normalizedCaller} agency - ${cleanCategory} requires ${expectedCategoryAgency}; reroute to LDRRMO Admin.`,
      normalizedCallerUnit: normalizedCaller,
      normalizedTargetUnit: normalizedTarget,
      expectedCategoryAgency,
    };
  }

  if (
    expectedCategoryAgency !== null &&
    (normalizedTarget === 'FIRE' || normalizedTarget === 'RHU' || normalizedTarget === 'PNP') &&
    normalizedTarget !== expectedCategoryAgency
  ) {
    const cleanCategory = (category || '').trim() || 'This incident';
    return {
      isWrongAgencyMismatch: true,
      recommendedReason: `Not applicable to ${normalizedTarget} agency - ${cleanCategory} requires ${expectedCategoryAgency}; reroute to LDRRMO Admin.`,
      normalizedCallerUnit: normalizedCaller,
      normalizedTargetUnit: normalizedTarget,
      expectedCategoryAgency,
    };
  }

  return {
    isWrongAgencyMismatch: false,
    recommendedReason: '',
    normalizedCallerUnit: normalizedCaller,
    normalizedTargetUnit: normalizedTarget,
    expectedCategoryAgency,
  };
};

const normalizeReasonForSubmission = (raw: string): string =>
  raw.replace(/\s+/g, ' ').trim();

const DeclineDispatchModalBody = ({
  orderTitle,
  orderCode,
  targetUnit,
  callerUnit,
  category,
  submitting = false,
  errorMessage = null,
  onCancel,
  onConfirm,
}: DeclineDispatchModalProps): React.ReactElement => {
  const layout = useResponsiveLayout();

  const applicability = useMemo(
    () => evaluateDispatchAgencyApplicability(callerUnit, targetUnit, category),
    [callerUnit, targetUnit, category]
  );

  const [reasonDraft, setReasonDraft] = useState<string>(() =>
    applicability.isWrongAgencyMismatch ? applicability.recommendedReason : ''
  );
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);

  const normalizedReason = normalizeReasonForSubmission(reasonDraft);
  const charCount = normalizedReason.length;
  const isTooShort = charCount < MIN_DECLINE_REASON_LENGTH;
  const isTooLong = charCount > MAX_DECLINE_REASON_LENGTH;
  const isValidReason = !isTooShort && !isTooLong;

  const isTargetUnitMismatchForResponder =
    applicability.isWrongAgencyMismatch &&
    Boolean(applicability.normalizedCallerUnit) &&
    applicability.normalizedCallerUnit !== 'LDRRMO' &&
    Boolean(applicability.normalizedTargetUnit) &&
    applicability.normalizedTargetUnit !== 'LDRRMO' &&
    applicability.normalizedCallerUnit !== applicability.normalizedTargetUnit;

  const handleClose = (): void => {
    if (submitting) return;
    onCancel();
  };

  const handleSelectChip = (chip: string): void => {
    if (submitting) return;
    setHasInteracted(true);
    if (chip === 'Not applicable to this agency' && applicability.recommendedReason) {
      setReasonDraft(applicability.recommendedReason.slice(0, MAX_DECLINE_REASON_LENGTH));
      return;
    }
    setReasonDraft(chip);
  };

  const handleManualConfirm = (): void => {
    setHasInteracted(true);
    if (!isValidReason || submitting) return;
    void onConfirm({
      declineReason: normalizedReason,
      isAutoDeclined: isTargetUnitMismatchForResponder,
    });
  };

  const handleAutoDeclineReroute = (): void => {
    if (submitting) return;
    const autoReason =
      applicability.recommendedReason ||
      'Not applicable to this agency - reroute to LDRRMO Admin.';
    void onConfirm({
      declineReason: autoReason.slice(0, MAX_DECLINE_REASON_LENGTH),
      isAutoDeclined: true,
    });
  };

  const subtitleParts = [
    orderCode ? `Order ${orderCode}` : null,
    targetUnit ? `Target: ${targetUnit}` : null,
    category ? `Category: ${category}` : null,
  ].filter((part): part is string => Boolean(part));

  const counterColor = isTooLong
    ? COLORS.errorContainer
    : isTooShort
      ? COLORS.mutedCherry
      : COLORS.successDark;

  return (
    <KeyboardAvoidingView
      style={[styles.backdrop, { padding: layout.fluidPad }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ClayCard
        variant="ivory"
        style={[
          styles.dialogCard,
          {
            maxWidth: Math.min(layout.contentMaxWidth, 560),
            width: '100%',
            padding: 0,
          },
        ]}
      >
        <View
          style={[
            styles.dialogHeader,
            {
              paddingHorizontal: layout.fluidPad,
              paddingVertical: layout.isCompactPhone ? SPACING.sm + 2 : SPACING.md,
              gap: layout.fluidGap,
            },
          ]}
        >
          <View style={styles.headerTextCol}>
            <View style={styles.eyebrowRow}>
              <ShieldAlert size={13} color={COLORS.surfaceHigh} />
              <Text style={[styles.dialogEyebrow, { fontSize: layout.fluidXs }]}>
                CONFIRM DISPATCH DECLINE
              </Text>
            </View>
            <Text
              style={[styles.dialogTitle, { fontSize: layout.fluidTitle }]}
              numberOfLines={2}
            >
              {orderCode ? `${orderCode} — ${orderTitle || 'Dispatch Order'}` : orderTitle || 'Dispatch Order'}
            </Text>
            {subtitleParts.length > 0 && (
              <Text
                style={[styles.dialogSubtitle, { fontSize: layout.fluidXs }]}
                numberOfLines={2}
              >
                {subtitleParts.join(' · ')}
              </Text>
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close decline dispatch modal"
            disabled={submitting}
            onPress={handleClose}
            style={({ pressed }) => [
              styles.closeBtn,
              { minWidth: layout.touchMin, minHeight: layout.touchMin },
              pressed && styles.pressed,
              submitting && styles.disabledState,
            ]}
          >
            <X size={20} color={COLORS.surfaceHigh} />
          </Pressable>
        </View>

        <ScrollView
          style={styles.scrollArea}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            {
              padding: layout.fluidPad,
              gap: layout.fluidGap,
            },
          ]}
        >
          {/* Target Order Context Well */}
          <View style={styles.summaryWell}>
            <View style={styles.summaryTopRow}>
              <Text style={[styles.summaryEyebrow, { fontSize: layout.fluidXs }]}>
                TARGET DISPATCH ORDER
              </Text>
              {Boolean(orderCode) && (
                <View style={styles.codeBadge}>
                  <Text style={[styles.codeBadgeText, { fontSize: layout.fluidXs }]}>
                    {orderCode}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.summaryTitle, { fontSize: layout.fluidBase }]}>
              {orderTitle || 'Tactical Dispatch Order'}
            </Text>
            <Text style={[styles.summaryHint, { fontSize: layout.fluidXs }]}>
              Declining releases this assignment and records your reason in the command audit trail.
            </Text>
          </View>

          {/* Wrong-Agency Mismatch Notice + One-Tap Auto-Decline Reroute Chip */}
          {applicability.isWrongAgencyMismatch && (
            <View style={styles.mismatchBanner} accessibilityRole="alert">
              <View style={styles.mismatchTopRow}>
                <AlertTriangle size={18} color={COLORS.lightAmberInk} />
                <View style={styles.mismatchCopyCol}>
                  <Text style={[styles.mismatchTitle, { fontSize: layout.fluidXs }]}>
                    WRONG-AGENCY MISMATCH DETECTED
                  </Text>
                  <Text style={[styles.mismatchBody, { fontSize: layout.fluidSm }]}>
                    {applicability.recommendedReason}
                  </Text>
                </View>
              </View>

              <View style={styles.mismatchFooter}>
                <Text style={[styles.mismatchFootHint, { fontSize: layout.fluidXs }]}>
                  Notify LDRRMO Admin immediately for reassignment.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={submitting}
                  onPress={handleAutoDeclineReroute}
                  style={({ pressed }) => [
                    styles.autoRerouteChip,
                    { minHeight: layout.touchMin },
                    pressed && styles.pressed,
                    submitting && styles.disabledState,
                  ]}
                >
                  <CornerUpLeft size={15} color={COLORS.ivoryCard} />
                  <Text style={[styles.autoRerouteChipText, { fontSize: layout.fluidXs }]}>
                    Auto-Decline &amp; Reroute
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Quick-Select Reason Chips */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
              QUICK-SELECT REASON
            </Text>
            <View style={styles.chipsWrap}>
              {QUICK_DECLINE_REASON_CHIPS.map((chip) => {
                const isSelected =
                  normalizedReason.toLowerCase() === chip.toLowerCase() ||
                  (chip === 'Not applicable to this agency' &&
                    applicability.recommendedReason !== '' &&
                    normalizedReason ===
                      normalizeReasonForSubmission(applicability.recommendedReason));

                return (
                  <Pressable
                    key={chip}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    disabled={submitting}
                    onPress={() => handleSelectChip(chip)}
                    style={({ pressed }) => [
                      styles.reasonChip,
                      { minHeight: layout.touchMin },
                      isSelected && styles.reasonChipActive,
                      pressed && styles.pressed,
                      submitting && styles.disabledState,
                    ]}
                  >
                    {isSelected && <Check size={14} color={COLORS.ivoryCard} />}
                    <Text
                      style={[
                        styles.reasonChipText,
                        { fontSize: layout.fluidXs },
                        isSelected && styles.reasonChipTextActive,
                      ]}
                    >
                      {chip}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Mandatory Decline Reason Text Input */}
          <View style={styles.sectionBlock}>
            <View style={styles.labelCounterRow}>
              <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
                DECLINE REASON *
              </Text>
              <Text style={[styles.charCounter, { fontSize: layout.fluidXs, color: counterColor }]}>
                {charCount} / {MAX_DECLINE_REASON_LENGTH}
              </Text>
            </View>

            <TextInput
              multiline
              numberOfLines={4}
              maxLength={MAX_DECLINE_REASON_LENGTH}
              editable={!submitting}
              value={reasonDraft}
              onChangeText={(nextValue: string) => {
                setHasInteracted(true);
                setReasonDraft(nextValue);
              }}
              placeholder="State why your unit cannot accept this dispatch (5 to 500 characters)..."
              placeholderTextColor={COLORS.ivorySubtleInk}
              style={[
                styles.reasonInput,
                { fontSize: layout.fluidBase },
                submitting && styles.disabledState,
              ]}
              textAlignVertical="top"
            />

            {isTooShort && (
              <Text style={[styles.validationHint, { fontSize: layout.fluidXs }]}>
                {hasInteracted
                  ? `At least ${MIN_DECLINE_REASON_LENGTH} characters are required (${MIN_DECLINE_REASON_LENGTH - charCount} more needed).`
                  : `Required: ${MIN_DECLINE_REASON_LENGTH}-${MAX_DECLINE_REASON_LENGTH} characters (tap a quick reason or enter details).`}
              </Text>
            )}
          </View>

          {/* Error Banner */}
          {Boolean(errorMessage) && (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <XCircle size={16} color={COLORS.lightRoseInk} />
              <Text style={[styles.errorBannerText, { fontSize: layout.fluidXs }]}>
                {errorMessage}
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Action Footer */}
        <View
          style={[
            styles.dialogFooter,
            {
              paddingHorizontal: layout.fluidPad,
              paddingVertical: SPACING.sm + 4,
              flexDirection: layout.isCompactPhone ? 'column-reverse' : 'row',
              gap: layout.fluidGap * 0.8,
            },
          ]}
        >
          <View style={layout.isCompactPhone ? styles.fullWidthBtn : styles.flexBtn}>
            <ClayButton
              title="Cancel"
              variant="ivory"
              disabled={submitting}
              onPress={handleClose}
            />
          </View>
          <View style={layout.isCompactPhone ? styles.fullWidthBtn : styles.flexBtn}>
            <ClayButton
              title={submitting ? 'Declining...' : 'Confirm Decline'}
              variant="danger"
              loading={submitting}
              disabled={!isValidReason || submitting}
              icon={<XCircle size={16} color={COLORS.textOnDark} />}
              onPress={handleManualConfirm}
            />
          </View>
        </View>
      </ClayCard>
    </KeyboardAvoidingView>
  );
};

export const DeclineDispatchModal = (
  props: DeclineDispatchModalProps
): React.ReactElement => {
  const contextKey = `${props.orderCode ?? ''}|${props.orderTitle}|${props.targetUnit ?? ''}|${props.callerUnit ?? ''}|${props.category ?? ''}`;

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!props.submitting) {
          props.onCancel();
        }
      }}
    >
      {props.visible ? <DeclineDispatchModalBody key={contextKey} {...props} /> : null}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  dialogCard: {
    maxHeight: '90%',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    overflow: 'hidden',
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryBeige,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dialogEyebrow: {
    fontWeight: '900',
    color: COLORS.mutedCherry,
    letterSpacing: 0.6,
  },
  dialogTitle: {
    fontWeight: '900',
    color: COLORS.cherry,
  },
  dialogSubtitle: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  closeBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollArea: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
  },
  summaryWell: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  summaryEyebrow: {
    fontWeight: '800',
    color: COLORS.mutedCherry,
    letterSpacing: 0.5,
  },
  codeBadge: {
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  codeBadgeText: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
    fontFamily: 'monospace',
  },
  summaryTitle: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  summaryHint: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
    lineHeight: 17,
  },
  mismatchBanner: {
    backgroundColor: COLORS.lightAmberBg,
    borderWidth: 1.5,
    borderColor: COLORS.lightAmberBorder,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  mismatchTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  mismatchCopyCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  mismatchTitle: {
    fontWeight: '900',
    color: COLORS.lightAmberInk,
    letterSpacing: 0.5,
  },
  mismatchBody: {
    fontWeight: '600',
    color: COLORS.lightAmberInk,
    lineHeight: 18,
  },
  mismatchFooter: {
    borderTopWidth: 1,
    borderTopColor: COLORS.lightAmberBorder,
    paddingTop: SPACING.sm,
    gap: SPACING.xs + 2,
  },
  mismatchFootHint: {
    fontWeight: '700',
    color: COLORS.lightAmberInk,
  },
  autoRerouteChip: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.warningDark,
    borderWidth: 1,
    borderColor: COLORS.lightAmberInk,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  autoRerouteChipText: {
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.3,
  },
  sectionBlock: {
    gap: SPACING.xs + 2,
  },
  sectionLabel: {
    fontWeight: '900',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.5,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  reasonChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reasonChipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.cherryDeep,
  },
  reasonChipText: {
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  reasonChipTextActive: {
    color: COLORS.ivoryCard,
  },
  labelCounterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  charCounter: {
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  reasonInput: {
    minHeight: 104,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    backgroundColor: COLORS.ivoryCream,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    color: COLORS.ivoryInk,
  },
  validationHint: {
    fontWeight: '700',
    color: COLORS.mutedCherry,
    lineHeight: 16,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.lightRoseBg,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: SPACING.sm,
  },
  errorBannerText: {
    flex: 1,
    minWidth: 0,
    fontWeight: '800',
    color: COLORS.lightRoseInk,
  },
  dialogFooter: {
    backgroundColor: COLORS.ivoryWell,
    borderTopWidth: 1,
    borderTopColor: COLORS.ivoryBeige,
    alignItems: 'stretch',
  },
  flexBtn: {
    flex: 1,
    minWidth: 0,
  },
  fullWidthBtn: {
    width: '100%',
    minWidth: 0,
  },
  pressed: {
    opacity: 0.82,
  },
  disabledState: {
    opacity: 0.5,
  },
});

export default DeclineDispatchModal;
