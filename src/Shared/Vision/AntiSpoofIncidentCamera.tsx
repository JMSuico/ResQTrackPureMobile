// [Layer: Mobile/Components/Vision]
// Responsibility: Anti-spoofing live rear-camera incident capture with GPS/PlusCode HUD, watermark preview, and clarity check.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis, ZERO gallery pickers.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  Check,
  Crosshair,
  MapPin,
  Maximize2,
  RotateCcw,
  Scan,
  ShieldCheck,
  TriangleExclamationPoint,
  X,
  Zap,
  ZapOff,
} from 'lucide-react-native';
import {
  buildWatermarkBanner,
  processIncidentCapture,
  type ProcessedIncidentCapture,
} from '@/Libs/Services/imageWatermarkAndClarity';
import { encodePlusCode, formatLocationPlusCode } from '@/Libs/Domain/plusCode';
import { buildFluidContainerStyle, useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import type { CameraFovMode } from '@/Types/contracts';

export interface AntiSpoofIncidentCaptureResult {
  uri: string;
  dataUrl: string;
  isBlurry: boolean;
  clarityScore: number;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  locationLabel: string;
  cameraFovMode?: CameraFovMode;
}

export interface AntiSpoofIncidentCameraProps {
  visible: boolean;
  onClose: () => void;
  onCapture: (result: AntiSpoofIncidentCaptureResult) => void;
}

interface GpsFixState {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  plusCode: string;
  locationLabel: string;
  timestampMs: number;
}

interface FrozenCaptureState {
  processed: ProcessedIncidentCapture;
  gps: GpsFixState;
  cameraFovMode: CameraFovMode;
}

const CAMERA_READY_TIMEOUT_MS = 4500;

const formatFixToState = (coords: Location.LocationObjectCoords, timestamp: number): GpsFixState => {
  const shortCode = formatLocationPlusCode(coords.latitude, coords.longitude, true);
  const plusCode = shortCode || encodePlusCode(coords.latitude, coords.longitude, 11) || 'UNRESOLVED';
  const accuracy =
    typeof coords.accuracy === 'number' && Number.isFinite(coords.accuracy)
      ? Math.round(coords.accuracy)
      : null;

  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy,
    plusCode,
    locationLabel: `${plusCode} (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)})`,
    timestampMs: Math.round(timestamp || Date.now()),
  };
};

