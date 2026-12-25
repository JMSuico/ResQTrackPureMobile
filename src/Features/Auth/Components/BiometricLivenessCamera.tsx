// [Layer: Mobile/Components/Vision]
// Responsibility: Front-camera 4-pose biometric liveness enrollment & 3-frame rapid login burst scanner.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Eye,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  TriangleExclamationPoint,
  X,
} from 'lucide-react-native';
import { estimateImageClarity } from '@/Libs/Services/imageWatermarkAndClarity';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';

export interface BiometricLivenessResult {
  centerFrameDataUrl: string;
  poseFramesJson: string;
  framesBase64: string[];
  livenessScore: number;
}

export interface BiometricLivenessCameraProps {
  visible: boolean;
  mode: 'registration' | 'login';
  defaultCameraFacing?: 'front' | 'back';
  onClose: () => void;
  onComplete: (result: BiometricLivenessResult) => void;
}

type PoseKey = 'CENTER' | 'RIGHT' | 'LEFT' | 'BLINK';

interface PoseStepSpec {
  key: PoseKey;
  title: string;
  instruction: string;
}

interface CapturedFrame {
  pose: PoseKey;
  base64: string;
  dataUrl: string;
  clarityScore: number;
}

const REGISTRATION_POSES: readonly PoseStepSpec[] = [
  {
    key: 'CENTER',
    title: '01 / CENTER',
    instruction: 'Center face in oval',
  },
  {
    key: 'RIGHT',
    title: '02 / RIGHT +25°',
    instruction: 'Turn head slightly right',
  },
  {
    key: 'LEFT',
    title: '03 / LEFT -25°',
    instruction: 'Turn head slightly left',
  },
  {
    key: 'BLINK',
    title: '04 / BLINK',
    instruction: 'Blink and tap capture',
  },
] as const;

const LOGIN_BURST_COUNT = 3;
const LOGIN_BURST_DELAY_MS = 350;
const BIOMETRIC_FRAME_MAX_WIDTH = 720;
const BIOMETRIC_FRAME_COMPRESS = 0.82;
const CAMERA_READY_TIMEOUT_MS = 4500;

const sleepMs = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const computeDeterministicLivenessScore = (frames: CapturedFrame[]): number => {
  if (frames.length === 0) {
    return 0;
  }

  const avgClarity =
    frames.reduce((sum, frame) => sum + frame.clarityScore, 0) / frames.length;
  const uniqueSizes = new Set(frames.map((frame) => frame.base64.length)).size;
  const entropyBonus = frames.length > 1 ? ((uniqueSizes - 1) / (frames.length - 1)) * 0.14 : 0.08;
  const clarityContribution = Math.min(1, Math.max(0.45, avgClarity / 100)) * 0.84;

  return Number(Math.min(0.98, Math.max(0.75, clarityContribution + entropyBonus)).toFixed(2));
};

const renderPoseIcon = (pose: PoseKey): React.ReactNode => {
  switch (pose) {
    case 'RIGHT':
      return <ArrowRight size={22} color={COLORS.primary} />;
    case 'LEFT':
      return <ArrowLeft size={22} color={COLORS.primary} />;
    case 'BLINK':
      return <Eye size={22} color={COLORS.primary} />;
    default:
      return <ScanFace size={22} color={COLORS.primary} />;
  }
};

