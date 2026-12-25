// [Layer: Mobile/Api]
// Responsibility: Pure React Native HTTP client with SecureStore server URL & token injection,
// 25-second AbortController timeouts, X-Client-Portal: Mobile header, and structured ApiError parsing.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis, ZERO browser globals.

import Constants from 'expo-constants';
import { normalizeServerBaseUrl } from '@/Libs/Domain/uiSecurityHelpers';
import {
  clearStoredAuthSession,
  getStoredServerUrl,
  getStoredToken,
  setStoredServerUrl
} from '@/Libs/Services/secureSession';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly data?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export interface ServerPreset {
  id: string;
  label: string;
  url: string;
}

export interface BackendHealthProbeResult {
  ok: boolean;
  url: string;
  status: number;
  latencyMs: number;
  databaseConnected?: boolean;
  databaseLatencyMs?: number;
  userCount?: number;
  message: string;
}

const DEFAULT_PORT = 1999;
const HEALTH_PROBE_TIMEOUT_MS = 2500;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '0.0.0.0', '::1', '']);

const getDynamicMetroHostIp = (): string | null => {
  const hostUri = Constants?.expoConfig?.hostUri;
  if (typeof hostUri !== 'string' || hostUri.trim().length === 0) {
    return null;
  }
  const cleaned = hostUri.trim().replace(/^[a-z]+:\/\//i, '');
  const rawHost = cleaned.split(':')[0]?.trim() ?? '';
  if (LOOPBACK_HOSTS.has(rawHost.toLowerCase())) {
    return null;
  }
  return rawHost;
};

const getDynamicMetroLanUrl = (): string | null => {
  const hostIp = getDynamicMetroHostIp();
  return hostIp ? `http://${hostIp}:${DEFAULT_PORT}` : null;
};

export const getServerPresets = (): ServerPreset[] => {
  const dynamicHostIp = getDynamicMetroHostIp();
  const dynamicLanUrl = dynamicHostIp ? `http://${dynamicHostIp}:${DEFAULT_PORT}` : null;
  return [
    { id: 'usb', label: 'USB Reverse Phone (localhost)', url: `http://127.0.0.1:${DEFAULT_PORT}` },
    { id: 'emulator', label: 'Android Emulator (10.0.2.2)', url: `http://10.0.2.2:${DEFAULT_PORT}` },
    {
      id: 'lan',
      label: dynamicHostIp ? `LAN Wi-Fi (${dynamicHostIp})` : 'LAN Wi-Fi (Auto Host)',
      url: dynamicLanUrl || `http://127.0.0.1:${DEFAULT_PORT}`
    }
  ];
};

export const SERVER_PRESETS: ServerPreset[] = getServerPresets();

const REQUEST_TIMEOUT_MS = 25000;

const getDefaultServerUrl = (): string =>
  getDynamicMetroLanUrl() ?? `http://127.0.0.1:${DEFAULT_PORT}`;

const normalizeServerUrl = (rawUrl: string): string => {
  const trimmed = normalizeServerBaseUrl(rawUrl);
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) {
    throw new ApiError(
      'Server URL must begin with http:// or https:// and include a valid host.',
      0,
      'INVALID_SERVER_URL'
    );
  }
  return trimmed;
};

export const getServerUrl = async (): Promise<string> => {
  const stored = await getStoredServerUrl();
  if (stored && /^https?:\/\//i.test(stored)) {
    return normalizeServerBaseUrl(stored);
  }
  return getDefaultServerUrl();
};

export const setServerUrl = async (url: string): Promise<string> => {
  const normalized = normalizeServerUrl(url);
  await setStoredServerUrl(normalized);
  return normalized;
};

interface HealthEndpointPayload {
  status?: string;
  databaseConnected?: boolean;
  databaseLatencyMs?: number;
  userCount?: number;
}

const fetchHealthWithTimeout = async (
  targetUrl: string,
  timeoutMs: number
): Promise<Response> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(targetUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Client-Portal': 'Mobile'
      },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }
};

