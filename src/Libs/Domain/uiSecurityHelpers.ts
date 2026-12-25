// [Layer: Mobile/SharedDomain]
// Responsibility: Single source of truth for same-origin image auth header scoping, safe phone dialing,
// NaN-safe datetime formatting, and canonical agency unit resolution across mobile UI modules.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis.

import { Linking } from 'react-native';

export interface SameOriginImageSource {
  uri: string;
  headers?: Record<string, string>;
}

export type CanonicalAgencyCode = 'RHU' | 'FIRE' | 'PNP';

interface ParsedHttpOrigin {
  protocol: 'http' | 'https';
  host: string;
  origin: string;
}

const LOCAL_OR_INLINE_URI_PREFIX = /^(?:data|file|content|asset|ph|blob):/i;
const UNSAFE_URI_SCHEME_PREFIX = /^(?:javascript|vbscript):/i;

const normalizeAuthorityHost = (
  authority: string,
  protocol: 'http' | 'https'
): string | null => {
  if (!authority || authority.includes('@') || /\s/.test(authority)) {
    return null;
  }

  let hostname = '';
  let portPart = '';

  if (authority.startsWith('[')) {
    const closeBracketIndex = authority.indexOf(']');
    if (closeBracketIndex <= 1) {
      return null;
    }
    hostname = authority.slice(0, closeBracketIndex + 1).toLowerCase();
    const rest = authority.slice(closeBracketIndex + 1);
    if (rest.length > 0) {
      if (!rest.startsWith(':')) {
        return null;
      }
      portPart = rest.slice(1);
    }
  } else {
    const colonIndex = authority.indexOf(':');
    if (colonIndex !== -1) {
      if (authority.indexOf(':', colonIndex + 1) !== -1) {
        return null;
      }
      hostname = authority.slice(0, colonIndex).toLowerCase();
      portPart = authority.slice(colonIndex + 1);
    } else {
      hostname = authority.toLowerCase();
    }
  }

  if (!hostname) {
    return null;
  }

  if (portPart.length > 0) {
    if (!/^\d+$/.test(portPart)) {
      return null;
    }
    const portNum = Number(portPart);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return null;
    }
    const isDefaultPort =
      (protocol === 'http' && portNum === 80) ||
      (protocol === 'https' && portNum === 443);
    return isDefaultPort ? hostname : `${hostname}:${portNum}`;
  }

  return hostname;
};

const parseHttpOrigin = (rawUrl: string): ParsedHttpOrigin | null => {
  const match = /^(https?):\/\/([^/?#]+)/i.exec(rawUrl.trim());
  if (!match) {
    return null;
  }
  const protocol = match[1].toLowerCase() as 'http' | 'https';
  const normalizedHost = normalizeAuthorityHost(match[2], protocol);
  if (!normalizedHost) {
    return null;
  }
  return {
    protocol,
    host: normalizedHost,
    origin: `${protocol}://${normalizedHost}`,
  };
};

export const normalizeServerBaseUrl = (rawUrl: string | null | undefined): string =>
  (rawUrl ?? '').trim().replace(/\/+$/, '');

export const buildSameOriginImageSource = (
  rawPath: string | null | undefined,
  token: string | null | undefined,
  serverBaseUrl: string
): SameOriginImageSource | undefined => {
  const trimmedPath = (rawPath ?? '').trim();
  if (!trimmedPath || UNSAFE_URI_SCHEME_PREFIX.test(trimmedPath)) {
    return undefined;
  }

  if (LOCAL_OR_INLINE_URI_PREFIX.test(trimmedPath)) {
    return { uri: trimmedPath };
  }

  const trimmedBase = normalizeServerBaseUrl(serverBaseUrl);
  const baseParsed = trimmedBase ? parseHttpOrigin(trimmedBase) : null;

  let resolvedUri: string;
  if (trimmedPath.startsWith('//')) {
    const scheme = baseParsed?.protocol ?? 'https';
    resolvedUri = `${scheme}:${trimmedPath}`;
  } else if (/^https?:\/\//i.test(trimmedPath)) {
    resolvedUri = trimmedPath;
  } else {
    if (!baseParsed) {
      return undefined;
    }
    if (trimmedPath.startsWith('/')) {
      resolvedUri = `${baseParsed.origin}${trimmedPath}`;
    } else {
      const cleanRel = trimmedPath.replace(/^\.\//, '');
      resolvedUri = `${trimmedBase}/${cleanRel}`;
    }
  }

  const resolvedParsed = parseHttpOrigin(resolvedUri);
  const cleanToken = (token ?? '').trim();
  const isSameOrigin = Boolean(
    baseParsed && resolvedParsed && resolvedParsed.origin === baseParsed.origin
  );

  if (isSameOrigin && cleanToken.length > 0) {
    return {
      uri: resolvedUri,
      headers: {
        Authorization: `Bearer ${cleanToken}`,
        'X-Session-Token': cleanToken,
        'X-Client-Portal': 'Mobile',
      },
    };
  }

  return { uri: resolvedUri };
};

export const openPhoneDialerSafely = async (
  rawPhone: string | null | undefined
): Promise<boolean> => {
  if (!rawPhone) {
    return false;
  }
  const stripped = rawPhone.replace(/[^\d+]/g, '');
  const normalized = stripped.startsWith('+')
    ? `+${stripped.slice(1).replace(/\+/g, '')}`
    : stripped.replace(/\+/g, '');
  const digitCount = normalized.replace(/\D/g, '').length;
  if (digitCount < 7) {
    return false;
  }
  const telUri = `tel:${normalized}`;
  try {
    const canOpen = await Linking.canOpenURL(telUri);
    if (!canOpen) {
      return false;
    }
    await Linking.openURL(telUri);
    return true;
  } catch {
    return false;
  }
};

export const formatSafeDateTime = (
  rawIso: string | null | undefined,
  fallback = 'Unknown time'
): string => {
  if (!rawIso || rawIso.trim().length === 0) {
    return fallback;
  }
  const parsed = new Date(rawIso);
  if (Number.isNaN(parsed.getTime())) {
    return fallback;
  }
  try {
    const formatted = parsed.toLocaleString();
    if (!formatted || formatted === 'Invalid Date') {
      return fallback;
    }
    return formatted;
  } catch {
    return fallback;
  }
};

export const resolveAgency = (unit?: string | null): CanonicalAgencyCode => {
  const upper = (unit ?? '').trim().toUpperCase();
  if (upper.includes('FIRE') || upper.includes('BFP')) {
    return 'FIRE';
  }
  if (
    upper.includes('PNP') ||
    upper.includes('POLICE') ||
    upper.includes('SECURITY')
  ) {
    return 'PNP';
  }
  return 'RHU';
};
