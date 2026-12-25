// [Layer: Mobile/Hooks]
// Responsibility: Global authenticated session provider, mobile Admin RBAC block, SignalR tactical stream,
// NetInfo-driven SQLite outbox auto-flush, and SecureStore persistence.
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
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import {
  ApiError,
  autoResolveReachableServerUrl,
  probeServerHealth,
  registerUnauthorizedHandler,
  setServerUrl as persistServerUrl,
  type BackendHealthProbeResult
} from '@/Endpoints/apiClient';
import {
  biometricLogin as apiBiometricLogin,
  getSession as apiGetSession,
  login as apiLogin,
  logout as apiLogout
} from '@/Features/Auth/Endpoints/authApi';
import { getMobileBootstrap } from '@/Endpoints/mobileApi';
import {
  createReport,
  sendDistressBeacon,
  submitClosureEvidence,
  type DistressBeaconPayload,
  type SubmitClosureEvidencePayload
} from '@/Endpoints/reportsApi';
import {
  connectTacticalHub,
  type TacticalBeaconMovedEvent,
  type TacticalSignalRHandle
} from '@/Endpoints/signalrClient';
import { stopBackgroundDistressBeacon } from '@/Libs/Services/backgroundBeaconTask';
import {
  flushOutboxQueue,
  getPendingOutboxCount,
  initOutboxDb
} from '@/Libs/Services/outboxQueue';
import {
  registerForPushNotificationsAsync,
  unregisterPushTokenAsync
} from '@/Libs/Services/pushNotifications';
import {
  clearSession,
  getStoredSession,
  getStoredToken,
  setStoredSession,
  setStoredToken
} from '@/Libs/Services/secureSession';
import type {
  BiometricLoginPayload,
  CreateReportPayload,
  DispatchRequestRecord,
  DutyUnit,
  MobileBootstrapResponse,
  MobileDispatchSummary,
  MobileIncidentSummary,
  MobileSessionDto,
  OutboxQueueItem,
  ReportItem,
  SessionResponse
} from '@/Types/contracts';

const ADMIN_MOBILE_ERROR =
  'Admin accounts must sign in on the LDRRMO Web Command Portal.';
const MAX_SEEN_ALERT_IDS = 200;

export type ActiveMobileSession = MobileSessionDto | SessionResponse;