export const probeServerHealth = async (
  baseUrl: string,
  timeoutMs = HEALTH_PROBE_TIMEOUT_MS
): Promise<BackendHealthProbeResult> => {
  let normalized: string;
  try {
    normalized = normalizeServerUrl(baseUrl);
  } catch (err: unknown) {
    return {
      ok: false,
      url: baseUrl.trim(),
      status: 0,
      latencyMs: 0,
      message: err instanceof Error ? err.message : 'Invalid server URL.'
    };
  }

  const startedAt = Date.now();
  try {
    let response = await fetchHealthWithTimeout(`${normalized}/api/health/deep`, timeoutMs);
    if (response.status === 404) {
      response = await fetchHealthWithTimeout(`${normalized}/api/health`, timeoutMs);
    }

    const latencyMs = Math.max(1, Date.now() - startedAt);
    const payload = (await response.json().catch(() => null)) as HealthEndpointPayload | null;
    const databaseConnected =
      typeof payload?.databaseConnected === 'boolean' ? payload.databaseConnected : undefined;
    const databaseLatencyMs =
      typeof payload?.databaseLatencyMs === 'number' ? payload.databaseLatencyMs : undefined;
    const userCount =
      typeof payload?.userCount === 'number' ? payload.userCount : undefined;

    const ok = response.ok && databaseConnected !== false;
    let message: string;
    if (ok && databaseConnected === true) {
      const dbLatency = databaseLatencyMs ?? latencyMs;
      const usersLabel = userCount !== undefined ? ` | ${userCount} users` : '';
      message = `Healthy | DB Connected (${dbLatency} ms)${usersLabel}`;
    } else if (ok) {
      message = `Healthy (${latencyMs} ms)`;
    } else if (databaseConnected === false) {
      message = `Degraded | DB Disconnected (HTTP ${response.status})`;
    } else {
      message = `Unhealthy (HTTP ${response.status})`;
    }

    return {
      ok,
      url: normalized,
      status: response.status,
      latencyMs,
      databaseConnected,
      databaseLatencyMs,
      userCount,
      message
    };
  } catch {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    return {
      ok: false,
      url: normalized,
      status: 0,
      latencyMs,
      message: 'Unreachable — check adb reverse tcp:1999 or Wi-Fi LAN'
    };
  }
};

const deduplicateUrls = (urls: Array<string | null | undefined>): string[] => {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of urls) {
    if (!item || !/^https?:\/\//i.test(item.trim())) {
      continue;
    }
    const normalized = normalizeServerBaseUrl(item);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      ordered.push(normalized);
    }
  }
  return ordered;
};

export const autoResolveReachableServerUrl = async (
  forceReprobe = false
): Promise<string> => {
  const rawStored = await getStoredServerUrl();
  const storedUrl =
    rawStored && /^https?:\/\//i.test(rawStored.trim())
      ? normalizeServerBaseUrl(rawStored)
      : null;

  if (storedUrl && !forceReprobe) {
    const storedProbe = await probeServerHealth(storedUrl, HEALTH_PROBE_TIMEOUT_MS);
    if (storedProbe.ok) {
      return storedUrl;
    }
  }

  const dynamicLanUrl = getDynamicMetroLanUrl();
  const baseOrder = deduplicateUrls([
    forceReprobe ? storedUrl : null,
    `http://127.0.0.1:${DEFAULT_PORT}`,
    dynamicLanUrl,
    `http://10.0.2.2:${DEFAULT_PORT}`
  ]);
  const candidates =
    !forceReprobe && storedUrl
      ? baseOrder.filter((candidate) => candidate !== storedUrl)
      : baseOrder;

  if (candidates.length > 0) {
    const results = await Promise.all(
      candidates.map((candidate) => probeServerHealth(candidate, HEALTH_PROBE_TIMEOUT_MS))
    );
    const winner = results.find((result) => result.ok)?.url;
    if (winner) {
      await setStoredServerUrl(winner);
      console.info(`[ResQAPI] Auto-resolved backend -> ${winner}`);
      return winner;
    }
  }

  return storedUrl ?? dynamicLanUrl ?? `http://127.0.0.1:${DEFAULT_PORT}`;
};

interface ErrorEnvelope {
  message?: string;
  error?: string;
  errorMessage?: string;
  detail?: string;
  title?: string;
  code?: string;
  errorCode?: string;
  errors?: Record<string, string[] | string>;
}

const isAuthRoute = (path: string): boolean =>
  path.includes('/login') ||
  path.includes('/biometric-login') ||
  path.includes('/register') ||
  path.includes('/logout');

