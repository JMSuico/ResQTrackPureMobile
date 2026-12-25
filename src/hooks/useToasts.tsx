// [Layer: Mobile/Hooks]
// Responsibility: Native React Native toast notification provider and hook using Tactical Crimson Clay tokens.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { computeTopSafePadding } from '@/Libs/Domain/deviceCapabilities';
import { COLORS, RADII, SPACING } from '@/LayoutStyles/tokens';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

interface ToastState {
  id: number;
  message: string;
  variant: ToastVariant;
}

export interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_PALETTE: Record<
  ToastVariant,
  { bg: string; border: string; text: string; badge: string }
> = {
  info: {
    bg: COLORS.surfaceHighest,
    border: COLORS.primary,
    text: COLORS.textOnDark,
    badge: 'INFO'
  },
  success: {
    bg: COLORS.successDark,
    border: COLORS.success,
    text: COLORS.textOnDark,
    badge: 'OK'
  },
  warning: {
    bg: COLORS.warningDark,
    border: COLORS.warning,
    text: COLORS.textOnDark,
    badge: 'WARN'
  },
  error: {
    bg: COLORS.errorContainer,
    border: COLORS.error,
    text: COLORS.textOnDark,
    badge: 'ERR'
  }
};

const AUTO_DISMISS_MS = 3600;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-16)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextIdRef = useRef(1);

  const topOffset = computeTopSafePadding(
    insets.top,
    StatusBar.currentHeight ?? 24,
    Platform.OS === 'ios'
  );

  const dismiss = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true
      }),
      Animated.timing(translateY, {
        toValue: -16,
        duration: 180,
        useNativeDriver: true
      })
    ]).start(({ finished }) => {
      if (finished) {
        setToast(null);
      }
    });
  }, [opacity, translateY]);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = 'info') => {
      const trimmed = message.trim();
      if (!trimmed) return;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      const id = nextIdRef.current;
      nextIdRef.current += 1;
      setToast({ id, message: trimmed, variant });

      opacity.setValue(0);
      translateY.setValue(-16);

      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true
        })
      ]).start();

      timerRef.current = setTimeout(() => {
        dismiss();
      }, AUTO_DISMISS_MS);
    },
    [dismiss, opacity, translateY]
  );

  useEffect(
    () => () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    },
    []
  );

  const value = useMemo<ToastContextValue>(() => ({ showToast }), [showToast]);
  const palette = toast ? VARIANT_PALETTE[toast.variant] : null;

  return (
    <ToastContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        {toast && palette ? (
          <Animated.View
            pointerEvents="box-none"
            style={[
              styles.overlay,
              {
                top: topOffset,
                left: SPACING.md + insets.left,
                right: SPACING.md + insets.right,
                opacity,
                transform: [{ translateY }]
              }
            ]}
          >
            <Pressable
              onPress={dismiss}
              accessibilityRole="alert"
              style={[
                styles.toastCard,
                {
                  backgroundColor: palette.bg,
                  borderColor: palette.border
                }
              ]}
            >
              <View style={[styles.badge, { borderColor: palette.border }]}>
                <Text style={[styles.badgeText, { color: palette.border }]}>
                  {palette.badge}
                </Text>
              </View>
              <Text style={[styles.message, { color: palette.text }]} numberOfLines={3}>
                {toast.message}
              </Text>
            </Pressable>
          </Animated.View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
};

export const useToasts = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToasts must be used inside a ToastProvider.');
  }
  return ctx;
};

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  overlay: {
    position: 'absolute',
    zIndex: 9999
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    shadowColor: COLORS.cherrySidebar,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8
  },
  badge: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginRight: SPACING.sm
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8
  },
  message: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18
  }
});
