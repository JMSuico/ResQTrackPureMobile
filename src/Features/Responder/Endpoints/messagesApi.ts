// [Layer: Mobile/Api]
// Responsibility: Responder-to-responder messaging REST client (channels, paginated messages, idempotent send, read cursor sync).
// Strictly restricted to Responder and LDRRMO_Admin roles; Civilians receive 403 FORBIDDEN_CIVILIAN_MESSAGING.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { requestJson } from '../../../Endpoints/apiClient';
import type {
  MessageChannelSummaryDto,
  MessagePageResponseDto,
  ResponderMessageDto,
  SendResponderMessagePayload,
} from '../../../Types/contracts';

export interface MarkChannelReadResponse {
  marked: boolean;
  channelKey: string;
}

interface RawMarkChannelReadResponse {
  marked?: boolean;
  channelKey?: string;
}

export const generateClientMessageId = (): string => {
  const maybeCrypto =
    typeof globalThis !== 'undefined' && 'crypto' in globalThis
      ? (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
      : undefined;

  if (maybeCrypto && typeof maybeCrypto.randomUUID === 'function') {
    return maybeCrypto.randomUUID();
  }

  const randomPart = Math.random().toString(36).slice(2, 10);
  const entropyPart = Math.random().toString(36).slice(2, 8);
  return `mob-msg-${Date.now()}-${randomPart}${entropyPart}`;
};

const normalizeMessageDto = (item: ResponderMessageDto): ResponderMessageDto => ({
  ...item,
  taggedUserIds: Array.isArray(item.taggedUserIds) ? item.taggedUserIds : [],
});

export const fetchMessageChannels = async (): Promise<MessageChannelSummaryDto[]> => {
  const response = await requestJson<MessageChannelSummaryDto[]>('/api/messages/channels', {
    method: 'GET',
  });
  return Array.isArray(response) ? response : [];
};

export const fetchChannelMessages = async (
  channelKey: string,
  before?: string | null,
  limit = 50
): Promise<MessagePageResponseDto> => {
  const queryParts: string[] = [
    `channelKey=${encodeURIComponent(channelKey.trim())}`,
    `limit=${encodeURIComponent(String(limit))}`,
  ];
  if (before && before.trim().length > 0) {
    queryParts.push(`before=${encodeURIComponent(before.trim())}`);
  }

  const response = await requestJson<MessagePageResponseDto>(
    `/api/messages?${queryParts.join('&')}`,
    { method: 'GET' }
  );

  return {
    channelKey: response?.channelKey || channelKey,
    items: Array.isArray(response?.items)
      ? response.items.map(normalizeMessageDto)
      : [],
    hasMore: Boolean(response?.hasMore),
    nextBeforeUtc: response?.nextBeforeUtc ?? null,
  };
};

export const sendResponderMessage = async (
  payload: SendResponderMessagePayload
): Promise<ResponderMessageDto> => {
  const response = await requestJson<ResponderMessageDto>('/api/messages', {
    method: 'POST',
    body: JSON.stringify({
      channelKey: payload.channelKey,
      body: payload.body,
      replyToMessageId: payload.replyToMessageId ?? null,
      taggedUserIds:
        payload.taggedUserIds && payload.taggedUserIds.length > 0
          ? payload.taggedUserIds
          : undefined,
      clientMessageId: payload.clientMessageId || generateClientMessageId(),
    }),
  });
  return normalizeMessageDto(response);
};

export const markMessageChannelRead = async (
  channelKey: string
): Promise<MarkChannelReadResponse> => {
  const response = await requestJson<RawMarkChannelReadResponse | null>(
    '/api/messages/read',
    {
      method: 'POST',
      body: JSON.stringify({ channelKey }),
    }
  );
  return {
    marked: response?.marked ?? true,
    channelKey: response?.channelKey ?? channelKey,
  };
};
