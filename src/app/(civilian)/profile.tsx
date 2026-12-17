// [Layer: App/Civilian]
// Civilian Profile: View/Edit mode toggle, Avatar Photo upload/reset (JPEG 0.75 base64),
// Medical Info (bloodType, allergies, medicalConditions, isOrganDonor), Katipunan Barangay selector,
// Primary & Secondary Emergency Contacts (plain text only), and Sign Out.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import {
  Camera,
  Edit3,
  HeartPulse,
  LogOut,
  MapPin,
  PhoneCall,
  RotateCcw,
  Save,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react-native';
import { getOwnProfile, updateOwnProfile } from '@/api/mobileApi';
import { ClayButton } from '@/components/ui/ClayButton';
import { ClayCard } from '@/components/ui/ClayCard';
import { StatusPill } from '@/components/ui/StatusPill';
import { TacticalHeader } from '@/components/ui/TacticalHeader';
import { useSession } from '@/hooks/useSession';
import { useToasts } from '@/hooks/useToasts';
import { exchangeLandmarkPurokToPlusCode } from '@/shared-domain/addressResolver';
import { KATIPUNAN_BARANGAYS } from '@/shared-domain/mapAccuracy';
import { buildSameOriginImageSource } from '@/shared-domain/uiSecurityHelpers';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/theme/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/theme/tokens';
import type { OwnProfileDto } from '@/types/contracts';

type OwnProfileExtended = OwnProfileDto & {
  avatarUrl?: string | null;
  avatarDataUrl?: string | null;
  faceVerified?: boolean;
};

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

const estimateBase64Bytes = (base64: string): number =>
  Math.floor((base64.length * 3) / 4);

