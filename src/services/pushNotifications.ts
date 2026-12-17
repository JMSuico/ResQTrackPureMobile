// [Layer: Mobile/Services]
// Responsibility: Expo push notification permission, Android channel configuration, and device token registration.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { deactivateMobileDevice, registerMobileDevice } from '@/api/mobileApi';
import { COLORS } from '@/theme/tokens';

export interface PushRegistrationOutcome {
  granted: boolean;
  pushToken: string | null;
  registeredWithServer: boolean;
}

const DEFAULT_CHANNEL_ID = 'resqtrack-tactical';

let handlerConfigured = false;

const resolveAndroidApiLevel = (): number | null => {
  if (Platform.OS !== 'android') {
    return null;
  }
  const raw = Platform.Version;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === 'string') {
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

export const configurePushNotifications = async (): Promise<void> => {
  if (!handlerConfigured) {
    try {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        }),
      });
      handlerConfigured = true;
    } catch {
      // Non-fatal on unsupported runtimes; allow startup to continue.
    }
  }

  if (Platform.OS === 'android') {
    const apiLevel = resolveAndroidApiLevel();
    // Notification channels were introduced in Android 8.0 (API 26).
    if (apiLevel === null || apiLevel >= 26) {
      try {
        await Notifications.setNotificationChannelAsync(DEFAULT_CHANNEL_ID, {
          name: 'ResQTrack Tactical Alerts',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: COLORS.blushOnCherry,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        });
      } catch {
        // Guard against OEM channel-creation failures so app startup never aborts.
      }
    }
  }
};

const resolveEasProjectId = (): string | undefined => {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const fromExtra = extra?.eas?.projectId;
  const fromEasConfig = Constants.easConfig?.projectId;
  const candidate = fromExtra || fromEasConfig;
  return typeof candidate === 'string' && candidate.trim().length > 0 ? candidate.trim() : undefined;
};

const resolveAppVersion = (): string => {
  const ver = Constants.expoConfig?.version;
  return typeof ver === 'string' && ver.trim().length > 0 ? ver.trim() : '1.0.0';
};

export const registerForPushNotificationsAsync = async (): Promise<PushRegistrationOutcome> => {
  if (Platform.OS === 'web') {
    return { granted: false, pushToken: null, registeredWithServer: false };
  }

  try {
    await configurePushNotifications();

    const existingPerms = await Notifications.getPermissionsAsync();
    let granted = existingPerms.granted || existingPerms.status === 'granted';

    // Android < 13 (API < 33) grants notification permission at install time unless disabled in OS settings;
    // Android 13+ (API >= 33) requires runtime POST_NOTIFICATIONS prompt, and iOS requires explicit authorization.
    if (!granted) {
      try {
        const requested = await Notifications.requestPermissionsAsync({
          ios: {
            allowAlert: true,
            allowBadge: true,
            allowSound: true,
          },
        });
        granted = requested.granted || requested.status === 'granted';
      } catch {
        granted = false;
      }
    }

    if (!granted) {
      return { granted: false, pushToken: null, registeredWithServer: false };
    }

    let pushToken: string | null = null;
    try {
      const projectId = resolveEasProjectId();
      const tokenResult = projectId
        ? await Notifications.getExpoPushTokenAsync({ projectId })
        : await Notifications.getExpoPushTokenAsync();
      pushToken = tokenResult?.data?.trim() || null;
    } catch {
      // Devices lacking Google Play Services / FCM still retain granted local notification permission.
      return { granted: true, pushToken: null, registeredWithServer: false };
    }

    if (!pushToken) {
      return { granted: true, pushToken: null, registeredWithServer: false };
    }

    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    const appVersion = resolveAppVersion();

    try {
      await registerMobileDevice({
        token: pushToken,
        platform,
        appVersion
      });
      return { granted: true, pushToken, registeredWithServer: true };
    } catch {
      return { granted: true, pushToken, registeredWithServer: false };
    }
  } catch {
    return { granted: false, pushToken: null, registeredWithServer: false };
  }
};

export const unregisterPushTokenAsync = async (pushToken: string | null): Promise<void> => {
  if (!pushToken) return;
  try {
    await deactivateMobileDevice(pushToken);
  } catch {
    // Best-effort deactivation during logout
  }
};