export const AntiSpoofIncidentCamera: React.FC<AntiSpoofIncidentCameraProps> = ({
  visible,
  onClose,
  onCapture,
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

  const [cameraFacing, setCameraFacing] = useState<'back' | 'front'>('back');
  const [cameraFovMode, setCameraFovMode] = useState<CameraFovMode>('WIDE_ANGLE');
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraInitTimedOut, setCameraInitTimedOut] = useState<boolean>(false);
  const [isSwitchingLens, setIsSwitchingLens] = useState<boolean>(false);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [gpsFix, setGpsFix] = useState<GpsFixState | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [frozenCapture, setFrozenCapture] = useState<FrozenCaptureState | null>(null);
  const [clockIso, setClockIso] = useState<string>(() => new Date().toISOString().slice(11, 19));

  const reticleSize = Math.round(
    Math.min(280, Math.max(176, Math.min(layout.width * 0.58, layout.height * 0.3)))
  );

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
    if (!visible) {
      if (lensSwitchTimerRef.current) {
        clearTimeout(lensSwitchTimerRef.current);
        lensSwitchTimerRef.current = null;
      }
      setIsSwitchingLens(false);
      setFrozenCapture(null);
      setCaptureError(null);
      setCameraReady(false);
      setCameraInitTimedOut(false);
      setTorchEnabled(false);
      setCameraFacing('back');
      setCameraFovMode('WIDE_ANGLE');
      return;
    }

    const clockInterval = setInterval(() => {
      setClockIso(new Date().toISOString().slice(11, 19));
    }, 1000);

    return () => {
      clearInterval(clockInterval);
    };
  }, [visible]);

  useEffect(() => {
    if (
      !visible ||
      !cameraPermission?.granted ||
      Boolean(frozenCapture) ||
      cameraReady ||
      isSwitchingLens
    ) {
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
  }, [visible, cameraPermission?.granted, frozenCapture, cameraReady, isSwitchingLens]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    let isCancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    const startGpsTelemetry = async (): Promise<void> => {
      setGpsError(null);
      try {
        const currentPermission = await Location.getForegroundPermissionsAsync();
        const resolved = currentPermission.granted
          ? currentPermission
          : await Location.requestForegroundPermissionsAsync();

        if (!resolved.granted) {
          if (!isCancelled) {
            setGpsError('Location permission is required for anti-spoofing incident capture.');
          }
          return;
        }

        const initialFix = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Highest,
        });

        if (!isCancelled) {
          setGpsFix(formatFixToState(initialFix.coords, initialFix.timestamp));
        }

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 3000,
            distanceInterval: 2,
          },
          (updated) => {
            if (!isCancelled) {
              setGpsFix(formatFixToState(updated.coords, updated.timestamp));
            }
          }
        );
      } catch {
        if (!isCancelled) {
          setGpsError('Waiting for hardware GPS lock. Ensure device Location Services are enabled.');
        }
      }
    };

    void startGpsTelemetry();

    return () => {
      isCancelled = true;
      subscription?.remove();
    };
  }, [visible]);

  const handleRequestCamera = useCallback(async (): Promise<void> => {
    await requestCameraPermission();
  }, [requestCameraPermission]);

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
    setCaptureError(null);
    setCameraFacing((prev) => {
      const next = prev === 'back' ? 'front' : 'back';
      if (next === 'front') {
        setTorchEnabled(false);
      }
      return next;
    });
    lensSwitchTimerRef.current = setTimeout(() => {
      lensSwitchTimerRef.current = null;
      if (isMountedRef.current) {
        setIsSwitchingLens(false);
      }
    }, 160);
  }, [isCapturing, isSwitchingLens]);

  const handleSnapEvidence = useCallback(async (): Promise<void> => {
    if (!cameraRef.current || !cameraReady || isCapturing) {
      return;
    }

    setCaptureError(null);
    setIsCapturing(true);

    try {
      let resolvedGps = gpsFix;
      if (!resolvedGps) {
        const fresh = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Highest,
        }).catch(() => null);
        if (fresh) {
          resolvedGps = formatFixToState(fresh.coords, fresh.timestamp);
          setGpsFix(resolvedGps);
        }
      }

      if (!resolvedGps) {
        setCaptureError('Hardware GPS coordinates are not locked yet. Wait a moment and retry.');
        setIsCapturing(false);
        return;
      }

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);

      const snapshot = await cameraRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: false,
      });

      const processed = await processIncidentCapture({
        uri: snapshot.uri,
        sourceWidth: snapshot.width,
        latitude: resolvedGps.latitude,
        longitude: resolvedGps.longitude,
        timestampMs: Date.now(),
        maxWidth: 1280,
        compress: 0.88,
      });

      setFrozenCapture({ processed, gps: resolvedGps, cameraFovMode });

      if (processed.clarity.isBlurry) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
          () => undefined
        );
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => undefined
        );
      }
    } catch {
      setCaptureError('Unable to capture live frame. Please steady the device and try again.');
    } finally {
      setIsCapturing(false);
    }
  }, [cameraFovMode, cameraReady, gpsFix, isCapturing]);

  const handleRetake = useCallback((): void => {
    setFrozenCapture(null);
    setCaptureError(null);
  }, []);

  const handleConfirmFrozen = useCallback((): void => {
    if (!frozenCapture) {
      return;
    }

    onCapture({
      uri: frozenCapture.processed.uri,
      dataUrl: frozenCapture.processed.dataUrl,
      isBlurry: frozenCapture.processed.clarity.isBlurry,
      clarityScore: frozenCapture.processed.clarity.score,
      latitude: frozenCapture.gps.latitude,
      longitude: frozenCapture.gps.longitude,
      accuracy: frozenCapture.gps.accuracy,
      locationLabel: frozenCapture.gps.locationLabel,
      cameraFovMode: frozenCapture.cameraFovMode,
    });
  }, [frozenCapture, onCapture]);

  const liveWatermarkPreview = gpsFix
    ? buildWatermarkBanner(gpsFix.latitude, gpsFix.longitude, Date.now())
    : `RESQTRACK LIVE GPS | ACQUIRING LOCK | UTC ${clockIso}`;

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
              buildFluidContainerStyle(layout),
              {
                paddingTop: topSafePadding,
                paddingBottom: bottomSafePadding,
                paddingHorizontal: SPACING.xl + horizontalInset,
              },
            ]}
          >
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={[styles.permissionTitle, { fontSize: layout.fluidTitle }]}>
              Initializing Live Camera
            </Text>
          </View>
        ) : !cameraPermission.granted ? (
          <View
            style={[
              styles.permissionBox,
              buildFluidContainerStyle(layout),
              {
                paddingTop: topSafePadding,
                paddingBottom: bottomSafePadding,
                paddingHorizontal: SPACING.xl + horizontalInset,
              },
            ]}
          >
            <ShieldCheck size={42} color={COLORS.primary} />
            <Text style={[styles.permissionTitle, { fontSize: layout.fluidTitle }]}>
              Live Camera Access Required
            </Text>
            <Text style={[styles.permissionBody, { fontSize: layout.fluidSm }]}>
              Live GPS camera required
            </Text>
            <Pressable
              style={[
                styles.primaryActionBtn,
                { minHeight: layout.touchMin + 4, paddingHorizontal: layout.fluidPad },
              ]}
              onPress={handleRequestCamera}
            >
              <Camera size={18} color={COLORS.onPrimary} />
              <Text style={[styles.primaryActionText, { fontSize: layout.fluidSm }]}>
                Grant Camera Permission
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.secondaryActionBtn,
                { minHeight: layout.touchMin + 4, paddingHorizontal: layout.fluidPad },
              ]}
              onPress={onClose}
            >
              <X size={18} color={COLORS.textOnDark} />
              <Text style={[styles.secondaryActionText, { fontSize: layout.fluidSm }]}>Cancel</Text>
            </Pressable>
          </View>
        ) : frozenCapture ? (
          <View style={styles.previewContainer}>
            <View
              style={[
                styles.topHeader,
                {
                  paddingTop: topSafePadding,
                  paddingHorizontal: layout.fluidPad + horizontalInset,
                  gap: layout.fluidGap,
                },
              ]}
            >
              <View style={styles.badgePill}>
                <ShieldCheck size={16} color={COLORS.success} />
                <Text style={[styles.badgeText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                  SNAPSHOT FROZEN
                </Text>
              </View>
              <Pressable
                style={[styles.iconBtn, { width: layout.touchMin, height: layout.touchMin }]}
                onPress={onClose}
                accessibilityLabel="Close camera"
              >
                <X size={20} color={COLORS.textOnDark} />
              </Pressable>
            </View>

            <View
              style={[
                styles.previewImageWrap,
                {
                  marginTop: layout.fluidPad,
                  marginBottom: layout.fluidPad,
                  marginHorizontal: layout.fluidPad + horizontalInset,
                },
              ]}
            >
              <Image
                source={{ uri: frozenCapture.processed.uri }}
                style={styles.previewImage}
                resizeMode={frozenCapture.cameraFovMode === 'WIDE_ANGLE' ? 'contain' : 'cover'}
              />
              <View
                style={[
                  styles.watermarkOverlay,
                  { paddingHorizontal: layout.fluidPad },
                ]}
              >
                <Text
                  style={[styles.watermarkText, { fontSize: layout.fluidXs }]}
                  numberOfLines={2}
                >
                  {frozenCapture.processed.watermarkBanner}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.previewFooter,
                {
                  paddingHorizontal: layout.fluidPad + horizontalInset,
                  paddingBottom: bottomSafePadding,
                },
              ]}
            >
              <View
                style={{
                  maxWidth: layout.contentMaxWidth,
                  width: '100%',
                  alignSelf: 'center',
                  gap: layout.fluidGap,
                }}
              >
              {frozenCapture.processed.clarity.isBlurry ? (
                <View style={[styles.blurNoticeBox, { padding: layout.fluidPad }]}>
                  <TriangleExclamationPoint size={20} color={COLORS.warning} />
                  <View style={styles.noticeTextCol}>
                    <Text style={[styles.blurNoticeTitle, { fontSize: layout.fluidSm }]}>
                      Motion Blur Detected ({frozenCapture.processed.clarity.score}% Clarity)
                    </Text>
                    <Text style={[styles.blurNoticeBody, { fontSize: layout.fluidXs }]}>
                      Recommend retaking a sharper photo for automated AI dispatch. Using a blurry
                      frame flags the report for manual LDRRMO verification.
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={[styles.sharpNoticeBox, { padding: layout.fluidPad }]}>
                  <Check size={20} color={COLORS.success} />
                  <View style={styles.noticeTextCol}>
                    <Text style={[styles.sharpNoticeTitle, { fontSize: layout.fluidSm }]}>
                      Sharp Evidence Verified ({frozenCapture.processed.clarity.score}% Clarity)
                    </Text>
                    <Text style={[styles.sharpNoticeBody, { fontSize: layout.fluidXs }]}>
                      {frozenCapture.gps.locationLabel}
                    </Text>
                  </View>
                </View>
              )}

              <View
                style={[
                  styles.previewButtonRow,
                  {
                    flexDirection: layout.isCompactPhone ? 'column' : 'row',
                    gap: layout.fluidGap,
                  },
                ]}
              >
                <Pressable
                  style={[
                    layout.isCompactPhone ? styles.footerBtnStacked : styles.footerBtn,
                    { minHeight: layout.touchMin + 4, paddingHorizontal: layout.fluidPad },
                    frozenCapture.processed.clarity.isBlurry
                      ? styles.primaryActionBtn
                      : styles.secondaryActionBtn,
                  ]}
                  onPress={handleRetake}
                >
                  <RotateCcw
                    size={18}
                    color={
                      frozenCapture.processed.clarity.isBlurry
                        ? COLORS.onPrimary
                        : COLORS.textOnDark
                    }
                  />
                  <Text
                    style={[
                      frozenCapture.processed.clarity.isBlurry
                        ? styles.primaryActionText
                        : styles.secondaryActionText,
                      { fontSize: layout.fluidSm },
                    ]}
                  >
                    Retake Photo
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    layout.isCompactPhone ? styles.footerBtnStacked : styles.footerBtn,
                    { minHeight: layout.touchMin + 4, paddingHorizontal: layout.fluidPad },
                    frozenCapture.processed.clarity.isBlurry
                      ? styles.secondaryActionBtn
                      : styles.primaryActionBtn,
                  ]}
                  onPress={handleConfirmFrozen}
                >
                  <Check
                    size={18}
                    color={
                      frozenCapture.processed.clarity.isBlurry
                        ? COLORS.textOnDark
                        : COLORS.onPrimary
                    }
                  />
                  <Text
                    style={[
                      frozenCapture.processed.clarity.isBlurry
                        ? styles.secondaryActionText
                        : styles.primaryActionText,
                      { fontSize: layout.fluidSm },
                    ]}
                  >
                    {frozenCapture.processed.clarity.isBlurry ? 'Use Anyway' : 'Confirm Evidence'}
                  </Text>
                </Pressable>
              </View>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.cameraContainer}>
            {isSwitchingLens ? (
              <View style={[StyleSheet.absoluteFill, styles.switchingLensPlaceholder]} />
            ) : (
              <CameraView
                key={`antispoof-${cameraFacing}`}
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing={cameraFacing}
                ratio={cameraFovMode === 'WIDE_ANGLE' ? '4:3' : '16:9'}
                zoom={cameraFovMode === 'WIDE_ANGLE' ? 0 : undefined}
                enableTorch={cameraFacing === 'back' && torchEnabled}
                onCameraReady={() => {
                  setCameraReady(true);
                  setCameraInitTimedOut(false);
                }}
                onMountError={(event) => {
                  setCameraReady(false);
                  setCameraInitTimedOut(true);
                  setCaptureError(
                    event.message || 'Camera sensor failed to initialize. Try switching camera lens.'
                  );
                }}
              />
            )}

            <View style={styles.topStack}>
              <View
                style={[
                  styles.topHeader,
                  {
                    paddingTop: topSafePadding,
                    paddingHorizontal: layout.fluidPad + horizontalInset,
                    gap: layout.fluidGap,
                  },
                ]}
              >
                <View style={styles.badgePill}>
                  <ShieldCheck size={16} color={COLORS.primary} />
                  <Text style={[styles.badgeText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                    LIVE ANTI-SPOOF CAMERA
                  </Text>
                </View>

                <View
                  style={[
                    styles.headerActions,
                    { gap: layout.isCompactPhone ? SPACING.xs : SPACING.sm },
                  ]}
                >
                  <Pressable
                    style={[
                      styles.switchCamBtn,
                      { minHeight: layout.touchMin },
                      (isCapturing || isSwitchingLens) && styles.shutterDisabled,
                    ]}
                    onPress={handleToggleCameraFacing}
                    disabled={isCapturing || isSwitchingLens}
                    accessibilityRole="button"
                    accessibilityLabel="Switch back or front camera"
                  >
                    <RotateCcw size={15} color={COLORS.primary} />
                    <Text style={[styles.switchCamText, { fontSize: layout.fluidXs }]}>
                      {cameraFacing === 'back' ? 'BACK' : 'FRONT'}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[
                      styles.iconBtn,
                      { width: layout.touchMin, height: layout.touchMin },
                      (cameraFacing === 'front' || isSwitchingLens) && styles.shutterDisabled,
                    ]}
                    onPress={() => setTorchEnabled((prev) => !prev)}
                    disabled={cameraFacing === 'front' || isSwitchingLens}
                    accessibilityLabel="Toggle flashlight"
                  >
                    {torchEnabled && cameraFacing === 'back' ? (
                      <Zap size={20} color={COLORS.warning} />
                    ) : (
                      <ZapOff size={20} color={COLORS.textOnDark} />
                    )}
                  </Pressable>

                  <Pressable
                    style={[styles.iconBtn, { width: layout.touchMin, height: layout.touchMin }]}
                    onPress={onClose}
                    accessibilityLabel="Close camera"
                  >
                    <X size={20} color={COLORS.textOnDark} />
                  </Pressable>
                </View>
              </View>

              <View
                style={[
                  styles.fovControlStack,
                  { paddingHorizontal: layout.fluidPad + horizontalInset },
                ]}
              >
                <View style={styles.fovToggleGroup}>
                  <Pressable
                    style={[
                      styles.fovToggleBtn,
                      { minHeight: layout.touchMin },
                      cameraFovMode === 'WIDE_ANGLE' && styles.fovToggleBtnActive,
                      (isCapturing || isSwitchingLens) && styles.shutterDisabled,
                    ]}
                    onPress={() => setCameraFovMode('WIDE_ANGLE')}
                    disabled={isCapturing || isSwitchingLens}
                    accessibilityRole="button"
                    accessibilityLabel="Wide Scene 4:3 capture mode"
                  >
                    <Maximize2
                      size={14}
                      color={
                        cameraFovMode === 'WIDE_ANGLE' ? COLORS.onPrimary : COLORS.textOnDark
                      }
                    />
                    <Text
                      style={[
                        styles.fovToggleText,
                        { fontSize: layout.fluidXs },
                        cameraFovMode === 'WIDE_ANGLE' && styles.fovToggleTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      Wide Scene (4:3)
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[
                      styles.fovToggleBtn,
                      { minHeight: layout.touchMin },
                      cameraFovMode === 'STANDARD' && styles.fovToggleBtnActive,
                      (isCapturing || isSwitchingLens) && styles.shutterDisabled,
                    ]}
                    onPress={() => setCameraFovMode('STANDARD')}
                    disabled={isCapturing || isSwitchingLens}
                    accessibilityRole="button"
                    accessibilityLabel="Standard 16:9 capture mode"
                  >
                    <Scan
                      size={14}
                      color={
                        cameraFovMode === 'STANDARD' ? COLORS.onPrimary : COLORS.textOnDark
                      }
                    />
                    <Text
                      style={[
                        styles.fovToggleText,
                        { fontSize: layout.fluidXs },
                        cameraFovMode === 'STANDARD' && styles.fovToggleTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      Standard
                    </Text>
                  </Pressable>
                </View>

                {cameraFovMode === 'WIDE_ANGLE' ? (
                  <View style={styles.wideGuidePill}>
                    <Maximize2 size={13} color={COLORS.primary} />
                    <Text style={[styles.wideGuideText, { fontSize: layout.fluidXs }]}>
                      Wide-Angle: capture incident & nearby landmarks/road signs
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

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
                  accessibilityLabel={`Switch to ${cameraFacing === 'back' ? 'Front' : 'Back'}`}
                >
                  <RotateCcw size={13} color={COLORS.onPrimary} />
                  <Text style={styles.cameraSlowSwitchText}>
                    {`Switch to ${cameraFacing === 'back' ? 'Front' : 'Back'}`}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.reticleContainer} pointerEvents="none">
              <View style={[styles.reticleFrame, { width: reticleSize, height: reticleSize }]}>
                <Crosshair size={28} color={COLORS.primary} />
              </View>
              <Text
                style={[
                  styles.reticleHint,
                  {
                    fontSize: layout.fluidXs,
                    marginHorizontal: layout.fluidPad,
                  },
                ]}
              >
                Center scene in frame
              </Text>
            </View>

            <View
              style={[
                styles.bottomOverlay,
                {
                  paddingHorizontal: layout.fluidPad + horizontalInset,
                  paddingTop: layout.fluidPad,
                  paddingBottom: bottomSafePadding,
                },
              ]}
            >
              <View
                style={{
                  maxWidth: layout.contentMaxWidth,
                  width: '100%',
                  alignSelf: 'center',
                  gap: layout.fluidGap,
                }}
              >
              <View
                style={[
                  styles.gpsHudCard,
                  { padding: layout.isCompactPhone ? SPACING.xs + 2 : SPACING.sm + 2 },
                ]}
              >
                <View style={styles.gpsHudRow}>
                  <MapPin size={15} color={gpsFix ? COLORS.success : COLORS.warning} />
                  <Text style={[styles.gpsHudTitle, { fontSize: layout.fluidXs }]}>
                    {gpsFix
                      ? `PLUS CODE ${gpsFix.plusCode} (${gpsFix.accuracy !== null ? `+/-${gpsFix.accuracy}m` : 'GPS LOCKED'})`
                      : gpsError ?? 'Acquiring GPS lock...'}
                  </Text>
                </View>
                <Text
                  style={[styles.watermarkPreviewText, { fontSize: layout.fluidXs }]}
                  numberOfLines={2}
                >
                  {liveWatermarkPreview}
                </Text>
              </View>

              {captureError ? (
                <View style={styles.errorBanner}>
                  <TriangleExclamationPoint size={16} color={COLORS.error} />
                  <Text style={[styles.errorBannerText, { fontSize: layout.fluidXs }]}>
                    {captureError}
                  </Text>
                </View>
              ) : null}

              <View style={[styles.shutterRow, { gap: layout.fluidGap }]}>
                <View
                  style={[
                    styles.liveOnlyTag,
                    { minWidth: layout.isCompactPhone ? 84 : 102 },
                  ]}
                >
                  <Text style={[styles.liveOnlyText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                    GALLERY DISABLED
                  </Text>
                </View>

                <Pressable
                  style={[
                    styles.shutterOuter,
                    layout.isCompactPhone && styles.shutterOuterCompact,
                    (!cameraReady || isCapturing || isSwitchingLens) && styles.shutterDisabled,
                  ]}
                  disabled={!cameraReady || isCapturing || isSwitchingLens}
                  onPress={handleSnapEvidence}
                  accessibilityLabel="Capture live incident photo"
                >
                  {isCapturing ? (
                    <ActivityIndicator size="small" color={COLORS.onPrimary} />
                  ) : (
                    <View
                      style={[
                        styles.shutterInner,
                        layout.isCompactPhone && styles.shutterInnerCompact,
                      ]}
                    />
                  )}
                </Pressable>

                <View
                  style={[
                    styles.liveOnlyTag,
                    { minWidth: layout.isCompactPhone ? 84 : 102 },
                  ]}
                >
                  <Text style={[styles.liveOnlyText, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                    UTC {clockIso}
                  </Text>
                </View>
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
  topStack: {
    gap: SPACING.xs + 2,
    zIndex: 10,
  },
  topHeader: {
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    zIndex: 10,
  },
  fovControlStack: {
    alignItems: 'center',
    gap: SPACING.xs + 2,
    zIndex: 10,
  },
  fovToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.full,
    padding: 3,
    gap: 4,
  },
  fovToggleBtn: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
  },
  fovToggleBtnActive: {
    backgroundColor: COLORS.primary,
  },
  fovToggleText: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '700',
  },
  fovToggleTextActive: {
    color: COLORS.onPrimary,
    fontWeight: '800',
  },
  wideGuidePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 1,
    maxWidth: '100%',
  },
  wideGuideText: {
    flexShrink: 1,
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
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
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  badgePill: {
    flexShrink: 1,
    minWidth: 0,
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
    flexShrink: 1,
    minWidth: 0,
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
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
  reticleContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  reticleFrame: {
    width: 240,
    height: 240,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 217, 221, 0.65)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticleHint: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.full,
  },
  bottomOverlay: {
    paddingHorizontal: SPACING.md,
    paddingBottom: 28,
    gap: SPACING.sm,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
  },
  gpsHudCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    gap: 4,
  },
  gpsHudRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  gpsHudTitle: {
    flex: 1,
    minWidth: 0,
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '700',
  },
  watermarkPreviewText: {
    color: COLORS.textMutedOnDark,
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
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
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginTop: SPACING.xs,
  },
  liveOnlyTag: {
    minWidth: 102,
    flexShrink: 1,
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  liveOnlyText: {
    color: COLORS.textMutedOnDark,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: RADII.full,
    borderWidth: 4,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.ivoryCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuterCompact: {
    width: 66,
    height: 66,
  },
  shutterDisabled: {
    opacity: 0.5,
  },
  shutterInner: {
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryContainer,
  },
  shutterInnerCompact: {
    width: 48,
    height: 48,
  },
  previewContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'space-between',
  },
  previewImageWrap: {
    flex: 1,
    margin: SPACING.md,
    borderRadius: RADII.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    backgroundColor: COLORS.surfaceLowest,
  },
  previewImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  watermarkOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.primary,
  },
  watermarkText: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  previewFooter: {
    paddingHorizontal: SPACING.md,
    paddingBottom: 28,
    gap: SPACING.md,
  },
  blurNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.tertiaryContainer,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.warning,
  },
  sharpNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.surfaceContainer,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.success,
  },
  noticeTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  blurNoticeTitle: {
    color: COLORS.warning,
    fontSize: 14,
    fontWeight: '700',
  },
  blurNoticeBody: {
    color: COLORS.textOnDark,
    fontSize: 12,
    lineHeight: 17,
  },
  sharpNoticeTitle: {
    color: COLORS.success,
    fontSize: 14,
    fontWeight: '700',
  },
  sharpNoticeBody: {
    color: COLORS.textMutedOnDark,
    fontSize: 12,
  },
  previewButtonRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  footerBtn: {
    flex: 1,
  },
  footerBtnStacked: {
    width: '100%',
  },
  primaryActionBtn: {
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingHorizontal: SPACING.md,
  },
  primaryActionText: {
    color: COLORS.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryActionBtn: {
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
  secondaryActionText: {
    color: COLORS.textOnDark,
    fontSize: 14,
    fontWeight: '600',
  },
});
