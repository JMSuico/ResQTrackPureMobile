// [Layer: Mobile/Components/Vision]
// Responsibility: Front/Back Government ID capture card (live rear camera OR gallery upload for ID registration only).
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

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
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  CircleCheck,
  CreditCard,
  Image as ImageIcon,
  RotateCcw,
  ShieldCheck,
  TriangleExclamationPoint,
  X,
} from 'lucide-react-native';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import {
  RoboflowDetectionOverlay,
  type RoboflowPredictionBox,
} from '@/Features/Auth/Components/RoboflowDetectionOverlay';

export interface GovIdCaptureCardProps {
  label: string;
  side: 'front' | 'back';
  imageDataUrl: string | null;
  onCaptured: (dataUrl: string) => void;
  overlayPredictions?: readonly RoboflowPredictionBox[];
  overlayDatasetLabel?: string | null;
  overlayCacheHit?: boolean;
  claudeModelLabel?: string | null;
}

const GOV_ID_TARGET_WIDTH = 1400;
const GOV_ID_COMPRESS = 0.85;
const CAMERA_READY_TIMEOUT_MS = 4500;

interface ProcessedIdImage {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}

const downscaleIdToDataUrl = async (
  uri: string,
  sourceWidth?: number
): Promise<ProcessedIdImage> => {
  const shouldResize = !sourceWidth || sourceWidth > GOV_ID_TARGET_WIDTH;
  const result = await manipulateAsync(
    uri,
    shouldResize ? [{ resize: { width: GOV_ID_TARGET_WIDTH } }] : [],
    {
      compress: GOV_ID_COMPRESS,
      format: SaveFormat.JPEG,
      base64: true,
    }
  );

  if (!result.base64) {
    throw new Error('Failed to encode Government ID image as JPEG.');
  }

  return {
    dataUrl: `data:image/jpeg;base64,${result.base64}`,
    width: result.width,
    height: result.height,
  };
};

