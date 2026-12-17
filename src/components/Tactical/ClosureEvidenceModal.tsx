// [Layer: Components/Tactical]
// ClosureEvidenceModal.tsx -- Live anti-spoof closure photo capture, colleague tagging, and manual Admin closure workflow.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis.

import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import { ClayCard } from '@/components/ui/ClayCard';
import { ClayButton } from '@/components/ui/ClayButton';
import { StatusPill } from '@/components/ui/StatusPill';
import { AntiSpoofIncidentCamera } from '@/components/Vision/AntiSpoofIncidentCamera';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/theme/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/theme/tokens';
import type { ReportItem } from '@/types/contracts';

type RequestedOutcomeOption = 'InProgress' | 'Resolved';

export interface ClosureColleagueCandidate {
  id: string;
  fullName: string;
  displayName?: string;
  unit: string;
  rankOrTitle?: string;
}

export interface ClosureResultView {
  reportStatus: string;
  approvalMode: string;
  verdict: string;
  aiReasoning: string;
}

export interface ClosureEvidenceSubmitInput {
  imageDataUrl: string;
  notes?: string;
  requestedOutcome?: 'InProgress' | 'Resolved' | 'Auto';
  taggedColleagueIds?: string[];
  triggerAiAutoApprove?: boolean;
}

export interface ClosureEvidenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  incident: ReportItem | null;
  responderUnit?: string;
  initialNotes?: string;
  onLoadColleagues: (scope?: string) => Promise<ClosureColleagueCandidate[]>;
  onSubmitEvidence: (
    reportId: string,
    payload: ClosureEvidenceSubmitInput
  ) => Promise<ClosureResultView>;
  onSubmitted?: (result: ClosureResultView) => void;
}

