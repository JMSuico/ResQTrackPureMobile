// [Layer: Mobile/Services]
// Responsibility: Hardware-backed SecureStore session, token, and server URL persistence.
// Uses expo-secure-store exclusively (zero localStorage/AsyncStorage).
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import * as SecureStore from 'expo-secure-store';
import { normalizeServerBaseUrl } from '@/Libs/Domain/uiSecurityHelpers';
import type { MobileSessionDto, SessionResponse } from '@/Types/contracts';

export type StoredSession = SessionResponse | MobileSessionDto;

export const SECURE_KEYS = {
  token: 'resq_token',
  session: 'resq_session',
  serverUrl: 'resq_server_url',
  reporterContactNumber: 'resqtrack_reporter_contact_number',
  responderPointerPrefs: 'resqtrack_responder_pointer_prefs',
  responderRadioFreq: 'resqtrack_responder_radio_freq',
  activeBeaconReportId: 'resq_active_beacon_report_id'
} as const;

const USER_SCOPED_SECURE_KEYS: readonly string[] = [
  SECURE_KEYS.token,
  SECURE_KEYS.session,
  SECURE_KEYS.reporterContactNumber,
  SECURE_KEYS.responderPointerPrefs,
  SECURE_KEYS.responderRadioFreq,
  SECURE_KEYS.activeBeaconReportId
];

export const getStoredToken = async (): Promise<string | null> => {
  try {
    const val = await SecureStore.getItemAsync(SECURE_KEYS.token);
    if (!val) return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
};

export const setStoredToken = async (token: string): Promise<void> => {
  const trimmed = token.trim();
  if (!trimmed) {
    await deleteStoredToken();
    return;
  }
  await SecureStore.setItemAsync(SECURE_KEYS.token, trimmed);
};

export const deleteStoredToken = async (): Promise<void> => {
  try {
    await SecureStore.deleteItemAsync(SECURE_KEYS.token);
  } catch {
    // Ignore missing item errors
  }
};

export const getStoredSession = async (): Promise<StoredSession | null> => {
  try {
    const raw = await SecureStore.getItemAsync(SECURE_KEYS.session);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionResponse & MobileSessionDto>;
    if (!parsed || typeof parsed.userId !== 'string' || typeof parsed.role !== 'string') {
      return null;
    }
    return parsed as StoredSession;
  } catch {
    return null;
  }
};

export const setStoredSession = async (session: StoredSession): Promise<void> => {
  await SecureStore.setItemAsync(SECURE_KEYS.session, JSON.stringify(session));
};

export const deleteStoredSession = async (): Promise<void> => {
  try {
    await SecureStore.deleteItemAsync(SECURE_KEYS.session);
  } catch {
    // Ignore missing item errors
  }
};

export const getStoredServerUrl = async (): Promise<string | null> => {
  try {
    const val = await SecureStore.getItemAsync(SECURE_KEYS.serverUrl);
    if (!val) return null;
    const trimmed = normalizeServerBaseUrl(val);
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
};

export const setStoredServerUrl = async (url: string): Promise<void> => {
  const normalized = normalizeServerBaseUrl(url);
  await SecureStore.setItemAsync(SECURE_KEYS.serverUrl, normalized);
};

export const deleteStoredServerUrl = async (): Promise<void> => {
  try {
    await SecureStore.deleteItemAsync(SECURE_KEYS.serverUrl);
  } catch {
    // Ignore missing item errors
  }
};

export const clearStoredAuthSession = async (): Promise<void> => {
  await Promise.all(
    USER_SCOPED_SECURE_KEYS.map((key) =>
      SecureStore.deleteItemAsync(key).catch(() => undefined)
    )
  );
};

export const clearSession = clearStoredAuthSession;