export const GovIdCaptureCard: React.FC<GovIdCaptureCardProps> = ({
  label,
  side,
  imageDataUrl,
  onCaptured,
  overlayPredictions = [],
  overlayDatasetLabel = null,
  overlayCacheHit = false,
  claudeModelLabel = null,
}) => {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const lensSwitchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [cameraFacing, setCameraFacing] = useState<'front' | 'back'>('back');
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraInitTimedOut, setCameraInitTimedOut] = useState<boolean>(false);
  const [isSwitchingLens, setIsSwitchingLens] = useState<boolean>(false);
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const topSafePadding = Math.max(
    insets.top + 8,
    Platform.OS === 'ios' ? 48 : (StatusBar.currentHeight ?? 24) + 10
  );
  const bottomSafePadding = Math.max(insets.bottom + 12, 20);
  const horizontalInset = Math.max(insets.left, insets.right);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!imageDataUrl) {
      setImageSize(null);
    }
  }, [imageDataUrl]);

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
    if (!cameraOpen) {
      if (lensSwitchTimerRef.current) {
        clearTimeout(lensSwitchTimerRef.current);
        lensSwitchTimerRef.current = null;
      }
      setIsSwitchingLens(false);
      setCameraReady(false);
      setCameraInitTimedOut(false);
    }
  }, [cameraOpen]);

  useEffect(() => {
    if (!cameraOpen || !cameraPermission?.granted || cameraReady || isSwitchingLens) {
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
  }, [cameraOpen, cameraPermission?.granted, cameraReady, isSwitchingLens]);

  const handleToggleCameraFacing = useCallback((): void => {
    if (isProcessing || isSwitchingLens) {
      return;
    }
    if (lensSwitchTimerRef.current) {
      clearTimeout(lensSwitchTimerRef.current);
    }
    setIsSwitchingLens(true);
    setCameraReady(false);
    setCameraInitTimedOut(false);
    setCameraFacing((prev) => (prev === 'back' ? 'front' : 'back'));
    lensSwitchTimerRef.current = setTimeout(() => {
      lensSwitchTimerRef.current = null;
      if (isMountedRef.current) {
        setIsSwitchingLens(false);
      }
    }, 160);
  }, [isProcessing, isSwitchingLens]);

  const handleOpenCamera = useCallback(async (): Promise<void> => {
    setErrorText(null);
    if (!cameraPermission?.granted) {
      const permission = await requestCameraPermission();
      if (!permission.granted) {
        setErrorText('Camera permission is required to capture your Government ID.');
        return;
      }
    }
    setCameraReady(false);
    setCameraOpen(true);
  }, [cameraPermission, requestCameraPermission]);

  const handleSnapId = useCallback(async (): Promise<void> => {
    if (!cameraRef.current || !cameraReady || isProcessing) {
      return;
    }

    setErrorText(null);
    setIsProcessing(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      const snapshot = await cameraRef.current.takePictureAsync({
        quality: 0.92,
        skipProcessing: false,
      });

      const processed = await downscaleIdToDataUrl(snapshot.uri, snapshot.width);
      setImageSize({ width: processed.width, height: processed.height });
      onCaptured(processed.dataUrl);
      setCameraOpen(false);
    } catch {
      setErrorText('Unable to capture Government ID photo. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  }, [cameraReady, isProcessing, onCaptured]);

  const handlePickFromGallery = useCallback(async (): Promise<void> => {
    if (isProcessing) {
      return;
    }

    setErrorText(null);
    try {
      const mediaPermission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!mediaPermission.granted) {
        setErrorText('Photo library permission is required to select an ID image.');
        return;
      }

      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.92,
      });

      if (pickerResult.canceled || pickerResult.assets.length === 0) {
        return;
      }

      const selectedAsset = pickerResult.assets[0];
      if (!selectedAsset?.uri) {
        setErrorText('Selected image is unavailable.');
        return;
      }

      setIsProcessing(true);
      const processed = await downscaleIdToDataUrl(selectedAsset.uri, selectedAsset.width);
      setImageSize({ width: processed.width, height: processed.height });
      onCaptured(processed.dataUrl);
    } catch {
      setErrorText('Unable to process the selected ID image.');
    } finally {
      setIsProcessing(false);
    }
  }, [isProcessing, onCaptured]);

  const sideBadge = side === 'front' ? 'FRONT SIDE' : 'BACK SIDE';

  return (
    <View
      style={[
        styles.card,
        { maxWidth: layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
      ]}
    >
      <View style={styles.cardHeader}>
        <View style={styles.titleGroup}>
          <CreditCard size={18} color={COLORS.primary} />
          <View>
            <Text style={styles.cardLabel}>{label}</Text>
            <Text style={styles.cardSideTag}>{sideBadge}</Text>
          </View>
        </View>
        {imageDataUrl ? (
          <View style={styles.capturedPill}>
            <CircleCheck size={14} color={COLORS.success} />
            <Text style={styles.capturedPillText}>READY</Text>
          </View>
        ) : null}
      </View>

      {imageDataUrl ? (
        <View style={styles.thumbnailFrame}>
          <Image
            source={{ uri: imageDataUrl }}
            style={styles.thumbnailImage}
            resizeMode="cover"
            onLoad={(event) => {
              const source = event.nativeEvent?.source;
              if (source && source.width > 0 && source.height > 0) {
                setImageSize((prev) =>
                  prev && prev.width === source.width && prev.height === source.height
                    ? prev
                    : { width: source.width, height: source.height }
                );
              }
            }}
          />
          <RoboflowDetectionOverlay
            predictions={overlayPredictions}
            fallbackWidth={imageSize?.width}
            fallbackHeight={imageSize?.height}
            resizeMode="cover"
            cacheHit={overlayCacheHit}
            datasetLabel={overlayDatasetLabel}
            claudeModelLabel={claudeModelLabel}
          />
        </View>
      ) : (
        <View style={styles.emptyFrame}>
          <ShieldCheck size={28} color={COLORS.outline} />
          <Text style={styles.emptyFrameText}>
            {`Capture clear ${side} ID`}
          </Text>
        </View>
      )}

      {errorText ? (
        <View style={styles.errorRow}>
          <TriangleExclamationPoint size={15} color={COLORS.error} />
          <Text style={styles.errorText}>{errorText}</Text>
        </View>
      ) : null}

      <View style={styles.buttonRow}>
        <Pressable
          style={[styles.btn, styles.primaryBtn, isProcessing && styles.btnDisabled]}
          disabled={isProcessing}
          onPress={handleOpenCamera}
        >
          <Camera size={16} color={COLORS.onPrimary} />
          <Text style={styles.primaryBtnText}>
            {imageDataUrl ? 'Retake Live' : 'Live Camera'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.btn, styles.secondaryBtn, isProcessing && styles.btnDisabled]}
          disabled={isProcessing}
          onPress={handlePickFromGallery}
        >
          {isProcessing ? (
            <ActivityIndicator size="small" color={COLORS.textOnDark} />
          ) : (
            <ImageIcon size={16} color={COLORS.textOnDark} />
          )}
          <Text style={styles.secondaryBtnText}>
            {imageDataUrl ? 'Replace File' : 'Upload ID'}
          </Text>
        </Pressable>
      </View>

      <Modal
        visible={cameraOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setCameraOpen(false)}
      >
        <View style={styles.modalRoot}>
          {isSwitchingLens ? (
            <View style={[StyleSheet.absoluteFill, styles.switchingLensPlaceholder]} />
          ) : (
            <CameraView
              key={`govid-${cameraFacing}`}
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={cameraFacing}
              onCameraReady={() => {
                setCameraReady(true);
                setCameraInitTimedOut(false);
              }}
              onMountError={(event) => {
                setCameraReady(false);
                setCameraInitTimedOut(true);
                setErrorText(
                  event.message || 'Camera sensor failed to initialize. Try switching camera lens.'
                );
              }}
            />
          )}

          <View
            style={[
              styles.modalHeader,
              {
                paddingTop: topSafePadding,
                paddingHorizontal: layout.fluidPad + horizontalInset,
              },
            ]}
          >
            <View style={[styles.modalBadge, { flexShrink: 1 }]}>
              <CreditCard size={16} color={COLORS.primary} />
              <Text style={styles.modalBadgeText} numberOfLines={1}>
                GOV ID {sideBadge}
              </Text>
            </View>
            <View style={styles.modalHeaderActions}>
              <Pressable
                style={[styles.switchBtn, (isProcessing || isSwitchingLens) && styles.btnDisabled]}
                onPress={handleToggleCameraFacing}
                disabled={isProcessing || isSwitchingLens}
                accessibilityRole="button"
                accessibilityLabel="Switch front or back ID camera"
              >
                <RotateCcw size={15} color={COLORS.primary} />
                <Text style={styles.switchBtnText}>
                  {cameraFacing === 'back' ? 'BACK' : 'FRONT'}
                </Text>
              </Pressable>
              <Pressable
                style={styles.closeBtn}
                onPress={() => setCameraOpen(false)}
                accessibilityLabel="Close ID camera"
              >
                <X size={20} color={COLORS.textOnDark} />
              </Pressable>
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
                disabled={isProcessing || isSwitchingLens}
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

          <View
            style={[styles.idGuideWrap, { paddingHorizontal: SPACING.lg + horizontalInset }]}
            pointerEvents="none"
          >
            <View
              style={[
                styles.idGuideBox,
                { maxWidth: Math.min(layout.contentMaxWidth - 40, 480) },
              ]}
            />
            <Text style={styles.idGuideCaption}>
              {`Align ${side} ID corners`}
            </Text>
          </View>

          <View
            style={[
              styles.modalFooter,
              {
                paddingBottom: bottomSafePadding,
                paddingHorizontal: layout.fluidPad + horizontalInset,
              },
            ]}
          >
            <Pressable
              style={[
                styles.shutterOuter,
                (!cameraReady || isProcessing || isSwitchingLens) && styles.btnDisabled,
              ]}
              disabled={!cameraReady || isProcessing || isSwitchingLens}
              onPress={handleSnapId}
              accessibilityLabel="Capture Government ID"
            >
              {isProcessing ? (
                <ActivityIndicator size="small" color={COLORS.onPrimary} />
              ) : (
                <View style={styles.shutterInner} />
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surfaceContainer,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: SPACING.md,
    gap: SPACING.sm + 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  cardLabel: {
    color: COLORS.textOnDark,
    fontSize: 14,
    fontWeight: '700',
  },
  cardSideTag: {
    color: COLORS.textMutedOnDark,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  capturedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceLowest,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: COLORS.success,
  },
  capturedPillText: {
    color: COLORS.success,
    fontSize: 12,
    fontWeight: '700',
  },
  thumbnailFrame: {
    height: 156,
    borderRadius: RADII.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.outline,
    backgroundColor: COLORS.surfaceLowest,
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  emptyFrame: {
    height: 120,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.outline,
    backgroundColor: COLORS.surfaceLowest,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    gap: SPACING.xs + 2,
  },
  emptyFrameText: {
    color: COLORS.textMutedOnDark,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: COLORS.errorContainer,
    padding: SPACING.sm,
    borderRadius: RADII.sm,
  },
  errorText: {
    flex: 1,
    color: COLORS.error,
    fontSize: 12,
    fontWeight: '600',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  btn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingHorizontal: SPACING.sm,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
  },
  primaryBtnText: {
    color: COLORS.onPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outline,
  },
  secondaryBtnText: {
    color: COLORS.textOnDark,
    fontSize: 13,
    fontWeight: '600',
  },
  btnDisabled: {
    opacity: 0.55,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: COLORS.surfaceLowest,
    justifyContent: 'space-between',
  },
  switchingLensPlaceholder: {
    backgroundColor: COLORS.surfaceLowest,
  },
  modalHeader: {
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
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
  modalHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  switchBtn: {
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
  switchBtnText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  modalBadge: {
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
  modalBadgeText: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBg,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idGuideWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
  },
  idGuideBox: {
    width: '100%',
    aspectRatio: 1.586,
    borderRadius: RADII.md,
    borderWidth: 2,
    borderColor: COLORS.primary,
    borderStyle: 'dashed',
  },
  idGuideCaption: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '600',
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADII.full,
    textAlign: 'center',
  },
  modalFooter: {
    alignItems: 'center',
    paddingBottom: 32,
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
  shutterInner: {
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    backgroundColor: COLORS.primaryContainer,
  },
});