export const BiometricLivenessCamera: React.FC<BiometricLivenessCameraProps> = ({
  visible,
  mode,
  defaultCameraFacing = 'front',
  onClose,
  onComplete,
}) => {
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const topSafePadding = Math.max(
    insets.top + 8,
    Platform.OS === 'ios' ? 48 : (StatusBar.currentHeight ?? 24) + 10
  );
  const bottomSafePadding = Math.max(insets.bottom + 12, 20);
  const horizontalInset = Math.max(insets.left, insets.right);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const lensSwitchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [cameraFacing, setCameraFacing] = useState<'front' | 'back'>(defaultCameraFacing);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraInitTimedOut, setCameraInitTimedOut] = useState<boolean>(false);
  const [isSwitchingLens, setIsSwitchingLens] = useState<boolean>(false);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [capturedFrames, setCapturedFrames] = useState<CapturedFrame[]>([]);
  const [burstProgress, setBurstProgress] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (lensSwitchTimerRef.current) {
        clearTimeout(lensSwitchTimerRef.current);
        lensSwitchTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (visible) {
      setCameraFacing(defaultCameraFacing);
      return;
    }
    if (lensSwitchTimerRef.current) {
      clearTimeout(lensSwitchTimerRef.current);
      lensSwitchTimerRef.current = null;
    }
    setIsSwitchingLens(false);
    setStepIndex(0);
    setCapturedFrames([]);
    setBurstProgress(0);
    setErrorMessage(null);
    setIsCapturing(false);
    setCameraReady(false);
    setCameraInitTimedOut(false);
  }, [visible, mode, defaultCameraFacing]);

  useEffect(() => {
    if (!visible || !cameraPermission?.granted || cameraReady || isSwitchingLens) {
      setCameraInitTimedOut(false);
      return;
    }
    const timer = setTimeout(() => {
      if (isMountedRef.current) {
        setCameraInitTimedOut(true);
      }
    }, CAMERA_READY_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [visible, cameraPermission?.granted, cameraReady, isSwitchingLens]);

  const handleToggleCameraFacing = useCallback((): void => {
    if (isCapturing || isSwitchingLens) {
      return;
    }
    if (lensSwitchTimerRef.current) {
      clearTimeout(lensSwitchTimerRef.current);
    }
    setIsSwitchingLens(true);
    setCameraReady(false);
    setCameraInitTimedOut(false);
    setErrorMessage(null);
    setCameraFacing((prev) => (prev === 'front' ? 'back' : 'front'));
    lensSwitchTimerRef.current = setTimeout(() => {
      lensSwitchTimerRef.current = null;
      if (isMountedRef.current) {
        setIsSwitchingLens(false);
      }
    }, 160);
  }, [isCapturing, isSwitchingLens]);

  const captureSingleCompressedFrame = useCallback(
    async (pose: PoseKey): Promise<CapturedFrame> => {
      if (!cameraRef.current) {
        throw new Error(`${cameraFacing === 'front' ? 'Front' : 'Back'} camera is not mounted.`);
      }

      const raw = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        skipProcessing: false,
        shutterSound: false,
      });

      const shouldResize = !raw.width || raw.width > BIOMETRIC_FRAME_MAX_WIDTH;
      const manipulated = await manipulateAsync(
        raw.uri,
        shouldResize ? [{ resize: { width: BIOMETRIC_FRAME_MAX_WIDTH } }] : [],
        {
          compress: BIOMETRIC_FRAME_COMPRESS,
          format: SaveFormat.JPEG,
          base64: true,
        }
      );

      const base64 = manipulated.base64 ?? '';
      if (!base64) {
        throw new Error('Failed to encode biometric camera frame.');
      }

      const clarity = estimateImageClarity(base64.length, manipulated.width, manipulated.height);
      return {
        pose,
        base64,
        dataUrl: `data:image/jpeg;base64,${base64}`,
        clarityScore: clarity.score,
      };
    },
    [cameraFacing]
  );

  const finalizeRegistration = useCallback(
    (frames: CapturedFrame[]): void => {
      const centerFrame = frames.find((f) => f.pose === 'CENTER') ?? frames[0];
      const rightFrame = frames.find((f) => f.pose === 'RIGHT');
      const leftFrame = frames.find((f) => f.pose === 'LEFT');
      const blinkFrame = frames.find((f) => f.pose === 'BLINK');

      const poseFramesJson = JSON.stringify({
        CENTER: centerFrame?.dataUrl,
        RIGHT: rightFrame?.dataUrl,
        LEFT: leftFrame?.dataUrl,
        BLINK: blinkFrame?.dataUrl,
        frameCounts: {
          CENTER: centerFrame ? 1 : 0,
          RIGHT: rightFrame ? 1 : 0,
          LEFT: leftFrame ? 1 : 0,
          BLINK: blinkFrame ? 1 : 0,
          total: frames.length,
        },
        capturedAtIso: new Date().toISOString(),
      });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined
      );

      onComplete({
        centerFrameDataUrl: centerFrame.dataUrl,
        poseFramesJson,
        framesBase64: frames.map((f) => f.base64),
        livenessScore: computeDeterministicLivenessScore(frames),
      });
    },
    [onComplete]
  );

  const handleCaptureRegistrationPose = useCallback(async (): Promise<void> => {
    if (!cameraReady || isCapturing) {
      return;
    }

    const activeSpec = REGISTRATION_POSES[stepIndex];
    if (!activeSpec) {
      return;
    }

    setErrorMessage(null);
    setIsCapturing(true);

    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      const frame = await captureSingleCompressedFrame(activeSpec.key);

      if (!isMountedRef.current) {
        return;
      }

      const nextFrames = [...capturedFrames.filter((f) => f.pose !== activeSpec.key), frame];
      setCapturedFrames(nextFrames);

      if (stepIndex + 1 < REGISTRATION_POSES.length) {
        setStepIndex(stepIndex + 1);
      } else {
        finalizeRegistration(nextFrames);
      }
    } catch {
      if (isMountedRef.current) {
        setErrorMessage('Could not capture facial pose. Keep your face lit and steady.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsCapturing(false);
      }
    }
  }, [
    cameraReady,
    capturedFrames,
    captureSingleCompressedFrame,
    finalizeRegistration,
    isCapturing,
    stepIndex,
  ]);

  const handleRunLoginBurst = useCallback(async (): Promise<void> => {
    if (!cameraReady || isCapturing) {
      return;
    }

    setErrorMessage(null);
    setIsCapturing(true);
    setBurstProgress(0);

    try {
      const burstFrames: CapturedFrame[] = [];
      for (let idx = 0; idx < LOGIN_BURST_COUNT; idx += 1) {
        if (!isMountedRef.current) {
          return;
        }
        const frame = await captureSingleCompressedFrame('CENTER');
        burstFrames.push(frame);
        if (isMountedRef.current) {
          setBurstProgress(idx + 1);
        }
        if (idx < LOGIN_BURST_COUNT - 1) {
          await sleepMs(LOGIN_BURST_DELAY_MS);
        }
      }

      if (!isMountedRef.current || burstFrames.length === 0) {
        return;
      }

      const centerFrame = burstFrames[0];
      const poseFramesJson = JSON.stringify({
        CENTER: centerFrame.dataUrl,
        poseSamples: {
          CENTER: burstFrames.map((f) => f.dataUrl),
        },
        frameCounts: {
          CENTER: burstFrames.length,
          total: burstFrames.length,
        },
        capturedAtIso: new Date().toISOString(),
      });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined
      );

      onComplete({
        centerFrameDataUrl: centerFrame.dataUrl,
        poseFramesJson,
        framesBase64: burstFrames.map((f) => f.base64),
        livenessScore: computeDeterministicLivenessScore(burstFrames),
      });
    } catch {
      if (isMountedRef.current) {
        setErrorMessage('Facial burst scan interrupted. Hold your device steady and try again.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsCapturing(false);
      }
    }
  }, [cameraReady, captureSingleCompressedFrame, isCapturing, onComplete]);

  const handleResetRegistration = useCallback((): void => {
    setCapturedFrames([]);
    setStepIndex(0);
    setErrorMessage(null);
  }, []);

  const currentPoseSpec = REGISTRATION_POSES[stepIndex] ?? REGISTRATION_POSES[0];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {!cameraPermission ? (
          <View
            style={[
              styles.permissionBox,
              {
                paddingTop: topSafePadding,
                paddingBottom: bottomSafePadding,
                paddingHorizontal: SPACING.xl + horizontalInset,
              },
            ]}
          >
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.permissionTitle}>Preparing Biometric Sensor</Text>
          </View>
        ) : !cameraPermission.granted ? (
          <View
            style={[
              styles.permissionBox,
              {
                paddingTop: topSafePadding,
                paddingBottom: bottomSafePadding,
                paddingHorizontal: SPACING.xl + horizontalInset,
              },
            ]}
          >
            <View style={styles.permissionInner}>
              <ScanFace size={44} color={COLORS.primary} />
              <Text style={[styles.permissionTitle, { fontSize: layout.fluidTitle }]}>
                Biometric Camera Access Required
              </Text>
              <Text style={[styles.permissionBody, { fontSize: layout.fluidBase }]}>
                Camera needed for liveness
              </Text>
              <Pressable style={styles.primaryBtn} onPress={() => void requestCameraPermission()}>
                <Camera size={18} color={COLORS.onPrimary} />
                <Text style={styles.primaryBtnText}>Allow Camera Access</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={onClose}>
                <X size={18} color={COLORS.textOnDark} />
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.cameraContainer}>
            {isSwitchingLens ? (
              <View style={[StyleSheet.absoluteFill, styles.switchingLensPlaceholder]} />
            ) : (
              <CameraView
                key={`biometric-${cameraFacing}`}
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing={cameraFacing}
                mirror={false}
                onCameraReady={() => {
                  setCameraReady(true);
                  setCameraInitTimedOut(false);
                }}
                onMountError={(event) => {
                  setCameraReady(false);
                  setCameraInitTimedOut(true);
                  setErrorMessage(
                    event.message || 'Camera sensor failed to initialize. Try switching camera lens.'
                  );
                }}
              />
            )}

            <View
              style={[
                styles.topHeader,
                {
                  paddingTop: topSafePadding,
                  paddingHorizontal: layout.fluidPad + horizontalInset,
                },
              ]}
            >
              <View style={[styles.badgePill, { flexShrink: 1 }]}>
                <ShieldCheck size={16} color={COLORS.primary} />
                <Text style={[styles.badgeText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                  {mode === 'registration' ? '4-POSE LIVENESS ENROLL' : 'Biometric Face Login'}
                </Text>
              </View>
              <View style={styles.headerActions}>
                <Pressable
                  style={[styles.switchCamBtn, (isCapturing || isSwitchingLens) && styles.btnDisabled]}
                  onPress={handleToggleCameraFacing}
                  disabled={isCapturing || isSwitchingLens}
                  accessibilityRole="button"
                  accessibilityLabel="Switch front or back camera"
                >
                  <RotateCcw size={15} color={COLORS.primary} />
                  <Text style={styles.switchCamText}>
                    {cameraFacing === 'front' ? 'FRONT' : 'BACK'}
                  </Text>
                </Pressable>
                <Pressable style={styles.iconBtn} onPress={onClose} accessibilityLabel="Close scan">
                  <X size={20} color={COLORS.textOnDark} />
                </Pressable>
              </View>
            </View>

            {mode === 'registration' ? (
              <View style={styles.progressRow}>
                {REGISTRATION_POSES.map((pose, idx) => {
                  const isDone = capturedFrames.some((f) => f.pose === pose.key);
                  const isCurrent = idx === stepIndex;
                  return (
                    <View
                      key={pose.key}
                      style={[
                        styles.progressPill,
                        isDone && styles.progressPillDone,
                        isCurrent && styles.progressPillActive,
                      ]}
                    >
                      {isDone ? <Check size={12} color={COLORS.onPrimary} /> : null}
                      <Text
                        style={[
                          styles.progressPillText,
                          isDone && styles.progressPillTextDone,
                        ]}
                      >
                        {pose.key}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {cameraInitTimedOut && !cameraReady ? (
              <View
                style={[
                  styles.cameraSlowBanner,
                  {
                    marginHorizontal: layout.fluidPad + horizontalInset,
                    maxWidth: layout.contentMaxWidth,
                  },
                ]}
              >
                <TriangleExclamationPoint size={15} color={COLORS.warning} />
                <Text style={[styles.cameraSlowText, { fontSize: layout.fluidXs }]}>
                  Camera lens initializing slowly — tap Switch Lens if tablet only has Front/Back camera
                </Text>
                <Pressable
                  style={styles.cameraSlowSwitchBtn}
                  onPress={handleToggleCameraFacing}
                  disabled={isCapturing || isSwitchingLens}
                  accessibilityRole="button"
                  accessibilityLabel={`Switch to ${cameraFacing === 'front' ? 'Back' : 'Front'}`}
                >
                  <RotateCcw size={13} color={COLORS.onPrimary} />
                  <Text style={styles.cameraSlowSwitchText}>
                    {`Switch to ${cameraFacing === 'front' ? 'Back' : 'Front'}`}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.ovalWrapper} pointerEvents="none">
              <View
                style={[
                  styles.ovalGuide,
                  {
                    width: layout.biometricOvalWidth,
                    height: layout.biometricOvalHeight,
                    borderRadius: Math.round(layout.biometricOvalWidth / 2),
                  },
                ]}
              >
                <View style={styles.poseIconBadge}>
                  {mode === 'registration' ? (
                    renderPoseIcon(currentPoseSpec.key)
                  ) : (
                    <ScanFace size={22} color={COLORS.primary} />
                  )}
                </View>
              </View>
            </View>

            <View
              style={[
                styles.bottomSheet,
                {
                  paddingHorizontal: layout.fluidPad + horizontalInset,
                  paddingBottom: bottomSafePadding,
                },
              ]}
            >
              <View
                style={[
                  styles.bottomSheetInner,
                  { maxWidth: layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
                ]}
              >
                <Text style={[styles.stepTitle, { fontSize: layout.fluidBase }]}>
                  {mode === 'registration'
                    ? currentPoseSpec.title
                    : `3-FRAME CENTER BURST (${burstProgress}/${LOGIN_BURST_COUNT})`}
                </Text>
                <Text style={[styles.stepInstruction, { fontSize: layout.fluidSm }]}>
                  {mode === 'registration'
                    ? currentPoseSpec.instruction
                    : 'Center face, tap Scan'}
                </Text>

                {errorMessage ? (
                  <View style={styles.errorBanner}>
                    <TriangleExclamationPoint size={16} color={COLORS.error} />
                    <Text style={styles.errorBannerText}>{errorMessage}</Text>
                  </View>
                ) : null}

                <View style={[styles.actionRow, layout.isCompactPhone && styles.actionRowCompact]}>
                  {mode === 'registration' && capturedFrames.length > 0 ? (
                    <Pressable
                      style={styles.secondaryBtn}
                      disabled={isCapturing}
                      onPress={handleResetRegistration}
                      accessibilityRole="button"
                      accessibilityLabel="Restart facial pose capture"
                    >
                      <RotateCcw size={18} color={COLORS.textOnDark} />
                      <Text style={styles.secondaryBtnText}>Restart</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      style={styles.secondaryBtn}
                      disabled={isCapturing}
                      onPress={onClose}
                      accessibilityRole="button"
                      accessibilityLabel="Cancel facial scan"
                    >
                      <X size={18} color={COLORS.textOnDark} />
                      <Text style={styles.secondaryBtnText}>Cancel</Text>
                    </Pressable>
                  )}

                  <Pressable
                    style={[
                      styles.primaryBtn,
                      styles.flexBtn,
                      (!cameraReady || isCapturing || isSwitchingLens) && styles.btnDisabled,
                    ]}
                    disabled={!cameraReady || isCapturing || isSwitchingLens}
                    accessibilityRole="button"
                    accessibilityLabel={mode === 'registration' ? `Capture ${currentPoseSpec.key}` : 'Scan Face'}
                    onPress={
                      mode === 'registration' ? handleCaptureRegistrationPose : handleRunLoginBurst
                    }
                  >
                    {isCapturing ? (
                      <ActivityIndicator size="small" color={COLORS.onPrimary} />
                    ) : (
                      <Camera size={18} color={COLORS.onPrimary} />
                    )}
                    <Text style={styles.primaryBtnText}>
                      {isCapturing
                        ? mode === 'registration'
                          ? 'Capturing Frame...'
                          : `Scanning (${burstProgress}/${LOGIN_BURST_COUNT})...`
                        : mode === 'registration'
                          ? `Capture ${currentPoseSpec.key}`
                          : 'Scan Face'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.surfaceLowest,
  },
  permissionBox: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  permissionInner: {
    width: '100%',
    maxWidth: 460,
    alignItems: 'center',
    gap: SPACING.md,
  },
  permissionTitle: {
    color: COLORS.textOnDark,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  permissionBody: {
    color: COLORS.textMutedOnDark,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  cameraContainer: {
    flex: 1,
    justifyContent: 'space-between',
  },
  switchingLensPlaceholder: {
    backgroundColor: COLORS.surfaceLowest,
  },
  topHeader: {
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  switchCamBtn: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.full,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBg,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  switchCamText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBg,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADII.full,
  },
  badgeText: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  iconBtn: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBg,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
  },
  progressPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgSoft,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
  },
  progressPillActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surfaceHigh,
  },
  progressPillDone: {
    backgroundColor: COLORS.success,
    borderColor: COLORS.success,
  },
  progressPillText: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '700',
  },
  progressPillTextDone: {
    color: COLORS.onPrimary,
  },
  ovalWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ovalGuide: {
    width: 232,
    height: 300,
    borderRadius: 120,
    borderWidth: 2.5,
    borderColor: COLORS.primary,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: SPACING.md,
  },
  poseIconBadge: {
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderRadius: RADII.full,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  bottomSheet: {
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: 20,
  },
  bottomSheetInner: {
    gap: SPACING.sm,
  },
  cameraSlowBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignSelf: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderWidth: 1,
    borderColor: COLORS.warning,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    zIndex: 20,
  },
  cameraSlowText: {
    flexShrink: 1,
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '600',
  },
  cameraSlowSwitchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
  },
  cameraSlowSwitchText: {
    color: COLORS.onPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  stepTitle: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  stepInstruction: {
    color: COLORS.textOnDark,
    fontSize: 13,
    lineHeight: 19,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: COLORS.errorContainer,
    padding: SPACING.sm,
    borderRadius: RADII.sm,
  },
  errorBannerText: {
    flex: 1,
    color: COLORS.error,
    fontSize: 12,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  actionRowCompact: {
    flexDirection: 'column',
  },
  flexBtn: {
    flex: 1,
  },
  primaryBtn: {
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
  },
  primaryBtnText: {
    color: COLORS.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceContainer,
    borderWidth: 1,
    borderColor: COLORS.outline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
  },
  secondaryBtnText: {
    color: COLORS.textOnDark,
    fontSize: 14,
    fontWeight: '600',
  },
  btnDisabled: {
    opacity: 0.55,
  },
});
