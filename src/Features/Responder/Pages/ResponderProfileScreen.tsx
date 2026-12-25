// [Layer: App/Responder]
// profile.tsx -- Responder Credentials, Radar Pointer Hide/Pale Visibility Settings & Sign Out.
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
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import * as Haptics from 'expo-haptics';
import {
  Ambulance,
  ArrowLeft,
  BadgeCheck,
  Camera,
  Check,
  Edit2,
  Eye,
  EyeOff,
  Flame,
  LogOut,
  Radio,
  RotateCcw,
  Shield,
  Users,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import { ClayCard } from '@/Shared/ClayCard';
import { StatusPill } from '@/Shared/StatusPill';
import { useSession } from '@/Hooks/useSession';
import { useToasts } from '@/Hooks/useToasts';
import { getOwnProfile, updateOwnProfile } from '@/Endpoints/mobileApi';
import { getDutyRoster, updateDutyStatus } from '@/Features/Responder/Endpoints/responderOpsApi';
import {
  buildSameOriginImageSource,
  resolveAgency,
} from '@/Libs/Domain/uiSecurityHelpers';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import type { DutyUnit, OwnProfileDto } from '@/Types/contracts';

const POINTER_PREFS_KEY = 'resqtrack_responder_pointer_prefs';
const RADIO_FREQ_PREF_KEY = 'resqtrack_responder_radio_freq';
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

interface PointerPrefs {
  paleNonAgencyEnabled: boolean;
  hideNonAgencyOnSort: boolean;
}

interface ResponderProfileDetail extends OwnProfileDto {
  departmentOrBarangay?: string | null;
  avatarUrl?: string | null;
  faceVerified?: boolean;
}

const resolveRemoteImageUri = (
  rawPath: string | null | undefined,
  baseUrl: string
): string | null => {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) return null;
  if (/^(data:|file:|content:|https?:\/\/)/i.test(trimmed)) {
    return trimmed;
  }
  if (!baseUrl) return null;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${baseUrl}${normalized}`;
};

const estimateBase64Bytes = (base64: string): number =>
  Math.floor((base64.length * 3) / 4);

const PIN_VISIBILITY_COPY: Record<
  'RHU' | 'FIRE' | 'PNP',
  {
    subtitle: string;
    dimTitle: string;
    dimSub: string;
    hideTitle: string;
    hideSub: string;
  }
> = {
  RHU: {
    subtitle: 'Configure non-medic map pin display.',
    dimTitle: 'Dim Non-Medic Pins',
    dimSub: 'Dim non-medic pins to highlight medical calls.',
    hideTitle: 'Hide Non-Medic Pins',
    hideSub: 'Hide non-medic pins on the map.',
  },
  PNP: {
    subtitle: 'Configure non-police map pin display.',
    dimTitle: 'Dim Non-Police Pins',
    dimSub: 'Dim non-police pins to highlight tactical calls.',
    hideTitle: 'Hide Non-Police Pins',
    hideSub: 'Hide non-police pins on the map.',
  },
  FIRE: {
    subtitle: 'Configure non-fire map pin display.',
    dimTitle: 'Dim Non-Fire Pins',
    dimSub: 'Dim non-fire pins to highlight suppression calls.',
    hideTitle: 'Hide Non-Fire Pins',
    hideSub: 'Hide non-fire pins on the map.',
  },
};

export const ResponderProfileScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const { session, token, serverUrl, bootstrap, logout, refreshBootstrap } = useSession();
  const { showToast } = useToasts();

  const agency = resolveAgency(session?.unit);
  const pinVisibilityCopy = PIN_VISIBILITY_COPY[agency];
  const [activeUnit, setActiveUnit] = useState<DutyUnit | null>(
    bootstrap?.activeDutyUnit ?? null
  );
  const [profile, setProfile] = useState<ResponderProfileDetail | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(true);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isUpdatingAvatar, setIsUpdatingAvatar] = useState<boolean>(false);

  const [stationCallSign, setStationCallSign] = useState<string>(
    session?.departmentOrBarangay || ''
  );
  const [radioFrequency, setRadioFrequency] = useState<string>('');
  const [savedRadioFrequency, setSavedRadioFrequency] = useState<string>('');
  const [contactNumber, setContactNumber] = useState<string>('');
  const [rankDesignation, setRankDesignation] = useState<string>(
    session?.rankOrTitle || ''
  );
  const [localAvatarPreview, setLocalAvatarPreview] = useState<string | null>(null);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState<boolean>(false);

  const [prefs, setPrefs] = useState<PointerPrefs>({
    paleNonAgencyEnabled: true,
    hideNonAgencyOnSort: false,
  });

  const hydrateProfile = useCallback(async (): Promise<void> => {
    setIsLoadingProfile(true);
    try {
      const own = await getOwnProfile().catch(() => null);
      if (own) {
        const detail = own as ResponderProfileDetail;
        setProfile(detail);
        setStationCallSign(detail.departmentOrBarangay ?? session?.departmentOrBarangay ?? '');
        setContactNumber(detail.phoneNumber ?? '');
        setRankDesignation(detail.rankOrTitle ?? session?.rankOrTitle ?? '');
        setAvatarLoadFailed(false);
      }
    } finally {
      setIsLoadingProfile(false);
    }
  }, [session?.departmentOrBarangay, session?.rankOrTitle]);

  useEffect(() => {
    let cancelled = false;
    void SecureStore.getItemAsync(POINTER_PREFS_KEY)
      .then((raw) => {
        if (!raw || cancelled) return;
        const parsed = JSON.parse(raw) as Partial<PointerPrefs>;
        setPrefs({
          paleNonAgencyEnabled:
            typeof parsed.paleNonAgencyEnabled === 'boolean'
              ? parsed.paleNonAgencyEnabled
              : true,
          hideNonAgencyOnSort:
            typeof parsed.hideNonAgencyOnSort === 'boolean'
              ? parsed.hideNonAgencyOnSort
              : false,
        });
      })
      .catch(() => {});

    void SecureStore.getItemAsync(RADIO_FREQ_PREF_KEY)
      .then((freq) => {
        if (!freq || cancelled) return;
        setRadioFrequency(freq);
        setSavedRadioFrequency(freq);
      })
      .catch(() => {});

    void hydrateProfile();

    const bootstrapUnit = bootstrap?.activeDutyUnit ?? null;
    if (bootstrapUnit) {
      setActiveUnit(bootstrapUnit);
    }

    void getDutyRoster(agency)
      .then((list) => {
        if (cancelled || !Array.isArray(list) || list.length === 0) return;
        if (bootstrapUnit) {
          const matched =
            list.find(
              (u) =>
                u.id === bootstrapUnit.id ||
                u.unitCode.toUpperCase() === bootstrapUnit.unitCode.toUpperCase()
            ) ?? bootstrapUnit;
          setActiveUnit(matched);
          return;
        }
        const byAgency = list.find((u) => resolveAgency(u.agency) === agency);
        setActiveUnit(byAgency ?? list[0]);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [agency, bootstrap?.activeDutyUnit, hydrateProfile]);

  const resolvedAvatarUri = useMemo<string | null>(() => {
    if (localAvatarPreview) return localAvatarPreview;
    const path = profile?.avatarUrl || profile?.avatarCapturePath || null;
    return resolveRemoteImageUri(path, serverUrl);
  }, [localAvatarPreview, profile?.avatarCapturePath, profile?.avatarUrl, serverUrl]);

  const handleStartEdit = (): void => {
    void Haptics.selectionAsync();
    setIsEditing(true);
  };

  const handleCancelEdit = (): void => {
    void Haptics.selectionAsync();
    setStationCallSign(profile?.departmentOrBarangay ?? session?.departmentOrBarangay ?? '');
    setContactNumber(profile?.phoneNumber ?? '');
    setRankDesignation(profile?.rankOrTitle ?? session?.rankOrTitle ?? '');
    setRadioFrequency(savedRadioFrequency);
    setLocalAvatarPreview(null);
    setAvatarLoadFailed(false);
    setIsEditing(false);
  };

  const handlePickAvatar = async (): Promise<void> => {
    if (!isEditing || isUpdatingAvatar) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Photo library permission is required to upload an avatar.', 'warning');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
        base64: true,
      });

      if (result.canceled || result.assets.length === 0) return;
      const asset = result.assets[0];
      if (!asset?.base64) {
        showToast('Unable to read selected image bytes.', 'error');
        return;
      }

      const estimatedBytes = asset.fileSize ?? estimateBase64Bytes(asset.base64);
      if (estimatedBytes > MAX_AVATAR_BYTES) {
        showToast('Avatar image exceeds 2MB limit.', 'error');
        return;
      }

      const dataUrl = `data:image/jpeg;base64,${asset.base64}`;
      setIsUpdatingAvatar(true);
      setLocalAvatarPreview(dataUrl);
      setAvatarLoadFailed(false);

      const res = await updateOwnProfile({ avatarDataUrl: dataUrl });
      if (res.user) {
        setProfile(res.user as ResponderProfileDetail);
      }
      await refreshBootstrap();
      showToast('Officer identity photo saved to profile.', 'success');
    } catch (err: unknown) {
      setLocalAvatarPreview(null);
      showToast(
        err instanceof Error ? err.message : 'Failed to upload avatar.',
        'error'
      );
    } finally {
      setIsUpdatingAvatar(false);
    }
  };

  const handleResetAvatar = async (): Promise<void> => {
    if (!isEditing || isUpdatingAvatar) return;
    setIsUpdatingAvatar(true);
    try {
      const res = await updateOwnProfile({ avatarDataUrl: null, clearAvatar: true });
      setLocalAvatarPreview(null);
      setAvatarLoadFailed(false);
      if (res.user) {
        setProfile(res.user as ResponderProfileDetail);
      } else {
        setProfile((prev) =>
          prev ? { ...prev, avatarCapturePath: null, avatarUrl: null } : prev
        );
      }
      await refreshBootstrap();
      showToast('Profile avatar cleared.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to reset avatar.',
        'error'
      );
    } finally {
      setIsUpdatingAvatar(false);
    }
  };

  const handleSaveSettings = async (): Promise<void> => {
    if (!isEditing || isSaving) return;
    setIsSaving(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const trimmedCallSign = stationCallSign.trim();
      const trimmedPhone = contactNumber.trim();
      const trimmedRank = rankDesignation.trim();
      const trimmedFreq = radioFrequency.trim();

      const res = await updateOwnProfile({
        departmentOrBarangay: trimmedCallSign || undefined,
        phoneNumber: trimmedPhone || undefined,
        rankOrTitle: trimmedRank || undefined,
        ...(localAvatarPreview ? { avatarDataUrl: localAvatarPreview } : {}),
      });
      if (res.user) {
        setProfile(res.user as ResponderProfileDetail);
      }

      if (trimmedCallSign) {
        await updateDutyStatus(
          activeUnit?.status ?? 'OnDuty',
          activeUnit?.id,
          trimmedCallSign
        ).catch(() => undefined);
      }

      await SecureStore.setItemAsync(RADIO_FREQ_PREF_KEY, trimmedFreq).catch(() => undefined);
      setSavedRadioFrequency(trimmedFreq);
      setLocalAvatarPreview(null);
      await refreshBootstrap();
      setIsEditing(false);
      showToast('Responder profile settings saved.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save profile settings.',
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const updatePointerPrefs = async (patch: Partial<PointerPrefs>): Promise<void> => {
    const next: PointerPrefs = { ...prefs, ...patch };
    setPrefs(next);
    void Haptics.selectionAsync();
    try {
      await SecureStore.setItemAsync(POINTER_PREFS_KEY, JSON.stringify(next));
      showToast('Radar pointer visibility preference saved.', 'success');
    } catch {
      showToast('Preference applied for current session.', 'info');
    }
  };

  const handleConfirmLogout = (): void => {
    Alert.alert(
      'Sign Out',
      'Sign out this device?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/(auth)/login');
          },
        },
      ]
    );
  };

  const renderAgencyBadge = (): React.ReactElement => {
    if (agency === 'FIRE') return <Flame size={13} color={COLORS.ivoryCard} />;
    if (agency === 'PNP') return <Shield size={13} color={COLORS.ivoryCard} />;
    return <Ambulance size={13} color={COLORS.ivoryCard} />;
  };

  const badgeBg =
    agency === 'FIRE'
      ? COLORS.agencyFire
      : agency === 'PNP'
        ? COLORS.agencyPnp
        : COLORS.agencyRhu;

  const displayName =
    profile?.displayName ||
    profile?.fullName ||
    session?.displayName ||
    session?.fullName ||
    'Responder Personnel';
  const displayInitial = displayName.trim().charAt(0).toUpperCase() || 'R';

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title="Profile Settings"
        subtitle="Responder Account & Telemetry"
        rightElement={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to incidents"
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace('/(responder)/incidents')
            }
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          >
            <ArrowLeft size={18} color={COLORS.textOnDark} />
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
          {/* Edit Mode Action Strip */}
          <View style={styles.editToolbar}>
            <Text style={[styles.sectionHeadingDark, { fontSize: layout.fluidSm }]}>
              ACCOUNT & TELEMETRY SETTINGS
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={isEditing ? handleCancelEdit : handleStartEdit}
              style={({ pressed }) => [
                styles.editToggleBtn,
                isEditing && styles.editToggleBtnActive,
                pressed && styles.pressed,
              ]}
            >
              {isEditing ? (
                <X size={15} color={COLORS.ivoryInk} />
              ) : (
                <Edit2 size={15} color={COLORS.ivoryCard} />
              )}
              <Text
                style={[
                  styles.editToggleText,
                  { fontSize: layout.fluidXs },
                  isEditing && styles.editToggleTextActive,
                ]}
              >
                {isEditing ? 'Cancel' : 'Edit Profile'}
              </Text>
            </Pressable>
          </View>

          {/* Responder Credential Card */}
          <ClayCard variant="ivory" style={styles.identityCard}>
            <View style={styles.identityHeader}>
              <View style={styles.avatarFrame}>
                <View style={styles.avatarCircle}>
                  {resolvedAvatarUri && !avatarLoadFailed ? (
                    <Image
                      source={buildSameOriginImageSource(resolvedAvatarUri, token, serverUrl)}
                      style={styles.avatarImage}
                      onError={() => setAvatarLoadFailed(true)}
                    />
                  ) : (
                    <Text style={styles.avatarInitialText}>{displayInitial}</Text>
                  )}
                </View>
                <View style={[styles.avatarAgencyCorner, { backgroundColor: badgeBg }]}>
                  {renderAgencyBadge()}
                </View>
              </View>
              <View style={styles.identityText}>
                <Text style={[styles.fullName, { fontSize: layout.fluidTitle }]}>
                  {isLoadingProfile ? 'Loading profile...' : displayName}
                </Text>
                <Text style={[styles.rankLine, { fontSize: layout.fluidSm }]}>
                  {profile?.rankOrTitle ||
                    session?.rankOrTitle ||
                    `${agency} Tactical Specialist`}
                </Text>
                <View style={styles.identityBadgesRow}>
                  <StatusPill
                    label={profile?.status || session?.status || 'Verified'}
                    tone="success"
                    surface="light"
                  />
                  <StatusPill
                    label={agency}
                    tone={
                      agency === 'FIRE'
                        ? 'warning'
                        : agency === 'PNP'
                          ? 'info'
                          : 'neutral'
                    }
                    surface="light"
                  />
                </View>
              </View>
            </View>

            {isEditing && (
              <View style={styles.avatarActionsRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isUpdatingAvatar}
                  onPress={() => void handlePickAvatar()}
                  style={({ pressed }) => [styles.avatarActionBtn, pressed && styles.pressed]}
                >
                  {isUpdatingAvatar ? (
                    <ActivityIndicator size="small" color={COLORS.ivoryCard} />
                  ) : (
                    <Camera size={15} color={COLORS.ivoryCard} />
                  )}
                  <Text style={[styles.avatarActionText, { fontSize: layout.fluidXs }]}>
                    Upload Photo (Max 2MB)
                  </Text>
                </Pressable>

                {(resolvedAvatarUri || profile?.avatarUrl || profile?.avatarCapturePath) && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={isUpdatingAvatar}
                    onPress={() => void handleResetAvatar()}
                    style={({ pressed }) => [styles.avatarResetBtn, pressed && styles.pressed]}
                  >
                    <RotateCcw size={15} color={COLORS.surfaceHigh} />
                    <Text style={[styles.avatarResetText, { fontSize: layout.fluidXs }]}>
                      Reset Photo
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            <View style={styles.metaGrid}>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { fontSize: layout.fluidXs }]}>
                  Role
                </Text>
                <Text style={[styles.metaValue, { fontSize: layout.fluidBase }]}>
                  {profile?.role || session?.role || 'Responder'}
                </Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { fontSize: layout.fluidXs }]}>
                  Unit Agency
                </Text>
                <Text style={[styles.metaValue, { fontSize: layout.fluidBase }]}>
                  {activeUnit?.unitCode || profile?.unit || session?.unit || agency}
                </Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { fontSize: layout.fluidXs }]}>
                  Employee ID
                </Text>
                <Text style={[styles.metaValue, { fontSize: layout.fluidBase }]}>
                  {profile?.employeeOrResidentId || session?.employeeOrResidentId || 'N/A'}
                </Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { fontSize: layout.fluidXs }]}>
                  Email
                </Text>
                <Text
                  style={[styles.metaValue, { fontSize: layout.fluidBase }]}
                  numberOfLines={1}
                >
                  {profile?.email || session?.email || 'N/A'}
                </Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { fontSize: layout.fluidXs }]}>
                  BIOMETRIC LIVENESS
                </Text>
                <View style={styles.verifiedInline}>
                  <BadgeCheck
                    size={15}
                    color={
                      (profile?.faceVerified ?? session?.faceVerified)
                        ? COLORS.successDark
                        : COLORS.warningDark
                    }
                  />
                  <Text style={[styles.metaValue, { fontSize: layout.fluidBase }]}>
                    {(profile?.faceVerified ?? session?.faceVerified)
                      ? 'Face Verified'
                      : 'Pending Review'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Editable Call Sign, Radio Frequency, Contact & Rank */}
            <View style={styles.settingsBlock}>
              <Text style={[styles.sectionLabel, { fontSize: layout.fluidSm }]}>
                UNIT &amp; CONTACT SETTINGS
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { fontSize: layout.fluidXs }]}>
                  Station / Call Sign
                </Text>
                <TextInput
                  editable={isEditing}
                  value={stationCallSign}
                  onChangeText={setStationCallSign}
                  placeholder="Enter station or unit call sign"
                  placeholderTextColor={COLORS.ivorySubtleInk}
                  style={[
                    styles.fieldInput,
                    { fontSize: layout.fluidBase },
                    !isEditing && styles.fieldInputDisabled,
                  ]}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { fontSize: layout.fluidXs }]}>
                  Radio Frequency (Optional)
                </Text>
                <TextInput
                  editable={isEditing}
                  value={radioFrequency}
                  onChangeText={setRadioFrequency}
                  placeholder="e.g., 155.160 MHz"
                  placeholderTextColor={COLORS.ivorySubtleInk}
                  style={[
                    styles.fieldInput,
                    { fontSize: layout.fluidBase },
                    !isEditing && styles.fieldInputDisabled,
                  ]}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { fontSize: layout.fluidXs }]}>
                  Contact Number
                </Text>
                <TextInput
                  editable={isEditing}
                  value={contactNumber}
                  onChangeText={setContactNumber}
                  keyboardType="phone-pad"
                  placeholder="09XXXXXXXXX"
                  placeholderTextColor={COLORS.ivorySubtleInk}
                  style={[
                    styles.fieldInput,
                    { fontSize: layout.fluidBase },
                    !isEditing && styles.fieldInputDisabled,
                  ]}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { fontSize: layout.fluidXs }]}>
                  Rank / Designation
                </Text>
                <TextInput
                  editable={isEditing}
                  value={rankDesignation}
                  onChangeText={setRankDesignation}
                  placeholder="e.g., Senior Paramedic, Fire Officer II"
                  placeholderTextColor={COLORS.ivorySubtleInk}
                  style={[
                    styles.fieldInput,
                    { fontSize: layout.fluidBase },
                    !isEditing && styles.fieldInputDisabled,
                  ]}
                />
              </View>

              {isEditing && (
                <Pressable
                  accessibilityRole="button"
                  disabled={isSaving}
                  onPress={() => void handleSaveSettings()}
                  style={({ pressed }) => [
                    styles.saveSettingsBtn,
                    isSaving && styles.disabledBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  {isSaving ? (
                    <ActivityIndicator color={COLORS.ivoryCard} />
                  ) : (
                    <Check size={17} color={COLORS.ivoryCard} />
                  )}
                  <Text style={[styles.saveSettingsText, { fontSize: layout.fluidSm }]}>
                    {isSaving ? 'SAVING SETTINGS...' : 'Save Settings'}
                  </Text>
                </Pressable>
              )}
            </View>
          </ClayCard>

        {/* Map Pin Visibility Settings */}
        <ClayCard variant="ivory" style={styles.prefsCard}>
          <Text style={[styles.sectionLabel, { fontSize: layout.fluidSm }]}>
            Map Pin Visibility
          </Text>
          <Text style={[styles.switchSub, { fontSize: layout.fluidXs }]}>
            {pinVisibilityCopy.subtitle}
          </Text>

          <View style={styles.switchRow}>
            <View style={styles.switchLabelWrap}>
              <View style={styles.switchTitleRow}>
                <Eye size={16} color={COLORS.surfaceHigh} />
                <Text style={[styles.switchTitle, { fontSize: layout.fluidBase }]}>
                  {pinVisibilityCopy.dimTitle}
                </Text>
              </View>
              <Text style={[styles.switchSub, { fontSize: layout.fluidXs }]}>
                {pinVisibilityCopy.dimSub}
              </Text>
            </View>
            <Switch
              accessibilityLabel={`Toggle ${pinVisibilityCopy.dimTitle}`}
              value={prefs.paleNonAgencyEnabled}
              onValueChange={(val) =>
                void updatePointerPrefs({ paleNonAgencyEnabled: val })
              }
              trackColor={{ false: COLORS.ivoryBeige, true: COLORS.surfaceHigh }}
              thumbColor={COLORS.ivoryCard}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchLabelWrap}>
              <View style={styles.switchTitleRow}>
                <EyeOff size={16} color={COLORS.surfaceHigh} />
                <Text style={[styles.switchTitle, { fontSize: layout.fluidBase }]}>
                  {pinVisibilityCopy.hideTitle}
                </Text>
              </View>
              <Text style={[styles.switchSub, { fontSize: layout.fluidXs }]}>
                {pinVisibilityCopy.hideSub}
              </Text>
            </View>
            <Switch
              accessibilityLabel={`Toggle ${pinVisibilityCopy.hideTitle}`}
              value={prefs.hideNonAgencyOnSort}
              onValueChange={(val) =>
                void updatePointerPrefs({ hideNonAgencyOnSort: val })
              }
              trackColor={{ false: COLORS.ivoryBeige, true: COLORS.surfaceHigh }}
              thumbColor={COLORS.ivoryCard}
            />
          </View>
        </ClayCard>

        {/* Quick Operational Links */}
        <View style={[styles.linksRow, layout.isCompactPhone && styles.compactColumn]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(responder)/duty-roster')}
            style={({ pressed }) => [
              styles.linkBtn,
              layout.isCompactPhone && styles.compactFullWidth,
              pressed && styles.pressed,
            ]}
          >
            <Users size={17} color={COLORS.ivoryInk} />
            <Text style={[styles.linkText, { fontSize: layout.fluidSm }]}>
              Responders
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(responder)/request-deploy')}
            style={({ pressed }) => [
              styles.linkBtn,
              layout.isCompactPhone && styles.compactFullWidth,
              pressed && styles.pressed,
            ]}
          >
            <Radio size={17} color={COLORS.ivoryInk} />
            <Text style={[styles.linkText, { fontSize: layout.fluidSm }]}>
              Request & Deploy
            </Text>
          </Pressable>
        </View>

        {/* Sign Out */}
        <Pressable
          accessibilityRole="button"
          onPress={handleConfirmLogout}
          style={({ pressed }) => [styles.logoutBtn, pressed && styles.pressed]}
        >
          <LogOut size={18} color={COLORS.ivoryCard} />
          <Text style={[styles.logoutText, { fontSize: layout.fluidBase }]}>
            Sign Out
          </Text>
        </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  editToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  sectionHeadingDark: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    color: COLORS.textMutedOnDark,
  },
  editToggleBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceHigh,
    borderWidth: 1,
    borderColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editToggleBtnActive: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.ivoryCard,
  },
  editToggleText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  editToggleTextActive: {
    color: COLORS.ivoryInk,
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
  identityCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  identityHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  avatarFrame: {
    position: 'relative',
    width: 64,
    height: 64,
  },
  avatarCircle: {
    width: 64,
    height: 64,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.cherry,
    borderWidth: 2,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarInitialText: {
    fontSize: 26,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  avatarAgencyCorner: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    borderWidth: 2,
    borderColor: COLORS.ivoryCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  avatarActionBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  avatarActionText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  avatarResetBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  avatarResetText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
  },
  settingsBlock: {
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.ivoryBeige,
  },
  fieldGroup: {
    gap: 4,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.ivorySubtleInk,
    letterSpacing: 0.4,
  },
  fieldInput: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    backgroundColor: COLORS.ivoryCream,
    paddingHorizontal: SPACING.sm,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  fieldInputDisabled: {
    backgroundColor: COLORS.ivoryWell,
    color: COLORS.ivorySubtleInk,
  },
  saveSettingsBtn: {
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.successDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
  },
  saveSettingsText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  disabledBtn: {
    opacity: 0.55,
  },
  identityText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  fullName: {
    fontSize: 17,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  rankLine: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  metaGrid: {
    gap: SPACING.xs,
    backgroundColor: COLORS.ivoryWell,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    padding: SPACING.sm,
  },
  metaItem: {
    minWidth: 0,
    gap: 2,
    paddingVertical: 4,
  },
  metaLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.mutedCherry,
  },
  metaValue: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  verifiedInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  prefsCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.surfaceHigh,
    letterSpacing: 0.6,
  },
  switchRow: {
    minHeight: TOUCH_MIN + 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  switchLabelWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  switchTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  switchTitle: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  switchSub: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.ivorySubtleInk,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.ivoryBeige,
  },
  linksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  compactColumn: {
    flexDirection: 'column',
  },
  compactFullWidth: {
    flex: 0,
    width: '100%',
  },
  linkBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  logoutBtn: {
    minHeight: TOUCH_MIN + 8,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.errorContainer,
    borderWidth: 1,
    borderColor: COLORS.error,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: SPACING.xs,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.ivoryCard,
    letterSpacing: 0.5,
  },
  pressed: {
    opacity: 0.82,
  },
});

export default ResponderProfileScreen;