const parseErrorPayload = (data: unknown, status: number): { message: string; code?: string } => {
  const payload =
    data && typeof data === 'object' ? (data as ErrorEnvelope) : null;

  const validationMessages: string[] = [];
  if (payload?.errors && typeof payload.errors === 'object') {
    for (const val of Object.values(payload.errors)) {
      if (Array.isArray(val)) {
        for (const item of val) {
          if (typeof item === 'string' && item.trim().length > 0) {
            validationMessages.push(item.trim());
          }
        }
      } else if (typeof val === 'string' && val.trim().length > 0) {
        validationMessages.push(val.trim());
      }
    }
  }

  const baseMessage =
    payload?.message ||
    payload?.errorMessage ||
    payload?.error ||
    payload?.detail ||
    payload?.title;

  let message: string;
  if (validationMessages.length > 0) {
    const joined = validationMessages.join('; ');
    message =
      baseMessage && !joined.includes(baseMessage)
        ? `${baseMessage}: ${joined}`
        : joined;
  } else if (baseMessage && baseMessage.trim().length > 0) {
    message = baseMessage.trim();
  } else if (status === 401) {
    message = 'Session expired or unauthorized. Please sign in again.';
  } else if (status === 403) {
    message = 'Access denied for this mobile account.';
  } else if (status === 502 || status === 503) {
    message = 'ResQTrack backend service is currently unavailable.';
  } else {
    message = `HTTP request failed (${status}).`;
  }

  const code =
    typeof payload?.code === 'string' && payload.code.trim().length > 0
      ? payload.code.trim()
      : typeof payload?.errorCode === 'string' && payload.errorCode.trim().length > 0
      ? payload.errorCode.trim()
      : undefined;

  return { message, code };
};

export interface FormDataRequestOptions {
  skipAuth?: boolean;
}

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export const registerUnauthorizedHandler = (
  handler: UnauthorizedHandler | null
): void => {
  unauthorizedHandler = handler;
};

const createTimeoutController = (
  externalSignal?: AbortSignal | null
): { controller: AbortController; cleanup: () => void } => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const onExternalAbort = (): void => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort);
    }
  }

  const cleanup = (): void => {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  return { controller, cleanup };
};

const executeFetchWithAuth = async <T>(
  path: string,
  init: RequestInit & { skipAuth?: boolean },
  isMultipart: boolean,
  hasRetriedFailover = false
): Promise<T> => {
  const isAbsoluteUrl = /^https?:\/\//i.test(path);
  const prevBaseUrl = isAbsoluteUrl ? null : await getServerUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = isAbsoluteUrl ? path : `${prevBaseUrl}${normalizedPath}`;
  const token = init.skipAuth ? null : await getStoredToken();

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Client-Portal': 'Mobile'
  };

  if (!isMultipart && init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['X-Session-Token'] = token;
  }

  if (init.headers && typeof init.headers === 'object' && !Array.isArray(init.headers)) {
    const customHeaders = init.headers as Record<string, string>;
    for (const [k, v] of Object.entries(customHeaders)) {
      if (typeof v === 'string') {
        headers[k] = v;
      }
    }
  }

  const { controller, cleanup } = createTimeoutController(init.signal);
  const method = (init.method ?? 'GET').toUpperCase();
  const startedAt = Date.now();

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      signal: controller.signal
    });
    const elapsedMs = Date.now() - startedAt;
    console.info(`[ResQAPI] ${method} ${path} -> ${response.status} (${elapsedMs}ms)`);
  } catch (err: unknown) {
    cleanup();
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn(`[ResQAPI] ${method} ${path} -> NETWORK_FAIL (${url}): ${errMsg}`);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (!isAbort && !hasRetriedFailover && prevBaseUrl !== null) {
      const resolvedBaseUrl = await autoResolveReachableServerUrl(true);
      if (resolvedBaseUrl && resolvedBaseUrl !== prevBaseUrl) {
        return executeFetchWithAuth<T>(path, init, isMultipart, true);
      }
    }
    if (isAbort) {
      throw new ApiError(
        'Request timed out after 25 seconds. Check your server URL and network connection.',
        0,
        'REQUEST_TIMEOUT'
      );
    }
    throw new ApiError(
      'Unable to reach ResQTrack backend server. Verify server preset and network connection.',
      0,
      'NETWORK_UNREACHABLE',
      errMsg
    );
  } finally {
    cleanup();
  }

  if (response.status === 401 && !isAuthRoute(path) && !init.skipAuth) {
    await clearStoredAuthSession();
    unauthorizedHandler?.();
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson =
    contentType.includes('application/json') ||
    contentType.includes('application/problem+json');
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const parsed = parseErrorPayload(data, response.status);
    throw new ApiError(parsed.message, response.status, parsed.code, data);
  }

  return data as T;
};

export const requestJson = <T>(
  path: string,
  init: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> => executeFetchWithAuth<T>(path, init, false);

export const requestFormData = <T>(
  path: string,
  formData: FormData,
  options: FormDataRequestOptions = {}
): Promise<T> =>
  executeFetchWithAuth<T>(
    path,
    {
      method: 'POST',
      body: formData,
      skipAuth: options.skipAuth
    },
    true
  );
