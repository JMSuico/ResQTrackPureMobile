// [Layer: Mobile/Api]
// Responsibility: SignalR real-time client for /hubs/tactical streaming live report, beacon, dispatch, alert, and duty-unit events.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type ILogger
} from '@microsoft/signalr';
import {
  normalizeAlertItem,
  type RawBackendAlertResponse,
} from '@/Endpoints/reportsApi';
import { normalizeServerBaseUrl } from '@/Libs/Domain/uiSecurityHelpers';
import type {
  AlertItem,
  DispatchRequestRecord,
  DutyUnit,
  ReportItem,
  ResponderMessageDto
} from '@/Types/contracts';

export interface TacticalBeaconMovedEvent {
  reportId: string;
  latitude: number;
  longitude: number;
  locationLabel: string;
  lastBeaconAtUtc: string;
  beaconCount: number;
}

export interface TacticalHubCallbacks {
  onReportUpdated?: (report: ReportItem) => void;
  onBeaconMoved?: (beacon: TacticalBeaconMovedEvent) => void;
  onDispatchOrderChanged?: (dispatch: DispatchRequestRecord) => void;
  onAlertBroadcast?: (alert: AlertItem) => void;
  onDutyUnitStatusChanged?: (unit: DutyUnit) => void;
  onResponderMessage?: (message: ResponderMessageDto) => void;
  onConnectionStateChange?: (connected: boolean) => void;
}

type ResponderMessageListener = (message: ResponderMessageDto) => void;

const responderMessageListeners = new Set<ResponderMessageListener>();

export const onResponderMessage = (
  handler: (message: ResponderMessageDto) => void
): (() => void) => {
  responderMessageListeners.add(handler);
  return () => {
    responderMessageListeners.delete(handler);
  };
};

export interface TacticalSignalRHandle {
  stop: () => Promise<void>;
  isConnected: () => boolean;
}

const QUIET_SIGNALR_LOGGER: ILogger = {
  log: (logLevel, message) => {
    if (__DEV__ && logLevel >= LogLevel.Warning && logLevel < LogLevel.None) {
      // Avoid console.error here because transient RN WebSocket timeouts should reconnect silently without LogBox overlays.
      console.warn(`[SignalR] ${message}`);
    }
  }
};

const SERVER_TIMEOUT_MS = 120000;
const KEEP_ALIVE_INTERVAL_MS = 25000;
const UNEXPECTED_CLOSE_RETRY_MS = 5000;

export const connectTacticalHub = async (
  serverUrl: string,
  token: string,
  callbacks: TacticalHubCallbacks
): Promise<TacticalSignalRHandle> => {
  const cleanBase = normalizeServerBaseUrl(serverUrl);
  const hubUrl = `${cleanBase}/hubs/tactical`;

  let stoppedByCaller = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connection: HubConnection = new HubConnectionBuilder()
    .withUrl(hubUrl, {
      accessTokenFactory: () => token
    })
    .withAutomaticReconnect([0, 2000, 5000, 10000, 20000])
    .configureLogging(QUIET_SIGNALR_LOGGER)
    .build();

  connection.serverTimeoutInMilliseconds = SERVER_TIMEOUT_MS;
  connection.keepAliveIntervalInMilliseconds = KEEP_ALIVE_INTERVAL_MS;

  const isConnected = (): boolean => connection.state === HubConnectionState.Connected;

  const startSafe = async (): Promise<void> => {
    if (stoppedByCaller) return;
    if (connection.state !== HubConnectionState.Disconnected) return;
    try {
      await connection.start();
      callbacks.onConnectionStateChange?.(isConnected());
    } catch {
      callbacks.onConnectionStateChange?.(false);
    }
  };

  connection.on('ReportUpdated', (report: ReportItem) => {
    callbacks.onReportUpdated?.(report);
  });

  connection.on('BeaconMoved', (beacon: TacticalBeaconMovedEvent) => {
    callbacks.onBeaconMoved?.(beacon);
  });

  connection.on('DispatchOrderChanged', (dispatch: DispatchRequestRecord) => {
    callbacks.onDispatchOrderChanged?.(dispatch);
  });

  connection.on('AlertBroadcast', (alert: RawBackendAlertResponse) => {
    callbacks.onAlertBroadcast?.(normalizeAlertItem(alert));
  });

  connection.on('DutyUnitStatusChanged', (unit: DutyUnit) => {
    callbacks.onDutyUnitStatusChanged?.(unit);
  });

  connection.on('ResponderMessageReceived', (message: ResponderMessageDto) => {
    const normalized: ResponderMessageDto = {
      ...message,
      taggedUserIds: Array.isArray(message.taggedUserIds) ? message.taggedUserIds : []
    };
    callbacks.onResponderMessage?.(normalized);
    responderMessageListeners.forEach((listener) => {
      try {
        listener(normalized);
      } catch {
        // Isolate subscriber failures so SignalR dispatch remains uninterrupted
      }
    });
  });

  connection.onreconnecting(() => {
    callbacks.onConnectionStateChange?.(false);
  });

  connection.onreconnected(() => {
    callbacks.onConnectionStateChange?.(true);
  });

  connection.onclose(() => {
    callbacks.onConnectionStateChange?.(false);
    if (!stoppedByCaller && !retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void startSafe();
      }, UNEXPECTED_CLOSE_RETRY_MS);
    }
  });

  await startSafe();

  return {
    stop: async () => {
      stoppedByCaller = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      try {
        await connection.stop();
      } catch {
        // Ignore stop errors on teardown
      } finally {
        callbacks.onConnectionStateChange?.(false);
      }
    },
    isConnected: () => connection.state === HubConnectionState.Connected
  };
};