export interface SessionContextValue {
  session: ActiveMobileSession | null;
  token: string | null;
  bootstrap: MobileBootstrapResponse | null;
  isLoading: boolean;
  error: string | null;
  serverUrl: string;
  updateServerUrl: (url: string) => Promise<string>;
  probeAndSyncServer: () => Promise<BackendHealthProbeResult>;
  login: (email: string, password: string) => Promise<ActiveMobileSession | null>;
  biometricLogin: (
    payload: Omit<BiometricLoginPayload, 'portalOrigin'>
  ) => Promise<ActiveMobileSession | null>;
  logout: () => Promise<void>;
  refreshBootstrap: () => Promise<MobileBootstrapResponse | null>;
  signalrConnected: boolean;
  pendingOutboxCount: number;
  refreshOutboxCount: () => Promise<number>;
  clearError: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const isReportItem = (
  item: MobileIncidentSummary | ReportItem
): item is ReportItem => 'reporterRole' in item;

const toMobileIncidentSummary = (
  item: MobileIncidentSummary | ReportItem,
  existing?: MobileIncidentSummary
): MobileIncidentSummary => {
  if (!isReportItem(item)) {
    return item;
  }
  const imageUrl =
    item.imageUrl ??
    (item.imageCapturePath
      ? item.imageCapturePath.startsWith('/') || item.imageCapturePath.startsWith('http')
        ? item.imageCapturePath
        : `/api/reports/${item.id}/image`
      : (existing?.imageUrl ?? null));

  return {
    id: item.id,
    referenceCode: item.referenceCode,
    reporterId: item.reporterId,
    reporterName: item.reporterName,
    title: item.title,
    note: item.note,
    category: item.category,
    severity: item.severity,
    status: item.status,
    latitude: item.latitude,
    longitude: item.longitude,
    currentLatitude: item.currentLatitude ?? null,
    currentLongitude: item.currentLongitude ?? null,
    lastBeaconAt: item.lastBeaconAt ?? null,
    beaconCount: item.beaconCount,
    locationLabel: item.locationLabel,
    imageUrl,
    allocatedUnitCode: item.allocatedUnitCode ?? null,
    createdAt: item.createdAt
  };
};

const upsertReportList = (
  existing: MobileIncidentSummary[],
  incoming: MobileIncidentSummary | ReportItem
): MobileIncidentSummary[] => {
  const idx = existing.findIndex((item) => item.id === incoming.id);
  const projected = toMobileIncidentSummary(
    incoming,
    idx === -1 ? undefined : existing[idx]
  );
  if (idx === -1) {
    return [projected, ...existing];
  }
  const next = [...existing];
  next[idx] = projected;
  return next;
};

const applyBeaconMovedToReports = (
  existing: MobileIncidentSummary[],
  beacon: TacticalBeaconMovedEvent
): MobileIncidentSummary[] => {
  let changed = false;
  const next = existing.map((item) => {
    if (item.id !== beacon.reportId) return item;
    changed = true;
    return {
      ...item,
      currentLatitude: beacon.latitude,
      currentLongitude: beacon.longitude,
      locationLabel: beacon.locationLabel || item.locationLabel,
      lastBeaconAt: beacon.lastBeaconAtUtc,
      beaconCount: beacon.beaconCount
    };
  });
  return changed ? next : existing;
};

const toMobileDispatchSummary = (
  incoming: MobileDispatchSummary | DispatchRequestRecord
): MobileDispatchSummary => ({
  id: incoming.id,
  requestCode: incoming.requestCode,
  direction: incoming.direction,
  targetUnit: incoming.targetUnit,
  originUnit: incoming.originUnit,
  title: incoming.title,
  description: incoming.description,
  severity: incoming.severity,
  status: incoming.status,
  locationLabel: incoming.locationLabel,
  latitude: incoming.latitude,
  longitude: incoming.longitude,
  requestedByName: incoming.requestedByName,
  respondedByName: incoming.respondedByName ?? null,
  incidentId: incoming.incidentId ?? null,
  category: incoming.category ?? null,
  allocatedUnitId: incoming.allocatedUnitId ?? null,
  createdAtUtc: incoming.createdAtUtc,
  updatedAtUtc: incoming.updatedAtUtc
});

const upsertDispatchList = (
  existing: MobileDispatchSummary[],
  incoming: MobileDispatchSummary | DispatchRequestRecord
): MobileDispatchSummary[] => {
  const projected = toMobileDispatchSummary(incoming);
  const idx = existing.findIndex(
    (item) => item.id === projected.id || item.requestCode === projected.requestCode
  );
  if (idx === -1) {
    return [projected, ...existing];
  }
  const next = [...existing];
  next[idx] = projected;
  return next;
};

const doesDutyUnitMatch = (current: DutyUnit | null, incoming: DutyUnit): boolean => {
  if (!current) return false;
  return current.id === incoming.id || current.unitCode === incoming.unitCode;
};

const dispatchOutboxItem = async (item: OutboxQueueItem): Promise<void> => {
  if (item.kind === 'CREATE_REPORT') {
    const payload = JSON.parse(item.payloadJson) as CreateReportPayload;
    await createReport({
      ...payload,
      clientRequestId: payload.clientRequestId || item.clientRequestId
    });
    return;
  }

  if (item.kind === 'CLOSURE_EVIDENCE') {
    const parsed = JSON.parse(item.payloadJson) as SubmitClosureEvidencePayload & {
      reportId: string;
    };
    const { reportId, ...payload } = parsed;
    await submitClosureEvidence(reportId, payload);
    return;
  }

  if (item.kind === 'BEACON') {
    const parsed = JSON.parse(item.payloadJson) as DistressBeaconPayload & {
      reportId: string;
    };
    const { reportId, ...payload } = parsed;
    await sendDistressBeacon(reportId, payload);
  }
};

export const SessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<ActiveMobileSession | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [bootstrap, setBootstrap] = useState<MobileBootstrapResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [serverUrl, setServerUrlState] = useState<string>('http://127.0.0.1:1999');
  const [signalrConnected, setSignalrConnected] = useState<boolean>(false);
  const [pendingOutboxCount, setPendingOutboxCount] = useState<number>(0);