const CivilianProfileScreen: React.FC = () => {
  const layout = useResponsiveLayout();
  const router = useRouter();
  const { session, token, serverUrl, logout, refreshBootstrap } = useSession();
  const { showToast } = useToasts();

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [avatarBusy, setAvatarBusy] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [profile, setProfile] = useState<OwnProfileExtended | null>(null);

  const [avatarPreviewUri, setAvatarPreviewUri] = useState<string | null>(null);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState<boolean>(false);

  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [barangay, setBarangay] = useState<string>('');
  const [streetOrPurok, setStreetOrPurok] = useState<string>('');

  const [bloodType, setBloodType] = useState<string>('');
  const [allergies, setAllergies] = useState<string>('');
  const [medicalConditions, setMedicalConditions] = useState<string>('');
  const [isOrganDonor, setIsOrganDonor] = useState<boolean>(false);

  const [emergencyContactName, setEmergencyContactName] = useState<string>('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState<string>('');
  const [emergencyContactRelationship, setEmergencyContactRelationship] = useState<string>('');
  const [secondaryContactName, setSecondaryContactName] = useState<string>('');
  const [secondaryContactPhone, setSecondaryContactPhone] = useState<string>('');

  const applyProfileFields = useCallback((dto: OwnProfileExtended): void => {
    setProfile(dto);
    setPhoneNumber(dto.phoneNumber ?? '');
    setBarangay(dto.barangay ?? '');
    setStreetOrPurok(dto.streetOrPurok ?? '');
    setBloodType(dto.bloodType ?? '');
    setAllergies(dto.allergies ?? '');
    setMedicalConditions(dto.medicalConditions ?? '');
    setIsOrganDonor(Boolean(dto.isOrganDonor));
    setEmergencyContactName(dto.emergencyContactName ?? '');
    setEmergencyContactPhone(dto.emergencyContactPhone ?? '');
    setEmergencyContactRelationship(dto.emergencyContactRelationship ?? '');
    setSecondaryContactName(dto.secondaryContactName ?? '');
    setSecondaryContactPhone(dto.secondaryContactPhone ?? '');
    setAvatarPreviewUri(null);
    setAvatarLoadFailed(false);
  }, []);

  const loadProfile = useCallback(async (): Promise<void> => {
    try {
      const dto = (await getOwnProfile()) as OwnProfileExtended;
      applyProfileFields(dto);
    } catch {
      showToast('Unable to load latest profile from server.', 'warning');
    } finally {
      setLoading(false);
    }
  }, [applyProfileFields, showToast]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleToggleEditMode = (): void => {
    if (isEditing && profile) {
      applyProfileFields(profile);
      setIsEditing(false);
      return;
    }
    setIsEditing(true);
  };

  const processAvatarAsset = async (asset: ImagePicker.ImagePickerAsset): Promise<void> => {
    const base64Data = asset.base64;
    if (!base64Data) {
      showToast('Unable to read image data. Please try another photo.', 'warning');
      return;
    }
    const estimatedBytes = Math.max(asset.fileSize ?? 0, estimateBase64Bytes(base64Data));
    if (estimatedBytes > MAX_AVATAR_BYTES) {
      showToast('Avatar image exceeds 2MB limit.', 'error');
      return;
    }
    const avatarDataUrl = `data:image/jpeg;base64,${base64Data}`;
    const previousAvatar = avatarPreviewUri;
    setAvatarLoadFailed(false);
    setAvatarPreviewUri(avatarDataUrl);
    setAvatarBusy(true);

    try {
      const res = await updateOwnProfile({ avatarDataUrl });
      if (res.user) {
        const nextUser = res.user as OwnProfileExtended;
        setProfile(nextUser);
        const serverAvatar =
          nextUser.avatarDataUrl ?? nextUser.avatarUrl ?? nextUser.avatarCapturePath ?? null;
        setAvatarPreviewUri(serverAvatar ? null : avatarDataUrl);
      }
      await refreshBootstrap();
      showToast('Profile photo updated.', 'success');
    } catch (err: unknown) {
      setAvatarPreviewUri(previousAvatar);
      const message = err instanceof Error ? err.message : 'Failed to upload profile photo.';
      showToast(message, 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const pickAvatarFromGallery = async (): Promise<void> => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Photo library permission is required.', 'warning');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
        base64: true,
      });
      if (picked.canceled || picked.assets.length === 0) return;
      await processAvatarAsset(picked.assets[0]);
    } catch {
      showToast('Unable to open photo library.', 'error');
    }
  };

  const pickAvatarFromCamera = async (): Promise<void> => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        showToast('Camera permission is required.', 'warning');
        return;
      }
      const captured = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
        base64: true,
      });
      if (captured.canceled || captured.assets.length === 0) return;
      await processAvatarAsset(captured.assets[0]);
    } catch {
      showToast('Unable to open camera.', 'error');
    }
  };

  const handleUploadPhoto = (): void => {
    if (!isEditing || avatarBusy) return;
    Alert.alert('Upload Profile Photo', 'Select photo source', [
      { text: 'Photo Library', onPress: () => void pickAvatarFromGallery() },
      { text: 'Take Photo', onPress: () => void pickAvatarFromCamera() },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleResetPhoto = async (): Promise<void> => {
    if (!isEditing || avatarBusy) return;
    setAvatarBusy(true);
    try {
      const res = await updateOwnProfile({ avatarDataUrl: null, clearAvatar: true });
      setAvatarPreviewUri(null);
      setAvatarLoadFailed(false);
      if (res.user) {
        setProfile({
          ...(res.user as OwnProfileExtended),
          avatarCapturePath: null,
          avatarUrl: null,
          avatarDataUrl: null,
        });
      } else {
        setProfile((prev) =>
          prev
            ? { ...prev, avatarCapturePath: null, avatarUrl: null, avatarDataUrl: null }
            : prev
        );
      }
      await refreshBootstrap();
      showToast('Profile photo reset.', 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to reset profile photo.';
      showToast(message, 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSave = async (): Promise<void> => {
    if (!isEditing) return;
    setSaving(true);
    try {
      const updated = await updateOwnProfile({
        phoneNumber: phoneNumber.trim() || undefined,
        barangay: barangay.trim() || undefined,
        departmentOrBarangay: barangay.trim() || undefined,
        streetOrPurok: streetOrPurok.trim() || undefined,
        bloodType: bloodType.trim() || undefined,
        allergies: allergies.trim() || undefined,
        medicalConditions: medicalConditions.trim() || undefined,
        isOrganDonor,
        emergencyContactName: emergencyContactName.trim() || undefined,
        emergencyContactPhone: emergencyContactPhone.trim() || undefined,
        emergencyContactRelationship: emergencyContactRelationship.trim() || undefined,
        secondaryContactName: secondaryContactName.trim() || undefined,
        secondaryContactPhone: secondaryContactPhone.trim() || undefined,
      });
      if (updated.user) {
        applyProfileFields(updated.user as OwnProfileExtended);
      }
      setIsEditing(false);
      await refreshBootstrap();
      showToast('Medical & Emergency Profile saved.', 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Profile update failed.';
      showToast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async (): Promise<void> => {
    await logout();
    router.replace('/(auth)/login');
  };

  const avatarRawPath =
    avatarPreviewUri ||
    profile?.avatarDataUrl ||
    profile?.avatarUrl ||
    profile?.avatarCapturePath ||
    null;
  const avatarSource = buildSameOriginImageSource(avatarRawPath, token, serverUrl);
  const isFaceVerified = Boolean(profile?.faceVerified ?? session?.faceVerified);
  const displayName = profile?.fullName || session?.fullName || 'Resident';
  const avatarInitial = displayName.trim().charAt(0).toUpperCase() || 'C';
  const displayEmail = profile?.email || session?.email || 'Not provided';
  const accountStatus = profile?.status || session?.status || 'Unavailable';
  const residentId =
    profile?.employeeOrResidentId || session?.employeeOrResidentId || 'N/A';

  const residencePlusCodePreview = useMemo(() => {
    if (!streetOrPurok.trim() && !barangay.trim()) return null;
    const res = exchangeLandmarkPurokToPlusCode(streetOrPurok, barangay);
    return res.valid ? res : null;
  }, [barangay, streetOrPurok]);

  return (
    <View style={styles.root}>
      <TacticalHeader
        title="Profile"
        subtitle="Resident Account"
        rightElement={
          <Pressable
            accessibilityRole="button"
            onPress={handleToggleEditMode}
            style={({ pressed }) => [
              styles.editToggleBtn,
              isEditing && styles.editToggleBtnActive,
              pressed && styles.pressed,
            ]}
          >
            {isEditing ? (
              <X size={15} color={COLORS.ivoryInk} />
            ) : (
              <Edit3 size={15} color={COLORS.textOnDark} />
            )}
            <Text
              style={[
                styles.editToggleText,
                { fontSize: layout.fluidXs },
                isEditing && styles.editToggleTextActive,
              ]}
            >
              {isEditing ? 'Cancel' : 'Edit'}
            </Text>
          </Pressable>
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            buildFluidContainerStyle(layout),
            { paddingBottom: SPACING.xl },
          ]}
        >
          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={COLORS.primary} />
            </View>
          ) : (
            <>
              {/* Avatar Photo & Identity Card */}
              <ClayCard variant="ivory" style={[styles.identityCard, { gap: layout.fluidGap }]}>
                <View style={[styles.avatarRow, layout.isCompactPhone && styles.rowWrap]}>
                  <View style={styles.avatarFrame}>
                    {avatarSource && !avatarLoadFailed ? (
                      <Image
                        source={avatarSource}
                        style={styles.avatarImg}
                        onError={() => setAvatarLoadFailed(true)}
                      />
                    ) : (
                      <View style={styles.avatarFallback}>
                        <Text style={styles.avatarFallbackText}>{avatarInitial}</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.avatarInfoCol}>
                    <View style={[styles.rowBetween, layout.isCompactPhone && styles.rowWrap]}>
                      <View style={[styles.rowIcon, styles.flexShrinkWrap]}>
                        <UserCheck size={17} color={COLORS.cherry} />
                        <Text
                          style={[
                            styles.ivoryTitle,
                            styles.flexShrinkText,
                            { fontSize: layout.fluidTitle },
                          ]}
                        >
                          {displayName}
                        </Text>
                      </View>
                      <View style={styles.identityPillsRow}>
                        <StatusPill
                          label={isFaceVerified ? 'Verified' : 'Pending Scan'}
                          tone={isFaceVerified ? 'success' : 'warning'}
                          surface="light"
                        />
                        <View style={styles.rolePill}>
                          <Text style={[styles.rolePillText, { fontSize: layout.fluidXs }]}>
                            Civilian
                          </Text>
                        </View>
                      </View>
                    </View>
                    <Text style={[styles.identityEmail, { fontSize: layout.fluidSm }]}>
                      {displayEmail}
                    </Text>
                    <Text style={[styles.identityHint, { fontSize: layout.fluidXs }]}>
                      {isEditing
                        ? 'Edit profile details below'
                        : 'Tap Edit to update'}
                    </Text>
                  </View>
                </View>

                <View style={[styles.identityMetaGrid, { gap: layout.fluidGap * 0.6 }]}>
                  <View
                    style={[
                      styles.identityMetaTile,
                      layout.isCompactPhone ? styles.metaTileFull : styles.metaTileHalf,
                    ]}
                  >
                    <Text style={[styles.identityMetaLabel, { fontSize: layout.fluidXs }]}>
                      Status
                    </Text>
                    <Text style={[styles.identityMetaValue, { fontSize: layout.fluidBase }]}>
                      {accountStatus}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.identityMetaTile,
                      layout.isCompactPhone ? styles.metaTileFull : styles.metaTileHalf,
                    ]}
                  >
                    <Text style={[styles.identityMetaLabel, { fontSize: layout.fluidXs }]}>
                      Resident ID
                    </Text>
                    <Text style={[styles.identityMetaValue, { fontSize: layout.fluidBase }]}>
                      {residentId}
                    </Text>
                  </View>
                </View>

                {isEditing ? (
                  <View style={[styles.avatarActionsRow, layout.isCompactPhone && styles.compactCol]}>
                    <ClayButton
                      title="Upload Photo"
                      variant="cherry"
                      loading={avatarBusy}
                      icon={<Camera size={16} color={COLORS.textOnDark} />}
                      onPress={handleUploadPhoto}
                      style={!layout.isCompactPhone ? styles.flex : undefined}
                    />
                    {avatarSource ? (
                      <ClayButton
                        title="Reset Photo"
                        variant="ivory"
                        disabled={avatarBusy}
                        icon={<RotateCcw size={16} color={COLORS.cherry} />}
                        onPress={() => void handleResetPhoto()}
                        style={[
                          !layout.isCompactPhone ? styles.flex : undefined,
                          styles.wellSecondaryBtn,
                        ]}
                      />
                    ) : null}
                  </View>
                ) : null}
              </ClayCard>

              {/* Medical & Triage Information */}
              <ClayCard variant="ivory" style={[styles.sectionCard, { gap: layout.fluidGap }]}>
                <View style={[styles.rowIcon, styles.flexShrinkWrap]}>
                  <HeartPulse size={18} color={COLORS.surfaceHigh} />
                  <Text
                    style={[
                      styles.ivoryTitle,
                      styles.flexShrinkText,
                      { fontSize: layout.fluidTitle },
                    ]}
                  >
                    Medical Profile
                  </Text>
                </View>

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>Blood Type</Text>
                <View style={[styles.chipGrid, { gap: layout.fluidGap * 0.6 }]}>
                  {BLOOD_TYPES.map((bt) => {
                    const active = bloodType === bt;
                    return (
                      <Pressable
                        key={bt}
                        accessibilityRole="button"
                        disabled={!isEditing}
                        onPress={() => setBloodType(active ? '' : bt)}
                        style={[
                          styles.chip,
                          active && styles.chipActive,
                          !isEditing && styles.disabledChip,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { fontSize: layout.fluidXs },
                            active && styles.chipTextActive,
                          ]}
                        >
                          {bt}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>Allergies</Text>
                <TextInput
                  value={allergies}
                  onChangeText={setAllergies}
                  editable={isEditing}
                  placeholder="List known allergies"
                  placeholderTextColor={COLORS.outline}
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Medical Conditions
                </Text>
                <TextInput
                  value={medicalConditions}
                  onChangeText={setMedicalConditions}
                  editable={isEditing}
                  placeholder="List medical conditions"
                  placeholderTextColor={COLORS.outline}
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />

                <View
                  style={[
                    styles.switchRow,
                    { minHeight: TOUCH_MIN, gap: layout.fluidGap },
                    layout.isCompactPhone && styles.rowWrap,
                  ]}
                >
                  <Text
                    style={[styles.fieldLabel, styles.flexShrinkText, { fontSize: layout.fluidSm }]}
                  >
                    Registered Organ Donor
                  </Text>
                  <Switch
                    value={isOrganDonor}
                    onValueChange={setIsOrganDonor}
                    disabled={!isEditing}
                    trackColor={{ false: COLORS.outline, true: COLORS.surfaceHigh }}
                    thumbColor={COLORS.ivoryCard}
                  />
                </View>
              </ClayCard>

              {/* Katipunan Residence & Contact */}
              <ClayCard variant="ivory" style={[styles.sectionCard, { gap: layout.fluidGap }]}>
                <View style={[styles.rowIcon, styles.flexShrinkWrap]}>
                  <MapPin size={18} color={COLORS.surfaceHigh} />
                  <Text
                    style={[
                      styles.ivoryTitle,
                      styles.flexShrinkText,
                      { fontSize: layout.fluidTitle },
                    ]}
                  >
                    Address & Phone
                  </Text>
                </View>

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Katipunan Barangay
                </Text>
                {isEditing ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={[styles.chipRow, { gap: layout.fluidGap * 0.6 }]}
                  >
                    {KATIPUNAN_BARANGAYS.map((b) => {
                      const active = barangay === b.name;
                      return (
                        <Pressable
                          key={b.name}
                          accessibilityRole="button"
                          onPress={() => setBarangay(b.name)}
                          style={[
                            styles.chip,
                            active && styles.chipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              { fontSize: layout.fluidXs },
                              active && styles.chipTextActive,
                            ]}
                          >
                            {b.displayName}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}

                <TextInput
                  value={barangay}
                  onChangeText={setBarangay}
                  editable={isEditing}
                  placeholder="Barangay"
                  placeholderTextColor={COLORS.outline}
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Street / Purok
                </Text>
                <TextInput
                  value={streetOrPurok}
                  onChangeText={setStreetOrPurok}
                  editable={isEditing}
                  placeholder="Purok / House No."
                  placeholderTextColor={COLORS.outline}
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />

                {residencePlusCodePreview ? (
                  <View style={styles.plusCodePreviewBox}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.plusCodePreviewTitle, { fontSize: layout.fluidXs }]}>
                        Plus Code Preview
                      </Text>
                      <StatusPill
                        label={residencePlusCodePreview.shortPlusCode}
                        tone="info"
                        surface="light"
                      />
                    </View>
                    <Text style={[styles.plusCodePreviewAddress, { fontSize: layout.fluidXs }]}>
                      {residencePlusCodePreview.formattedAddress}
                    </Text>
                  </View>
                ) : null}

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Mobile Phone
                </Text>
                <TextInput
                  value={phoneNumber}
                  onChangeText={setPhoneNumber}
                  editable={isEditing}
                  placeholder="09XXXXXXXXX"
                  placeholderTextColor={COLORS.outline}
                  keyboardType="phone-pad"
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />
              </ClayCard>

              {/* Emergency Contacts (ICE Primary & Secondary - Strictly Plain Text) */}
              <ClayCard variant="ivory" style={[styles.sectionCard, { gap: layout.fluidGap }]}>
                <View style={[styles.rowIcon, styles.flexShrinkWrap]}>
                  <PhoneCall size={18} color={COLORS.surfaceHigh} />
                  <Text
                    style={[
                      styles.ivoryTitle,
                      styles.flexShrinkText,
                      { fontSize: layout.fluidTitle },
                    ]}
                  >
                    Emergency Contact
                  </Text>
                </View>

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Primary Contact Name
                </Text>
                <TextInput
                  value={emergencyContactName}
                  onChangeText={setEmergencyContactName}
                  editable={isEditing}
                  placeholder="Full name"
                  placeholderTextColor={COLORS.outline}
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Primary Contact Phone
                </Text>
                <TextInput
                  value={emergencyContactPhone}
                  onChangeText={setEmergencyContactPhone}
                  editable={isEditing}
                  placeholder="09XXXXXXXXX"
                  placeholderTextColor={COLORS.outline}
                  keyboardType="phone-pad"
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>Relationship</Text>
                <TextInput
                  value={emergencyContactRelationship}
                  onChangeText={setEmergencyContactRelationship}
                  editable={isEditing}
                  placeholder="Spouse, Parent, Sibling"
                  placeholderTextColor={COLORS.outline}
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />

                <View style={styles.divider} />

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Secondary Contact Name
                </Text>
                <TextInput
                  value={secondaryContactName}
                  onChangeText={setSecondaryContactName}
                  editable={isEditing}
                  placeholder="Backup contact name"
                  placeholderTextColor={COLORS.outline}
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />

                <Text style={[styles.fieldLabel, { fontSize: layout.fluidSm }]}>
                  Secondary Contact Phone
                </Text>
                <TextInput
                  value={secondaryContactPhone}
                  onChangeText={setSecondaryContactPhone}
                  editable={isEditing}
                  placeholder="Backup contact number"
                  placeholderTextColor={COLORS.outline}
                  keyboardType="phone-pad"
                  style={[
                    styles.ivoryInput,
                    !isEditing && styles.readOnlyInput,
                    { minHeight: TOUCH_MIN, fontSize: layout.fluidBase },
                  ]}
                />
              </ClayCard>

              {isEditing ? (
                <ClayButton
                  title="Save Profile"
                  variant="cherry"
                  loading={saving}
                  icon={<Save size={18} color={COLORS.textOnDark} />}
                  onPress={() => void handleSave()}
                />
              ) : null}

              <ClayCard variant="ivory" style={styles.privacyNoteCard}>
                <View style={styles.privacyNoteRow}>
                  <ShieldCheck size={17} color={COLORS.cherry} />
                  <Text style={[styles.privacyNoteText, { fontSize: layout.fluidXs }]}>
                    Stored securely and shared only with authorized responders during emergencies.
                  </Text>
                </View>
              </ClayCard>

              <ClayButton
                title="Sign Out"
                variant="danger"
                icon={<LogOut size={18} color={COLORS.textOnDark} />}
                onPress={() => void handleSignOut()}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  editToggleBtn: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceHigh,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  editToggleBtnActive: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.ivoryBeige,
  },
  editToggleText: {
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  editToggleTextActive: {
    color: COLORS.ivoryInk,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  centered: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
  },
  identityCard: {
    gap: SPACING.sm,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatarFrame: {
    width: 76,
    height: 76,
    borderRadius: RADII.lg,
    overflow: 'hidden',
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 2,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.cherry,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackText: {
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  identityPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  rolePill: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
  },
  rolePillText: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  identityEmail: {
    fontWeight: '700',
    color: COLORS.mutedCherry,
  },
  identityHint: {
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  identityMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  identityMetaTile: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 2,
  },
  metaTileHalf: {
    width: '48.5%',
  },
  metaTileFull: {
    width: '100%',
  },
  identityMetaLabel: {
    fontWeight: '700',
    color: COLORS.mutedCherry,
  },
  identityMetaValue: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  wellSecondaryBtn: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryBeige,
  },
  privacyNoteCard: {
    paddingVertical: SPACING.sm + 2,
  },
  privacyNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  privacyNoteText: {
    flex: 1,
    fontWeight: '600',
    color: COLORS.cherry,
    lineHeight: 17,
  },
  avatarActionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  compactCol: {
    flexDirection: 'column',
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
  flexShrinkWrap: {
    minWidth: 0,
    flexShrink: 1,
  },
  flexShrinkText: {
    minWidth: 0,
    flexShrink: 1,
  },
  rowIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  darkTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  darkSub: {
    fontSize: 12,
    color: COLORS.textMutedOnDark,
  },
  sectionCard: {
    gap: SPACING.sm,
  },
  ivoryTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  ivoryInput: {
    minHeight: TOUCH_MIN,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  readOnlyInput: {
    backgroundColor: COLORS.ivoryCream,
    opacity: 0.88,
  },
  plusCodePreviewBox: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.surfaceHigh,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  plusCodePreviewTitle: {
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  plusCodePreviewAddress: {
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.ivoryBeige,
    marginVertical: SPACING.xs,
  },
  chipRow: {
    flexDirection: 'row',
    gap: SPACING.xs + 2,
    paddingVertical: 2,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
  },
  chip: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
  },
  chipActive: {
    backgroundColor: COLORS.surfaceHigh,
    borderColor: COLORS.primary,
  },
  disabledChip: {
    opacity: 0.78,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  chipTextActive: {
    color: COLORS.textOnDark,
  },
  switchRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  pressed: {
    opacity: 0.82,
  },
});

export default CivilianProfileScreen;
