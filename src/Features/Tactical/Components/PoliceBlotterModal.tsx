// [Layer: Components/Tactical]
// PoliceBlotterModal.tsx -- PNP Police Blotter entry modal with SHA-256 cryptographic seal confirmation.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertCircle,
  ArrowLeftRight,
  BadgeCheck,
  Lock,
  MapPin,
  Shield,
  X,
} from 'lucide-react-native';
import { ClayCard } from '@/Shared/ClayCard';
import { ClayButton } from '@/Shared/ClayButton';
import { StatusPill } from '@/Shared/StatusPill';
import {
  exchangeLandmarkPurokToPlusCode,
  exchangePlusCodeToLandmarkPurok,
} from '@/Libs/Domain/addressResolver';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/LayoutStyles/tokens';
import type { CreateBlotterPayload } from '@/Types/contracts';

const BLOTTER_CLASSIFICATIONS = [
  'Reckless Imprudence Resulting to Physical Injuries / Damage to Property',
  'Vehicular Hit-and-Run Incident',
  'Suspect Trying to Escape / Fleeing',
  'Alarm and Scandal / Public Disturbance',
  'Robbery / Theft Under Investigation',
  'Physical Assault / Grave Threats',
  'Special Incident / Suspicious Activity',
] as const;

export interface FiledBlotterSummary {
  id: string;
  blotterNumber: string;
  cryptographicSeal: string;
  incidentClassification: string;
  complainantName: string;
  incidentLocation: string;
  createdAt: string;
}

export interface PoliceBlotterModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportId?: string;
  defaultLocation?: string;
  defaultOfficerName?: string;
  defaultOfficerBadge?: string;
  onSubmitBlotter: (payload: CreateBlotterPayload) => Promise<FiledBlotterSummary>;
  onSuccess?: (blotter: FiledBlotterSummary) => void;
}