  const signalrRef = useRef<TacticalSignalRHandle | null>(null);
  const pushTokenRef = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const sessionRef = useRef<ActiveMobileSession | null>(null);
  const isHandlingUnauthorizedRef = useRef<boolean>(false);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());

  tokenRef.current = token;
  sessionRef.current = session;

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const refreshOutboxCount = useCallback(async (): Promise<number> => {
    try {
      const count = await getPendingOutboxCount();
      setPendingOutboxCount(count);
      return count;
    } catch {
      return 0;
    }
  }, []);

  const teardownRealtime = useCallback(async (): Promise<void> => {
    if (signalrRef.current) {
      await signalrRef.current.stop();
      signalrRef.current = null;
    }
    setSignalrConnected(false);
  }, []);

  const resetAuthState = useCallback(
    async (nextError: string | null): Promise<void> => {
      await teardownRealtime();
      await stopBackgroundDistressBeacon().catch(() => undefined);
      await clearSession();
      tokenRef.current = null;
      sessionRef.current = null;
      seenAlertIdsRef.current.clear();
      setToken(null);
      setSession(null);
      setBootstrap(null);
      setError(nextError);
    },
    [teardownRealtime]
  );

  const rejectAdminSession = useCallback(async (): Promise<void> => {
    await resetAuthState(ADMIN_MOBILE_ERROR);
  }, [resetAuthState]);

  const handleUnauthorized = useCallback(async (): Promise<void> => {
    if (isHandlingUnauthorizedRef.current) return;
    if (!tokenRef.current && !sessionRef.current) return;
    isHandlingUnauthorizedRef.current = true;
    try {
      await resetAuthState(null);
    } finally {
      isHandlingUnauthorizedRef.current = false;
    }
  }, [resetAuthState]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      void handleUnauthorized();
    });
    return () => {
      registerUnauthorizedHandler(null);
    };
  }, [handleUnauthorized]);

  const refreshBootstrap = useCallback(async (): Promise<MobileBootstrapResponse | null> => {
    const activeToken = tokenRef.current || (await getStoredToken());
    if (!activeToken) {
      setBootstrap(null);
      return null;
    }

    try {
      const data = await getMobileBootstrap();
      if (data.session.role === 'LDRRMO_Admin') {
        await rejectAdminSession();
        return null;
      }
      await setStoredSession(data.session);
      setSession(data.session);
      setBootstrap(data);
      return data;
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
      } else if (err instanceof ApiError && err.status === 403) {
        setError(err.message);
      }
      return null;
    }
  }, [handleUnauthorized, rejectAdminSession]);

  const flushPendingOutbox = useCallback(async (): Promise<void> => {
    if (!tokenRef.current || !sessionRef.current) return;
    try {
      const result = await flushOutboxQueue(dispatchOutboxItem);
      setPendingOutboxCount(result.remaining);
      if (result.flushed > 0) {
        await refreshBootstrap();
      }
    } catch {
      await refreshOutboxCount();
    }
  }, [refreshBootstrap, refreshOutboxCount]);

  useEffect(() => {
    let active = true;

    const hydrate = async (): Promise<void> => {
      setIsLoading(true);
      try {
        await initOutboxDb();
        const [resolvedUrl, storedToken, storedSession, outboxCount] = await Promise.all([
          autoResolveReachableServerUrl(false),
          getStoredToken(),
          getStoredSession(),
          getPendingOutboxCount().catch(() => 0)
        ]);

        if (!active) return;
        setServerUrlState(resolvedUrl);
        setPendingOutboxCount(outboxCount);

        if (!storedToken) {
          setIsLoading(false);
          return;
        }

        if (storedSession?.role === 'LDRRMO_Admin') {
          await stopBackgroundDistressBeacon().catch(() => undefined);
          await clearSession();
          if (active) {
            setError(ADMIN_MOBILE_ERROR);
            setIsLoading(false);
          }
          return;
        }

        setToken(storedToken);
        if (storedSession) {
          setSession(storedSession);
        }

        try {
          const freshSession = await apiGetSession();
          if (!active) return;

          if (freshSession.role === 'LDRRMO_Admin') {
            await rejectAdminSession();
            return;
          }

          await setStoredSession(freshSession);
          setSession(freshSession);
          const boot = await getMobileBootstrap().catch(() => null);
          if (active && boot) {
            if (boot.session.role === 'LDRRMO_Admin') {
              await rejectAdminSession();
              return;
            }
            setBootstrap(boot);
          }
        } catch (err: unknown) {
          if (!active) return;
          if (err instanceof ApiError && err.status === 401) {
            await stopBackgroundDistressBeacon().catch(() => undefined);
            await clearSession();
            tokenRef.current = null;
            sessionRef.current = null;
            setToken(null);
            setSession(null);
            setBootstrap(null);
          }
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void hydrate();

    return () => {
      active = false;
    };
  }, [rejectAdminSession]);

  const sessionUserId = session?.userId ?? null;
  const sessionRole = session?.role ?? null;
  const sessionUnit = session?.unit ?? null;

  useEffect(() => {
    let cancelled = false;

    const bindRealtime = async (): Promise<void> => {
      await teardownRealtime();
      if (!token || !sessionUserId || !sessionRole || sessionRole === 'LDRRMO_Admin') {
        return;
      }

      const handle = await connectTacticalHub(serverUrl, token, {
        onConnectionStateChange: (connected) => {
          if (!cancelled) {
            setSignalrConnected(connected);
          }
        },
        onReportUpdated: (report) => {
          if (cancelled) return;
          setBootstrap((prev) =>
            prev
              ? {
                  ...prev,
                  activeReports: upsertReportList(prev.activeReports, report)
                }
              : prev
          );
        },
        onBeaconMoved: (beacon) => {
          if (cancelled) return;
          setBootstrap((prev) =>
            prev
              ? {
                  ...prev,
                  activeReports: applyBeaconMovedToReports(prev.activeReports, beacon)
                }
              : prev
          );
        },
        onDispatchOrderChanged: (dispatch) => {
          if (cancelled) return;
          setBootstrap((prev) =>
            prev
              ? {
                  ...prev,
                  activeDispatchRequests: upsertDispatchList(
                    prev.activeDispatchRequests,
                    dispatch
                  )
                }
              : prev
          );
        },
        onAlertBroadcast: (alert) => {
          if (cancelled || alert.isRead) return;
          const alertId = alert.id?.trim();
          if (alertId) {
            if (seenAlertIdsRef.current.has(alertId)) {
              return;
            }
            if (seenAlertIdsRef.current.size >= MAX_SEEN_ALERT_IDS) {
              const oldest = seenAlertIdsRef.current.values().next().value;
              if (oldest !== undefined) {
                seenAlertIdsRef.current.delete(oldest);
              }
            }
            seenAlertIdsRef.current.add(alertId);
          }
          setBootstrap((prev) =>
            prev
              ? {
                  ...prev,
                  unreadAlertCount: prev.unreadAlertCount + 1
                }
              : prev
          );
        },
        onDutyUnitStatusChanged: (unit) => {
          if (cancelled) return;
          setBootstrap((prev) =>
            prev && doesDutyUnitMatch(prev.activeDutyUnit, unit)
              ? {
                  ...prev,
                  activeDutyUnit: unit
                }
              : prev
          );
        }
      });

      if (cancelled) {
        await handle.stop();
        return;
      }
      signalrRef.current = handle;

      const pushResult = await registerForPushNotificationsAsync();
      if (!cancelled && pushResult.pushToken) {
        pushTokenRef.current = pushResult.pushToken;
      }
    };

    void bindRealtime();

    return () => {
      cancelled = true;
      void teardownRealtime();
    };
  }, [serverUrl, sessionRole, sessionUnit, sessionUserId, teardownRealtime, token]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state: NetInfoState) => {
      const isOnline =
        Boolean(state.isConnected) && state.isInternetReachable !== false;
      if (isOnline && tokenRef.current && sessionRef.current) {
        void flushPendingOutbox();
      }
    });

    return () => {
      unsubscribe();
    };
  }, [flushPendingOutbox]);

  const applyAuthenticatedSession = useCallback(
    async (
      authToken: string,
      authSession: ActiveMobileSession
    ): Promise<ActiveMobileSession | null> => {
      if (authSession.role === 'LDRRMO_Admin') {
        await rejectAdminSession();
        return null;
      }

      await setStoredToken(authToken);
      await setStoredSession(authSession);
      tokenRef.current = authToken;
      sessionRef.current = authSession;
      setToken(authToken);
      setSession(authSession);
      setError(null);

      const boot = await getMobileBootstrap().catch(() => null);
      if (boot) {
        if (boot.session.role === 'LDRRMO_Admin') {
          await rejectAdminSession();
          return null;
        }
        setBootstrap(boot);
      }

      void flushPendingOutbox();
      return authSession;
    },
    [flushPendingOutbox, rejectAdminSession]
  );

  const executeAuthWithAutoRecovery = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      try {
        return await operation();
      } catch (err: unknown) {
        if (err instanceof ApiError && err.code === 'NETWORK_UNREACHABLE') {
          const recovered = await autoResolveReachableServerUrl(true);
          if (recovered !== serverUrl) {
            setServerUrlState(recovered);
            return await operation();
          }
        }
        throw err;
      }
    },
    [serverUrl]
  );

  const login = useCallback(
    async (email: string, password: string): Promise<ActiveMobileSession | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await executeAuthWithAutoRecovery(() =>
          apiLogin({
            email: email.trim(),
            password
          })
        );
        return await applyAuthenticatedSession(res.token, res.session);
      } catch (err: unknown) {
        const message =
          err instanceof ApiError
            ? err.code === 'ADMIN_MOBILE_FORBIDDEN'
              ? ADMIN_MOBILE_ERROR
              : err.message
            : 'Unable to sign in. Please verify your credentials and server URL.';
        setError(message);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [applyAuthenticatedSession, executeAuthWithAutoRecovery]
  );

  const biometricLogin = useCallback(
    async (
      payload: Omit<BiometricLoginPayload, 'portalOrigin'>
    ): Promise<ActiveMobileSession | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await executeAuthWithAutoRecovery(() =>
          apiBiometricLogin(payload)
        );
        return await applyAuthenticatedSession(res.token, res.session);
      } catch (err: unknown) {
        const message =
          err instanceof ApiError
            ? err.code === 'ADMIN_MOBILE_FORBIDDEN'
              ? ADMIN_MOBILE_ERROR
              : err.message
            : 'Biometric authentication failed.';
        setError(message);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [applyAuthenticatedSession, executeAuthWithAutoRecovery]
  );

  const logout = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      await unregisterPushTokenAsync(pushTokenRef.current);
      pushTokenRef.current = null;
      await apiLogout().catch(() => undefined);
    } finally {
      await resetAuthState(null);
      setIsLoading(false);
    }
  }, [resetAuthState]);

  const updateServerUrl = useCallback(async (url: string): Promise<string> => {
    const normalized = await persistServerUrl(url);
    setServerUrlState(normalized);
    return normalized;
  }, []);

  const probeAndSyncServer = useCallback(async (): Promise<BackendHealthProbeResult> => {
    const initialProbe = await probeServerHealth(serverUrl);
    if (initialProbe.ok) {
      return initialProbe;
    }
    const recovered = await autoResolveReachableServerUrl(true);
    if (recovered !== serverUrl) {
      setServerUrlState(recovered);
      return await probeServerHealth(recovered);
    }
    return initialProbe;
  }, [serverUrl]);

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      token,
      bootstrap,
      isLoading,
      error,
      serverUrl,
      updateServerUrl,
      probeAndSyncServer,
      login,
      biometricLogin,
      logout,
      refreshBootstrap,
      signalrConnected,
      pendingOutboxCount,
      refreshOutboxCount,
      clearError
    }),
    [
      biometricLogin,
      bootstrap,
      clearError,
      error,
      isLoading,
      login,
      logout,
      pendingOutboxCount,
      probeAndSyncServer,
      refreshBootstrap,
      refreshOutboxCount,
      serverUrl,
      session,
      signalrConnected,
      token,
      updateServerUrl
    ]
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
};

export const useSession = (): SessionContextValue => {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession must be used inside a SessionProvider.');
  }
  return ctx;
};