export const ClosureEvidenceModal = ({
  isOpen,
  onClose,
  incident,
  responderUnit,
  initialNotes = '',
  onLoadColleagues,
  onSubmitEvidence,
  onSubmitted,
}: ClosureEvidenceModalProps): React.ReactElement => {
  const layout = useResponsiveLayout();
  const [showCamera, setShowCamera] = useState<boolean>(false);
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [requestedOutcome, setRequestedOutcome] = useState<RequestedOutcomeOption>('Resolved');
  const [notes, setNotes] = useState<string>(initialNotes);
  const [colleagues, setColleagues] = useState<ClosureColleagueCandidate[]>([]);
  const [selectedColleagueIds, setSelectedColleagueIds] = useState<string[]>([]);
  const [isLoadingColleagues, setIsLoadingColleagues] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submissionResult, setSubmissionResult] = useState<ClosureResultView | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setShowCamera(false);
    setImageDataUrl('');
    setRequestedOutcome('Resolved');
    setNotes(initialNotes);
    setSelectedColleagueIds([]);
    setErrorMessage(null);
    setSubmissionResult(null);

    let cancelled = false;
    setIsLoadingColleagues(true);
    const scope =
      responderUnit || incident?.allocatedUnitCode || incident?.recommendedAgencyUnit || undefined;

    void onLoadColleagues(scope)
      .then((list) => {
        if (!cancelled) {
          setColleagues(Array.isArray(list) ? list : []);
        }
      })
      .catch(() => {
        if (!cancelled) setColleagues([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingColleagues(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, incident?.id, incident?.allocatedUnitCode, incident?.recommendedAgencyUnit, responderUnit, initialNotes, onLoadColleagues]);

  const unitScope =
    responderUnit || incident?.allocatedUnitCode || incident?.recommendedAgencyUnit || undefined;
  const sameUnitLabel = unitScope ? unitScope.toUpperCase() : 'UNIT';

  const toggleColleague = (id: string): void => {
    setSelectedColleagueIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (): Promise<void> => {
    if (!incident) return;
    if (!imageDataUrl) {
      setErrorMessage('Capture a live scene verification photo first (gallery uploads disabled).');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const view = await onSubmitEvidence(incident.id, {
        imageDataUrl,
        notes: notes.trim() || undefined,
        requestedOutcome,
        taggedColleagueIds: selectedColleagueIds,
        triggerAiAutoApprove: false,
      });
      setSubmissionResult(view);
      onSubmitted?.(view);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to submit closure evidence.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible={isOpen}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.dialogCard,
            {
              maxWidth: Math.min(layout.contentMaxWidth, 560),
              width: '100%',
            },
          ]}
        >
          <View
            style={[
              styles.modalHeader,
              {
                paddingHorizontal: layout.fluidPad,
                gap: layout.fluidGap,
              },
            ]}
          >
            <View style={styles.headerTextWrap}>
              <Text style={[styles.modalEyebrow, { fontSize: layout.fluidXs }]}>
                CLOSURE EVIDENCE
              </Text>
              <Text style={[styles.modalTitle, { fontSize: layout.fluidTitle }]} numberOfLines={1}>
                {incident ? `${incident.referenceCode} - ${incident.title}` : 'Scene Closure'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close closure evidence modal"
              onPress={onClose}
              style={({ pressed }) => [
                styles.closeBtn,
                { minWidth: layout.touchMin, minHeight: layout.touchMin },
                pressed && styles.pressed,
              ]}
            >
              <X size={20} color={COLORS.ivoryInk} />
            </Pressable>
          </View>

          {!showCamera && (
            <ScrollView
              style={styles.scrollWrap}
              contentContainerStyle={[
                styles.scrollContent,
                buildFluidContainerStyle(layout),
                { paddingBottom: SPACING.xl },
              ]}
            >
              {errorMessage && (
                <View style={[styles.errorBox, { padding: layout.fluidPad, gap: layout.fluidGap }]}>
                  <ShieldAlert size={16} color={COLORS.lightRoseInk} />
                  <Text style={[styles.errorText, { fontSize: layout.fluidSm }]}>{errorMessage}</Text>
                </View>
              )}

              {submissionResult ? (
                <ClayCard
                  variant="ivory"
                  style={[
                    styles.resultCard,
                    {
                      padding: layout.fluidPad,
                      gap: layout.fluidGap,
                      maxWidth: layout.contentMaxWidth,
                      width: '100%',
                      alignSelf: 'center',
                    },
                  ]}
                >
                  <View style={styles.resultHeader}>
                    <CheckCircle2 size={22} color={COLORS.successDark} />
                    <Text style={[styles.resultTitle, { fontSize: layout.fluidTitle }]}>
                      {submissionResult.verdict || submissionResult.reportStatus || 'PENDING ADMIN APPROVAL'}
                    </Text>
                  </View>
                  <StatusPill
                    label={`${submissionResult.reportStatus} · ${submissionResult.approvalMode}`}
                    tone="success"
                    surface="light"
                  />
                  <Text style={[styles.resultNotes, { fontSize: layout.fluidSm }]}>
                    {submissionResult.aiReasoning}
                  </Text>
                  <ClayButton title="Close" onPress={onClose} />
                </ClayCard>
              ) : (
                <>
                  <ClayCard
                    variant="ivory"
                    style={[
                      styles.ivorySection,
                      { padding: layout.fluidPad, gap: layout.fluidGap },
                    ]}
                  >
                    <View style={styles.sectionHeaderRow}>
                      <View style={styles.colleagueHeader}>
                        <Camera size={15} color={COLORS.cherry} />
                        <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
                          Scene Photo
                        </Text>
                      </View>
                      {imageDataUrl ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setImageDataUrl('')}
                          style={({ pressed }) => [styles.clearPhotoBtn, pressed && styles.pressed]}
                        >
                          <Trash2 size={13} color={COLORS.errorContainer} />
                          <Text style={styles.clearPhotoText}>Clear Photo</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    {imageDataUrl ? (
                      <View style={[styles.previewWrap, { gap: layout.fluidGap }]}>
                        <Image
                          source={{ uri: imageDataUrl }}
                          style={[
                            styles.previewImage,
                            {
                              height: layout.isTablet ? 260 : layout.isCompactPhone ? 160 : 190,
                            },
                          ]}
                        />
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setShowCamera(true)}
                          style={({ pressed }) => [
                            styles.retakeBtn,
                            { minHeight: layout.touchMin },
                            pressed && styles.pressed,
                          ]}
                        >
                          <Camera size={16} color={COLORS.ivoryInk} />
                          <Text style={[styles.retakeText, { fontSize: layout.fluidSm }]}>
                            Open Live Camera
                          </Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setShowCamera(true)}
                        style={({ pressed }) => [
                          styles.captureBox,
                          { padding: layout.fluidPad },
                          pressed && styles.pressed,
                        ]}
                      >
                        <Camera size={28} color={COLORS.cherry} />
                        <Text style={[styles.captureTitle, { fontSize: layout.fluidBase }]}>
                          Open Live Camera
                        </Text>
                        <Text style={[styles.captureHint, { fontSize: layout.fluidXs }]}>
                          Action, treatment, or cleared scene (Anti-spoof live GPS capture)
                        </Text>
                      </Pressable>
                    )}
                  </ClayCard>

                  <ClayCard
                    variant="ivory"
                    style={[
                      styles.ivorySection,
                      { padding: layout.fluidPad, gap: layout.fluidGap },
                    ]}
                  >
                    <View style={styles.colleagueHeader}>
                      <Clock size={15} color={COLORS.cherry} />
                      <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
                        Case Outcome
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.outcomeRow,
                        {
                          flexDirection: layout.isCompactPhone ? 'column' : 'row',
                          gap: layout.fluidGap,
                        },
                      ]}
                    >
                      {(
                        [
                          {
                            value: 'InProgress',
                            title: 'Working Progress',
                            sub: 'Ongoing field action',
                          },
                          {
                            value: 'Resolved',
                            title: 'Done (Pending Admin)',
                            sub: 'Closure pending Admin approval',
                          },
                        ] as const
                      ).map((opt) => {
                        const active = requestedOutcome === opt.value;
                        return (
                          <Pressable
                            key={opt.value}
                            accessibilityRole="button"
                            onPress={() => setRequestedOutcome(opt.value)}
                            style={({ pressed }) => [
                              styles.outcomeChip,
                              layout.isCompactPhone && styles.outcomeChipStacked,
                              { minHeight: layout.touchMin + 14 },
                              active && styles.outcomeChipActive,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text
                              style={[
                                styles.outcomeTitle,
                                { fontSize: layout.fluidSm },
                                active && styles.outcomeTitleActive,
                              ]}
                            >
                              {opt.title}
                            </Text>
                            <Text
                              style={[
                                styles.outcomeSub,
                                { fontSize: layout.fluidXs },
                                active && styles.outcomeSubActive,
                              ]}
                            >
                              {opt.sub}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ClayCard>

                  <ClayCard
                    variant="ivory"
                    style={[
                      styles.ivorySection,
                      { padding: layout.fluidPad, gap: layout.fluidGap },
                    ]}
                  >
                    <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
                      Field Notes
                    </Text>
                    <TextInput
                      multiline
                      numberOfLines={4}
                      value={notes}
                      onChangeText={setNotes}
                      placeholder="Actions taken or scene status..."
                      placeholderTextColor={COLORS.ivorySubtleInk}
                      style={[styles.notesInput, { fontSize: layout.fluidBase }]}
                      textAlignVertical="top"
                    />
                  </ClayCard>

                  <ClayCard
                    variant="ivory"
                    style={[
                      styles.ivorySection,
                      { padding: layout.fluidPad, gap: layout.fluidGap },
                    ]}
                  >
                    <View style={styles.sectionHeaderRow}>
                      <View style={styles.colleagueHeader}>
                        <Users size={15} color={COLORS.cherry} />
                        <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
                          Tag Colleague Responders
                        </Text>
                      </View>
                      <StatusPill
                        label={`Same-Unit Tagging Only: ${sameUnitLabel}`}
                        tone="neutral"
                        surface="light"
                      />
                    </View>
                    {isLoadingColleagues ? (
                      <ActivityIndicator color={COLORS.cherry} />
                    ) : colleagues.length === 0 ? (
                      <Text style={[styles.emptyColleagues, { fontSize: layout.fluidXs }]}>
                        No colleagues available
                      </Text>
                    ) : (
                      <View style={[styles.colleagueWrap, { gap: layout.fluidGap * 0.6 }]}>
                        {colleagues.map((col) => {
                          const selected = selectedColleagueIds.includes(col.id);
                          return (
                            <Pressable
                              key={col.id}
                              accessibilityRole="button"
                              onPress={() => toggleColleague(col.id)}
                              style={({ pressed }) => [
                                styles.colleagueChip,
                                { minHeight: layout.touchMin },
                                selected && styles.colleagueChipActive,
                                pressed && styles.pressed,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.colleagueText,
                                  { fontSize: layout.fluidSm },
                                  selected && styles.colleagueTextActive,
                                ]}
                              >
                                {col.displayName || col.fullName}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </ClayCard>

                  <ClayCard variant="well" style={[styles.governanceCard, { padding: layout.fluidPad }]}>
                    <View style={styles.governanceRow}>
                      <Clock size={16} color={COLORS.cherry} />
                      <Text style={[styles.governanceTitle, { fontSize: layout.fluidXs }]}>
                        Routes to LDRRMO Admin for manual approval.
                      </Text>
                    </View>
                  </ClayCard>

                  <View
                    style={[
                      styles.submitRow,
                      {
                        flexDirection: layout.isCompactPhone ? 'column' : 'row',
                        gap: layout.fluidGap,
                      },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting}
                      onPress={onClose}
                      style={({ pressed }) => [
                        styles.cancelBtn,
                        { minHeight: layout.touchMin + 6, paddingHorizontal: layout.fluidPad },
                        pressed && styles.pressed,
                      ]}
                    >
                      <X size={16} color={COLORS.ivoryInk} />
                      <Text style={[styles.cancelText, { fontSize: layout.fluidBase }]}>
                        Cancel
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting || !imageDataUrl || !incident}
                      onPress={() => void handleSubmit()}
                      style={({ pressed }) => [
                        styles.submitBtn,
                        { minHeight: layout.touchMin + 6, paddingHorizontal: layout.fluidPad },
                        (isSubmitting || !imageDataUrl || !incident) && styles.disabledBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      {isSubmitting ? (
                        <ActivityIndicator color={COLORS.ivoryCard} />
                      ) : (
                        <FileCheck2 size={18} color={COLORS.ivoryCard} />
                      )}
                      <Text style={[styles.submitText, { fontSize: layout.fluidBase }]}>
                        {isSubmitting ? 'Submitting...' : 'Submit Evidence'}
                      </Text>
                    </Pressable>
                  </View>
                </>
              )}
            </ScrollView>
          )}

          <AntiSpoofIncidentCamera
            visible={showCamera}
            onClose={() => setShowCamera(false)}
            onCapture={(capture) => {
              setImageDataUrl(capture.dataUrl);
              setShowCamera(false);
              setErrorMessage(null);
            }}
          />
        </View>
      </View>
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
    borderColor: COLORS.ivoryBeige,
    overflow: 'hidden',
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.32,
    shadowRadius: 18,
    elevation: 10,
  },
  scrollWrap: {
    flexGrow: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.cherry,
    gap: SPACING.sm,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  modalEyebrow: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.cherry,
    letterSpacing: 1,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.ivoryInk,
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
  cameraContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  governanceCard: {
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  governanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  governanceTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: COLORS.cherry,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  clearPhotoBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  clearPhotoText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.errorContainer,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    backgroundColor: COLORS.lightRoseSoftBg,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    borderRadius: RADII.md,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.lightRoseInk,
  },
  ivorySection: {
    backgroundColor: COLORS.ivoryCream,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.cherry,
    letterSpacing: 0.6,
  },
  captureBox: {
    minHeight: 130,
    borderRadius: RADII.md,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: COLORS.cherry,
    backgroundColor: COLORS.ivoryWell,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
    gap: 6,
  },
  captureTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  captureHint: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
    textAlign: 'center',
  },
  previewWrap: {
    gap: SPACING.sm,
  },
  previewImage: {
    width: '100%',
    height: 190,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
  },
  retakeBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  retakeText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  outcomeRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  outcomeChip: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN + 14,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
    gap: 2,
  },
  outcomeChipStacked: {
    flex: undefined,
    width: '100%',
  },
  outcomeChipActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherryDeep,
  },
  outcomeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  outcomeTitleActive: {
    color: COLORS.ivoryCard,
  },
  outcomeSub: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  outcomeSubActive: {
    color: COLORS.blushOnCherry,
  },
  colleagueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptyColleagues: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  colleagueWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  colleagueChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colleagueChipActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherryDeep,
  },
  colleagueText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  colleagueTextActive: {
    color: COLORS.ivoryCard,
  },
  notesInput: {
    minHeight: 96,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    backgroundColor: COLORS.ivoryCard,
    padding: SPACING.sm,
    fontSize: 14,
    color: COLORS.ivoryInk,
  },
  submitRow: {
    paddingTop: SPACING.xs,
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  cancelBtn: {
    minHeight: TOUCH_MIN + 6,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  submitBtn: {
    flex: 1,
    minHeight: TOUCH_MIN + 6,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.successDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitText: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.5,
  },
  disabledBtn: {
    opacity: 0.45,
  },
  resultCard: {
    backgroundColor: COLORS.ivoryCream,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
    borderWidth: 2,
    borderColor: COLORS.successDark,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  resultTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.successDark,
  },
  resultNotes: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.ivorySubtleInk,
  },
  pressed: {
    opacity: 0.8,
  },
});

export default ClosureEvidenceModal;