export const PoliceBlotterModal = ({
  isOpen,
  onClose,
  reportId,
  defaultLocation = 'Katipunan, Zamboanga del Norte',
  defaultOfficerName = 'P/Cpl. Duty Officer',
  defaultOfficerBadge = 'PNP-KAT-01',
  onSubmitBlotter,
  onSuccess,
}: PoliceBlotterModalProps): React.ReactElement => {
  const layout = useResponsiveLayout();
  const [classification, setClassification] = useState<string>(BLOTTER_CLASSIFICATIONS[0]);
  const [complainantName, setComplainantName] = useState<string>('');
  const [complainantContact, setComplainantContact] = useState<string>('');
  const [complainantAddress, setComplainantAddress] = useState<string>('');
  const [suspectName, setSuspectName] = useState<string>('Unidentified / At Large');
  const [suspectDescription, setSuspectDescription] = useState<string>('');
  const [isSuspectEscaping, setIsSuspectEscaping] = useState<boolean>(false);
  const [witnesses, setWitnesses] = useState<string>('');
  const [narrativeStatement, setNarrativeStatement] = useState<string>('');
  const [incidentLocation, setIncidentLocation] = useState<string>(defaultLocation);
  const [officerName, setOfficerName] = useState<string>(defaultOfficerName);
  const [officerBadge, setOfficerBadge] = useState<string>(defaultOfficerBadge);
  const [station, setStation] = useState<string>('Katipunan Municipal Police Station');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [locationExchangeHint, setLocationExchangeHint] = useState<string | null>(null);
  const [sealedBlotter, setSealedBlotter] = useState<FiledBlotterSummary | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setClassification(BLOTTER_CLASSIFICATIONS[0]);
    setComplainantName('');
    setComplainantContact('');
    setComplainantAddress('');
    setSuspectName('Unidentified / At Large');
    setSuspectDescription('');
    setIsSuspectEscaping(false);
    setWitnesses('');
    setNarrativeStatement('');
    setIncidentLocation(defaultLocation);
    setOfficerName(defaultOfficerName);
    setOfficerBadge(defaultOfficerBadge);
    setStation('Katipunan Municipal Police Station');
    setErrorMessage(null);
    setLocationExchangeHint(null);
    setSealedBlotter(null);
  }, [isOpen, defaultLocation, defaultOfficerName, defaultOfficerBadge, reportId]);

  const handleExchangeLocation = (mode: 'TO_LANDMARK' | 'TO_PLUS_CODE'): void => {
    const query = incidentLocation.trim();
    if (!query) {
      setLocationExchangeHint('Enter a Plus Code, Barangay, or Landmark first.');
      return;
    }

    if (mode === 'TO_LANDMARK') {
      const res = exchangePlusCodeToLandmarkPurok(query);
      if (!res.valid) {
        setLocationExchangeHint('No matching Plus Code decoded; try e.g. G77M+VM or 6Q36G77M+VM.');
        return;
      }
      setIncidentLocation(res.formattedAddress);
      setLocationExchangeHint(
        `${res.shortPlusCode || res.fullPlusCode} -> ${res.landmarkOrPurok}${res.barangay ? ` (${res.barangay})` : ''}`
      );
      return;
    }

    const res = exchangeLandmarkPurokToPlusCode(query);
    if (!res.valid) {
      setLocationExchangeHint('No Katipunan landmark or purok matched; try e.g. Poblacion Uno or Municipal Hall.');
      return;
    }
    setIncidentLocation(res.formattedAddress);
    setLocationExchangeHint(
      `${res.landmarkOrPurok} -> ${res.shortPlusCode || res.fullPlusCode}`
    );
  };

  const handleSubmit = async (): Promise<void> => {
    if (!complainantName.trim() || !narrativeStatement.trim()) {
      setErrorMessage('Complainant name and sworn narrative statement are required.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const summary = await onSubmitBlotter({
        reportId: reportId || undefined,
        incidentClassification: classification,
        complainantName: complainantName.trim(),
        complainantContact: complainantContact.trim() || undefined,
        complainantAddress: complainantAddress.trim() || undefined,
        suspectName: suspectName.trim() || undefined,
        suspectDescription: suspectDescription.trim() || undefined,
        isSuspectEscaping,
        witnesses: witnesses.trim() || undefined,
        narrativeStatement: narrativeStatement.trim(),
        incidentLocation: incidentLocation.trim() || 'Katipunan, Zamboanga del Norte',
        investigatingOfficerName: officerName.trim() || undefined,
        investigatingOfficerBadge: officerBadge.trim() || undefined,
        station: station.trim() || undefined,
      });
      setSealedBlotter(summary);
      onSuccess?.(summary);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to file police blotter entry.'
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
              styles.header,
              {
                paddingHorizontal: layout.fluidPad,
                gap: layout.fluidGap,
              },
            ]}
          >
            <View style={styles.headerTitleWrap}>
              <View style={styles.pnpRow}>
                <Shield size={16} color={COLORS.agencyPnp} />
                <Text style={[styles.eyebrow, { fontSize: layout.fluidXs }]}>
                  POLICE BLOTTER ENTRY
                </Text>
              </View>
              <Text style={[styles.title, { fontSize: layout.fluidTitle }]} numberOfLines={1}>
                {reportId ? `File Blotter · ${reportId.slice(0, 8)}` : 'File Blotter'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close police blotter modal"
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

          <ScrollView
            style={styles.scrollWrap}
            contentContainerStyle={[
              styles.scrollContent,
              buildFluidContainerStyle(layout),
              { paddingBottom: SPACING.xl },
            ]}
          >
            {errorMessage && (
              <View style={[styles.errorBanner, { padding: layout.fluidPad, gap: layout.fluidGap }]}>
                <AlertCircle size={16} color={COLORS.lightRoseInk} />
                <Text style={[styles.errorText, { fontSize: layout.fluidSm }]}>{errorMessage}</Text>
              </View>
            )}

            {sealedBlotter ? (
              <ClayCard
                variant="ivory"
                style={[
                  styles.sealedCard,
                  {
                    padding: layout.fluidPad,
                    gap: layout.fluidGap,
                    maxWidth: layout.contentMaxWidth,
                    width: '100%',
                    alignSelf: 'center',
                  },
                ]}
              >
                <View style={styles.sealedHeader}>
                  <BadgeCheck size={24} color={COLORS.agencyPnp} />
                  <Text style={[styles.sealedTitle, { fontSize: layout.fluidTitle }]}>
                    BLOTTER RECORD SEALED
                  </Text>
                </View>
                <StatusPill label="SHA-256 SEALED" tone="info" surface="light" />
                <Text style={[styles.sealedNumber, { fontSize: layout.fluidTitle }]}>
                  {sealedBlotter.blotterNumber}
                </Text>
                <View style={styles.sealBox}>
                  <Lock size={14} color={COLORS.cherry} />
                  <Text style={[styles.sealHash, { fontSize: layout.fluidXs }]} numberOfLines={2}>
                    SHA-256: {sealedBlotter.cryptographicSeal}
                  </Text>
                </View>
                <Text style={[styles.sealedMeta, { fontSize: layout.fluidSm }]}>
                  {sealedBlotter.incidentClassification}
                </Text>
                <ClayButton title="Close" onPress={onClose} />
              </ClayCard>
            ) : (
              <>
                <ClayCard variant="ivory" style={[styles.ivoryCard, { padding: layout.fluidPad, gap: layout.fluidGap }]}>
                  <View style={styles.classificationHeaderRow}>
                    <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>Classification</Text>
                    <StatusPill label="PNP BLOTTER" tone="info" surface="light" />
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
                    {BLOTTER_CLASSIFICATIONS.map((item) => {
                      const active = classification === item;
                      return (
                        <Pressable
                          key={item}
                          accessibilityRole="button"
                          onPress={() => setClassification(item)}
                          style={({ pressed }) => [
                            styles.classChip,
                            {
                              minHeight: layout.touchMin,
                              maxWidth: layout.isCompactPhone ? Math.max(200, layout.width - layout.fluidPad * 4) : 280,
                            },
                            active && styles.classChipActive,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              styles.classChipText,
                              { fontSize: layout.fluidXs },
                              active && styles.classChipTextActive,
                            ]}
                          >
                            {item}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </ClayCard>

                <ClayCard variant="ivory" style={[styles.ivoryCard, { padding: layout.fluidPad, gap: layout.fluidGap }]}>
                  <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
                    Complainant
                  </Text>
                  <TextInput
                    value={complainantName}
                    onChangeText={setComplainantName}
                    placeholder="Full Name (Required)"
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                  />
                  <TextInput
                    value={complainantContact}
                    onChangeText={setComplainantContact}
                    placeholder="Digital Contact / Barangay Reference (Optional)"
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                  />
                  <TextInput
                    value={complainantAddress}
                    onChangeText={setComplainantAddress}
                    placeholder="Address"
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                  />
                </ClayCard>

                <ClayCard variant="ivory" style={[styles.ivoryCard, { padding: layout.fluidPad, gap: layout.fluidGap }]}>
                  <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
                    Suspect Info
                  </Text>
                  <TextInput
                    value={suspectName}
                    onChangeText={setSuspectName}
                    placeholder="Suspect Name (or Unidentified)"
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                  />
                  <TextInput
                    value={suspectDescription}
                    onChangeText={setSuspectDescription}
                    placeholder="Description / Vehicle"
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                  />
                  <TextInput
                    value={witnesses}
                    onChangeText={setWitnesses}
                    placeholder="Witnesses (Optional)"
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                  />
                  <View
                    style={[
                      styles.switchRow,
                      {
                        minHeight: layout.touchMin,
                        flexDirection: layout.isCompactPhone ? 'column' : 'row',
                        alignItems: layout.isCompactPhone ? 'flex-start' : 'center',
                        gap: layout.fluidGap,
                      },
                    ]}
                  >
                    <View style={styles.switchTextWrap}>
                      <Text style={[styles.switchTitle, { fontSize: layout.fluidSm }]}>
                        Suspect Trying to Escape / Fleeing
                      </Text>
                      <Text style={[styles.switchSub, { fontSize: layout.fluidXs }]}>
                        Creates additional PNP-only alert in Submitted Reports
                      </Text>
                    </View>
                    <Switch
                      value={isSuspectEscaping}
                      onValueChange={setIsSuspectEscaping}
                      trackColor={{ false: COLORS.ivoryBeige, true: COLORS.agencyPnp }}
                      thumbColor={COLORS.ivoryCard}
                    />
                  </View>
                </ClayCard>

                <ClayCard variant="ivory" style={[styles.ivoryCard, { padding: layout.fluidPad, gap: layout.fluidGap }]}>
                  <View style={styles.locationHeaderRow}>
                    <MapPin size={15} color={COLORS.cherry} />
                    <Text style={[styles.sectionLabel, { fontSize: layout.fluidXs }]}>
                      Location
                    </Text>
                  </View>
                  <TextInput
                    value={incidentLocation}
                    onChangeText={(text) => {
                      setIncidentLocation(text);
                      if (locationExchangeHint) setLocationExchangeHint(null);
                    }}
                    placeholder="Location, Plus Code, or Landmark/Purok"
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                  />
                  <View
                    style={[
                      styles.exchangeRow,
                      {
                        flexDirection: layout.isCompactPhone ? 'column' : 'row',
                        gap: layout.fluidGap * 0.6,
                      },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleExchangeLocation('TO_LANDMARK')}
                      style={({ pressed }) => [
                        styles.exchangeBtn,
                        { minHeight: layout.touchMin },
                        pressed && styles.pressed,
                      ]}
                    >
                      <ArrowLeftRight size={13} color={COLORS.cherry} />
                      <Text style={[styles.exchangeBtnText, { fontSize: layout.fluidXs }]}>
                        Plus Code -&gt; Landmark/Purok
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleExchangeLocation('TO_PLUS_CODE')}
                      style={({ pressed }) => [
                        styles.exchangeBtn,
                        { minHeight: layout.touchMin },
                        pressed && styles.pressed,
                      ]}
                    >
                      <ArrowLeftRight size={13} color={COLORS.cherry} />
                      <Text style={[styles.exchangeBtnText, { fontSize: layout.fluidXs }]}>
                        Landmark/Purok -&gt; Plus Code
                      </Text>
                    </Pressable>
                  </View>
                  {locationExchangeHint ? (
                    <Text style={[styles.exchangeHintText, { fontSize: layout.fluidXs }]}>
                      {locationExchangeHint}
                    </Text>
                  ) : null}

                  <Text style={[styles.fieldLabel, { fontSize: layout.fluidXs }]}>
                    Incident Narrative
                  </Text>
                  <TextInput
                    multiline
                    numberOfLines={5}
                    value={narrativeStatement}
                    onChangeText={setNarrativeStatement}
                    placeholder="Describe the incident details..."
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, styles.textArea, { fontSize: layout.fluidBase }]}
                    textAlignVertical="top"
                  />
                </ClayCard>

                <ClayCard variant="ivory" style={[styles.ivoryCard, { padding: layout.fluidPad, gap: layout.fluidGap }]}>
                  <Text style={[styles.fieldLabel, { fontSize: layout.fluidXs }]}>
                    Investigating Officer
                  </Text>
                  <TextInput
                    value={officerName}
                    onChangeText={setOfficerName}
                    placeholder="Investigating Officer"
                    placeholderTextColor={COLORS.ivorySubtleInk}
                    style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                  />
                  <View
                    style={[
                      styles.splitRow,
                      {
                        flexDirection: layout.isCompactPhone ? 'column' : 'row',
                        gap: layout.fluidGap,
                      },
                    ]}
                  >
                    <View style={!layout.isCompactPhone ? styles.flexHalf : undefined}>
                      <Text style={[styles.fieldLabel, { fontSize: layout.fluidXs, marginBottom: 4 }]}>
                        Badge Number
                      </Text>
                      <TextInput
                        value={officerBadge}
                        onChangeText={setOfficerBadge}
                        placeholder="Badge Number"
                        placeholderTextColor={COLORS.ivorySubtleInk}
                        style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                      />
                    </View>
                    <View style={!layout.isCompactPhone ? styles.flexHalf : undefined}>
                      <Text style={[styles.fieldLabel, { fontSize: layout.fluidXs, marginBottom: 4 }]}>
                        Station Jurisdiction
                      </Text>
                      <TextInput
                        value={station}
                        onChangeText={setStation}
                        placeholder="Station Jurisdiction"
                        placeholderTextColor={COLORS.ivorySubtleInk}
                        style={[styles.input, { minHeight: layout.touchMin, fontSize: layout.fluidBase }]}
                      />
                    </View>
                  </View>
                </ClayCard>

                <View style={[styles.sealNoticeCard, { padding: layout.fluidPad }]}>
                  <Lock size={15} color={COLORS.cherry} />
                  <Text style={[styles.sealNoticeText, { fontSize: layout.fluidXs }]}>
                    Audit hash sealed on submit.
                  </Text>
                </View>

                <View
                  style={[
                    styles.actionRow,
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
                    <Text style={[styles.cancelText, { fontSize: layout.fluidSm }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSubmitting}
                    onPress={() => void handleSubmit()}
                    style={({ pressed }) => [
                      styles.submitBtn,
                      { minHeight: layout.touchMin + 6, paddingHorizontal: layout.fluidPad },
                      isSubmitting && styles.disabledBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator color={COLORS.ivoryCard} />
                    ) : (
                      <BadgeCheck size={17} color={COLORS.ivoryCard} />
                    )}
                    <Text style={[styles.submitText, { fontSize: layout.fluidSm }]}>
                      {isSubmitting ? 'Sealing Blotter...' : 'File Blotter'}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </ScrollView>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.ivoryWell,
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.agencyPnp,
    gap: SPACING.sm,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  pnpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.agencyPnp,
    letterSpacing: 1,
  },
  title: {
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
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  errorBanner: {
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
  ivoryCard: {
    backgroundColor: COLORS.ivoryCream,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  classificationHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.cherry,
    letterSpacing: 0.6,
  },
  chipsScroll: {
    gap: SPACING.xs,
  },
  classChip: {
    minHeight: TOUCH_MIN,
    maxWidth: 260,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    justifyContent: 'center',
  },
  classChipActive: {
    backgroundColor: COLORS.agencyPnp,
    borderColor: COLORS.agencyPnp,
  },
  classChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  classChipTextActive: {
    color: COLORS.ivoryCard,
  },
  input: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    backgroundColor: COLORS.ivoryCard,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    fontSize: 14,
    color: COLORS.ivoryInk,
  },
  textArea: {
    minHeight: 108,
    paddingTop: SPACING.sm,
  },
  switchRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
  },
  switchTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  switchSub: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  splitRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  flexHalf: {
    flex: 1,
  },
  locationHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exchangeRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  exchangeBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    paddingHorizontal: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  exchangeBtnText: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  exchangeHintText: {
    fontFamily: 'monospace',
    fontWeight: '700',
    color: COLORS.cherry,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.cherry,
    letterSpacing: 0.4,
  },
  sealNoticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  sealNoticeText: {
    flex: 1,
    fontWeight: '700',
    color: COLORS.cherry,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  cancelBtn: {
    minHeight: TOUCH_MIN + 6,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  submitBtn: {
    flex: 1,
    minHeight: TOUCH_MIN + 6,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.agencyPnp,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
  },
  submitText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.4,
  },
  disabledBtn: {
    opacity: 0.5,
  },
  sealedCard: {
    backgroundColor: COLORS.ivoryCream,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
    borderWidth: 2,
    borderColor: COLORS.agencyPnp,
  },
  sealedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  sealedTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.agencyPnp,
  },
  sealedNumber: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.ivoryInk,
    fontFamily: 'monospace',
  },
  sealBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.ivoryWell,
    padding: SPACING.sm,
    borderRadius: RADII.md,
  },
  sealHash: {
    flex: 1,
    fontSize: 12,
    fontFamily: 'monospace',
    color: COLORS.ivoryInk,
  },
  sealedMeta: {
    fontSize: 13,
    color: COLORS.ivorySubtleInk,
  },
  pressed: {
    opacity: 0.8,
  },
});

export default PoliceBlotterModal;
