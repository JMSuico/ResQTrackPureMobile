// [Layer: App/Auth]
// Unified single-form login screen (zero role radio buttons), server URL drawer, and 3-frame biometric login.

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
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  ScanFace,
  Server,
  ShieldAlert,
  UserPlus,
  X,
} from 'lucide-react-native';
import {
  getServerPresets,
  probeServerHealth,
  type BackendHealthProbeResult,
} from '@/Endpoints/apiClient';
import { ClayButton } from '@/Shared/ClayButton';
import { ClayCard } from '@/Shared/ClayCard';
import { StatusPill } from '@/Shared/StatusPill';
import {
  BiometricLivenessCamera,
  type BiometricLivenessResult,
} from '@/Features/Auth/Components/BiometricLivenessCamera';
import { useSession } from '@/Hooks/useSession';
import { useToasts } from '@/Hooks/useToasts';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';

const LoginScreen: React.FC = () => {
  const layout = useResponsiveLayout();
  const router = useRouter();
  const {
    login,
    biometricLogin,
    isLoading,
    error,
    clearError,
    serverUrl,
    updateServerUrl,
  } = useSession();
  const { showToast } = useToasts();

  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [termsAccepted, setTermsAccepted] = useState<boolean>(true);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const [serverModalOpen, setServerModalOpen] = useState<boolean>(false);
  const [customServerInput, setCustomServerInput] = useState<string>(serverUrl);
  const [savingServer, setSavingServer] = useState<boolean>(false);
  const [testingHealth, setTestingHealth] = useState<boolean>(false);
  const [healthProbe, setHealthProbe] = useState<BackendHealthProbeResult | null>(null);

  const serverPresets = useMemo(() => {
    void serverModalOpen;
    return getServerPresets();
  }, [serverModalOpen]);

  const [biometricModalOpen, setBiometricModalOpen] = useState<boolean>(false);

  const routeByRole = (role: string): void => {
    if (role === 'Civilian') {
      router.replace('/(civilian)/home');
      return;
    }
    if (role === 'Responder') {
      router.replace('/(responder)/incidents');
    }
  };

  const FORGOT_PASSWORD_NOTICE =
    'Password reset is governed via local terminal CLI: .\\manage.ps1 (or .\\start.ps1 createsuperadmin)';

  const handleForgotPassword = (): void => {
    setInfoNotice(FORGOT_PASSWORD_NOTICE);
    showToast(FORGOT_PASSWORD_NOTICE, 'info');
  };

  const handlePasswordLogin = async (): Promise<void> => {
    clearError();
    setLocalError(null);

    if (!termsAccepted) {
      setLocalError('Confirm access terms to continue.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Please enter both your email address and password.');
      return;
    }

    const signedSession = await login(trimmedEmail, password);
    if (signedSession) {
      showToast(`Signed in as ${signedSession.fullName}`, 'success');
      routeByRole(signedSession.role);
    }
  };

  const handleOpenBiometric = (): void => {
    clearError();
    setLocalError(null);
    if (!termsAccepted) {
      setLocalError('Confirm access terms to continue.');
      return;
    }
    setBiometricModalOpen(true);
  };

  const handleBiometricComplete = async (
    result: BiometricLivenessResult
  ): Promise<void> => {
    setBiometricModalOpen(false);
    clearError();
    setLocalError(null);

    if (!termsAccepted) {
      setLocalError('Confirm access terms to continue.');
      return;
    }

    const signedSession = await biometricLogin({
      email: email.trim() || undefined,
      livenessScore: result.livenessScore,
      liveCaptureBase64: result.framesBase64[0],
      liveCaptureFramesBase64: result.framesBase64,
    });

    if (signedSession) {
      showToast(`Biometric login verified for ${signedSession.fullName}`, 'success');
      routeByRole(signedSession.role);
    }
  };

  const handleApplyServerUrl = async (targetUrl: string): Promise<void> => {
    setSavingServer(true);
    try {
      const saved = await updateServerUrl(targetUrl);
      setCustomServerInput(saved);
      setHealthProbe(null);
      setServerModalOpen(false);
      showToast(`Backend target updated to ${saved}`, 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Invalid server URL.';
      showToast(message, 'error');
    } finally {
      setSavingServer(false);
    }
  };

  const handleTestBackendHealth = async (): Promise<void> => {
    const targetUrl = customServerInput.trim() || serverUrl;
    setTestingHealth(true);
    try {
      const result = await probeServerHealth(targetUrl);
      setHealthProbe(result);
    } finally {
      setTestingHealth(false);
    }
  };

  const activeError = localError ?? error;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              padding: layout.fluidPad,
              gap: layout.fluidGap,
              maxWidth: layout.contentMaxWidth,
              width: '100%',
              alignSelf: 'center',
            },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.heroHeader}>
            <View style={styles.brandRow}>
              <View style={styles.brandBadge}>
                <ShieldAlert size={layout.isCompactPhone ? 24 : 28} color={COLORS.cherry} />
              </View>
              <View style={styles.brandTextWrap}>
                <Text style={[styles.eyebrow, { fontSize: layout.fluidXs }]}>
                  KATIPUNAN MUNICIPALITY
                </Text>
                <Text style={[styles.title, { fontSize: layout.fluidHeader }]}>
                  KATIPUNAN RESQTRACK MOBILE
                </Text>
              </View>
            </View>
            <Text style={[styles.subtitle, { fontSize: layout.fluidSm }]}>
              Civilian and responder portal
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setCustomServerInput(serverUrl);
              setHealthProbe(null);
              setServerModalOpen(true);
            }}
            style={styles.serverChip}
          >
            <Server size={15} color={COLORS.blushOnCherry} />
            <Text style={styles.serverChipText} numberOfLines={1}>
              API: {serverUrl}
            </Text>
            <StatusPill label="CONFIGURE" tone="info" surface="dark" />
          </Pressable>

          {activeError ? (
            <ClayCard variant="dark" style={styles.errorBanner}>
              <View style={styles.errorRow}>
                <AlertCircle size={18} color={COLORS.error} />
                <Text style={styles.errorText}>{activeError}</Text>
              </View>
            </ClayCard>
          ) : null}

          <ClayCard variant="ivory" style={styles.formCard}>
            <View style={styles.cardHeaderDivider}>
              <Text style={[styles.cardHeading, { fontSize: layout.fluidTitle }]}>
                Sign In
              </Text>
              <Text style={[styles.cardCaption, { fontSize: layout.fluidSm }]}>
                RESPONDER &amp; CIVILIAN COMMAND ACCESS
              </Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>EMAIL ADDRESS *</Text>
              <View style={styles.inputShell}>
                <Mail size={17} color={COLORS.mutedCherry} />
                <TextInput
                  value={email}
                  onChangeText={(text) => {
                    setEmail(text);
                    if (activeError) {
                      setLocalError(null);
                      clearError();
                    }
                  }}
                  placeholder="resident@katipunan.gov.ph"
                  placeholderTextColor={COLORS.mutedCherry}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.fieldLabelRow}>
                <Text style={styles.fieldLabel}>PASSWORD</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Forgot password"
                  onPress={handleForgotPassword}
                  style={styles.forgotLinkBtn}
                >
                  <Text style={styles.forgotLinkText}>Forgot password?</Text>
                </Pressable>
              </View>
              <View style={styles.inputShell}>
                <Lock size={17} color={COLORS.mutedCherry} />
                <TextInput
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (activeError) {
                      setLocalError(null);
                      clearError();
                    }
                  }}
                  placeholder="Enter password"
                  placeholderTextColor={COLORS.mutedCherry}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  style={styles.input}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toggle password visibility"
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.eyeButton}
                >
                  {showPassword ? (
                    <EyeOff size={18} color={COLORS.mutedCherry} />
                  ) : (
                    <Eye size={18} color={COLORS.mutedCherry} />
                  )}
                </Pressable>
              </View>
            </View>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: termsAccepted }}
              accessibilityLabel="Accept access terms"
              onPress={() => {
                setTermsAccepted((prev) => {
                  const next = !prev;
                  if (next && localError === 'Confirm access terms to continue.') {
                    setLocalError(null);
                  }
                  return next;
                });
              }}
              style={styles.termsRow}
            >
              <View style={[styles.termsCheckbox, termsAccepted && styles.termsCheckboxChecked]}>
                {termsAccepted ? <Check size={14} color={COLORS.ivoryCard} /> : null}
              </View>
              <Text style={styles.termsLabel}>Accept access terms</Text>
            </Pressable>

            {infoNotice ? (
              <View style={styles.infoBanner}>
                <Info size={16} color={COLORS.cherry} />
                <Text style={styles.infoBannerText}>{infoNotice}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss password reset notice"
                  onPress={() => setInfoNotice(null)}
                  style={styles.infoDismissBtn}
                >
                  <X size={16} color={COLORS.mutedCherry} />
                </Pressable>
              </View>
            ) : null}

            <View style={styles.actionsStack}>
              <ClayButton
                title="Sign In"
                variant="cherry"
                loading={isLoading}
                onPress={() => void handlePasswordLogin()}
              />

              <ClayButton
                title="Biometric Face Login"
                variant="ivory"
                disabled={isLoading}
                icon={<ScanFace size={18} color={COLORS.mutedCherry} />}
                onPress={handleOpenBiometric}
                style={styles.biometricBtn}
              />
            </View>
          </ClayCard>

          <ClayCard variant="dark" style={styles.registerCard}>
            <View
              style={[
                styles.registerRow,
                layout.isCompactPhone && styles.registerRowCompact,
              ]}
            >
              <View style={[styles.registerCopy, layout.isCompactPhone && styles.registerCopyCompact]}>
                <Text style={[styles.registerTitle, { fontSize: layout.fluidBase }]}>
                  New Resident or Responder?
                </Text>
                <Text style={[styles.registerSub, { fontSize: layout.fluidSm }]}>
                  Verify ID and face
                </Text>
              </View>
              <Link href="/(auth)/register" asChild>
                <Pressable accessibilityRole="button" style={styles.registerBtn}>
                  <UserPlus size={16} color={COLORS.onPrimary} />
                  <Text style={styles.registerBtnText}>Sign up here</Text>
                </Pressable>
              </Link>
            </View>
          </ClayCard>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={serverModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setServerModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <ClayCard variant="dark" style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Backend Server Target</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setServerModalOpen(false)}
                style={styles.modalClose}
              >
                <X size={20} color={COLORS.textOnDark} />
              </Pressable>
            </View>

            <Text style={styles.modalHint}>
              Choose server preset URL
            </Text>

            <View style={styles.presetList}>
              {serverPresets.map((preset) => {
                const isSelected = serverUrl === preset.url;
                return (
                  <Pressable
                    key={preset.id}
                    accessibilityRole="button"
                    onPress={() => void handleApplyServerUrl(preset.url)}
                    style={[styles.presetRow, isSelected && styles.presetRowActive]}
                  >
                    <View style={styles.presetTextWrap}>
                      <Text style={styles.presetLabel}>{preset.label}</Text>
                      <Text style={styles.presetUrl}>{preset.url}</Text>
                    </View>
                    {isSelected ? <Check size={18} color={COLORS.success} /> : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.customUrlBlock}>
              <Text style={styles.customUrlLabel}>Custom Backend URL</Text>
              <TextInput
                value={customServerInput}
                onChangeText={(text) => {
                  setCustomServerInput(text);
                  setHealthProbe(null);
                }}
                placeholder="http://192.168.1.50:1999"
                placeholderTextColor={COLORS.outline}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.customUrlInput}
              />
              <ClayButton
                title="Test Backend & PostgreSQL DB"
                variant="outline"
                loading={testingHealth}
                disabled={savingServer}
                onPress={() => void handleTestBackendHealth()}
              />
              {healthProbe ? (
                <View
                  style={[
                    styles.healthStatusPill,
                    healthProbe.ok ? styles.healthStatusPillOk : styles.healthStatusPillFail,
                  ]}
                >
                  <View
                    style={[
                      styles.healthStatusDot,
                      { backgroundColor: healthProbe.ok ? COLORS.success : COLORS.error },
                    ]}
                  />
                  <Text
                    style={[
                      styles.healthStatusText,
                      { color: healthProbe.ok ? COLORS.success : COLORS.error },
                    ]}
                  >
                    {healthProbe.message}
                  </Text>
                </View>
              ) : null}
              <ClayButton
                title="Save Custom Server"
                variant="cherry"
                loading={savingServer}
                disabled={testingHealth}
                onPress={() => void handleApplyServerUrl(customServerInput)}
              />
            </View>
          </ClayCard>
        </View>
      </Modal>

      <BiometricLivenessCamera
        visible={biometricModalOpen}
        mode="login"
        defaultCameraFacing="front"
        onClose={() => setBiometricModalOpen(false)}
        onComplete={(result) => void handleBiometricComplete(result)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  heroHeader: {
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  brandBadge: {
    width: 52,
    height: 52,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderColor: COLORS.mutedCherry,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTextWrap: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.blushOnCherry,
    letterSpacing: 0.9,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textMutedOnDark,
  },
  serverChip: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  serverChipText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textOnDark,
  },
  errorBanner: {
    backgroundColor: COLORS.errorContainer,
    borderColor: COLORS.error,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textOnDark,
  },
  formCard: {
    gap: SPACING.md,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
  },
  cardHeaderDivider: {
    gap: 4,
    paddingBottom: SPACING.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.ivoryInputBorder,
  },
  cardHeading: {
    fontSize: 19,
    fontWeight: '900',
    color: COLORS.ivoryHeadingInk,
  },
  cardCaption: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: COLORS.mutedCherry,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: COLORS.ivoryHeadingInk,
  },
  forgotLinkBtn: {
    minHeight: TOUCH_MIN,
    justifyContent: 'center',
    paddingHorizontal: SPACING.xs,
  },
  forgotLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryHeadingInk,
    textDecorationLine: 'underline',
  },
  termsRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
  },
  termsCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryHeadingInk,
    backgroundColor: COLORS.ivoryWell,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsCheckboxChecked: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherry,
  },
  termsLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ivoryHeadingInk,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs,
    paddingVertical: SPACING.xs,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
    color: COLORS.ivoryHeadingInk,
  },
  infoDismissBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputShell: {
    minHeight: TOUCH_MIN + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  input: {
    flex: 1,
    minHeight: TOUCH_MIN,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.ivoryHeadingInk,
  },
  eyeButton: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsStack: {
    gap: SPACING.sm + 2,
    marginTop: 4,
  },
  biometricBtn: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryInputBorder,
  },
  registerCard: {
    gap: SPACING.sm,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  registerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  registerRowCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  registerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  registerCopyCompact: {
    flex: 0,
  },
  registerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  registerSub: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textMutedOnDark,
  },
  registerBtn: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  registerBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.modalBackdropDeep,
    justifyContent: 'flex-end',
    padding: SPACING.md,
  },
  modalCard: {
    gap: SPACING.md,
    borderColor: COLORS.primary,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  modalClose: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHint: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textMutedOnDark,
  },
  presetList: {
    gap: SPACING.sm,
  },
  presetRow: {
    minHeight: TOUCH_MIN + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceDim,
    borderWidth: 1,
    borderColor: COLORS.surfaceVariant,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  presetRowActive: {
    borderColor: COLORS.success,
    backgroundColor: COLORS.surfaceHigh,
  },
  presetTextWrap: {
    flex: 1,
    gap: 2,
  },
  presetLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textOnDark,
  },
  presetUrl: {
    fontSize: 12,
    color: COLORS.tertiary,
  },
  customUrlBlock: {
    gap: SPACING.sm,
    paddingTop: 4,
  },
  customUrlLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textOnDark,
  },
  customUrlInput: {
    minHeight: TOUCH_MIN,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.outline,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    color: COLORS.textOnDark,
    fontSize: 13,
    fontWeight: '600',
  },
  healthStatusPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  healthStatusPillOk: {
    backgroundColor: COLORS.successDark,
    borderColor: COLORS.success,
  },
  healthStatusPillFail: {
    backgroundColor: COLORS.errorContainer,
    borderColor: COLORS.error,
  },
  healthStatusDot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
    flexShrink: 0,
  },
  healthStatusText: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
});

export default LoginScreen;
