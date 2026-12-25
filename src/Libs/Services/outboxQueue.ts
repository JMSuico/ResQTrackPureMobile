// [Layer: Mobile/Services]
// Responsibility: Persistent offline-first SQLite outbox queue for reports, closure evidence, and distress beacons.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import * as SQLite from 'expo-sqlite';
import { ApiError } from '@/Endpoints/apiClient';
import type { OutboxQueueItem } from '@/Types/contracts';

const OUTBOX_DB_NAME = 'resqtrack_outbox.db';
export const MAX_OUTBOX_ROWS = 50;
export const MAX_PAYLOAD_BYTES = 1_800_000;
export const MAX_RETRY_ATTEMPTS = 8;

const PERMANENT_OUTBOX_HTTP_STATUSES = new Set<number>([400, 403, 422]);

interface PendingOutboxRow {
  id: string;
  client_request_id: string;
  kind: OutboxQueueItem['kind'];
  payload_json: string;
  created_at_iso: string;
  attempts: number;
  last_error: string | null;
}

export interface FlushOutboxResult {
  flushed: number;
  failed: number;
  remaining: number;
  deadLettered: number;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let flushInFlight: Promise<FlushOutboxResult> | null = null;

export const generateClientRequestId = (): string => {
  const bytes = new Uint8Array(16);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    let seed =
      Date.now() ^
      (typeof performance !== 'undefined' ? Math.floor(performance.now() * 1000) : 0);
    for (let i = 0; i < bytes.length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      bytes[i] = ((seed >>> 16) ^ Math.floor(Math.random() * 256)) & 0xff;
    }
  }

  // RFC 4122 version 4 UUID variant/version bits.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

const createOutboxId = (): string =>
  `obx-${Date.now()}-${generateClientRequestId().slice(0, 8)}`;

const getUtf8ByteLength = (value: string): number => {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }

  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
};

const extractHttpStatus = (err: unknown): number | null => {
  if (err instanceof ApiError) {
    return err.status;
  }
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const statusValue = (err as { status?: unknown }).status;
    if (typeof statusValue === 'number' && Number.isFinite(statusValue)) {
      return statusValue;
    }
  }
  return null;
};

const mapRowToOutboxItem = (row: PendingOutboxRow): OutboxQueueItem => ({
  id: row.id,
  clientRequestId: row.client_request_id,
  kind: row.kind,
  payloadJson: row.payload_json,
  createdAtIso: row.created_at_iso,
  attempts: row.attempts,
  lastError: row.last_error
});

export const initOutboxDb = async (): Promise<SQLite.SQLiteDatabase> => {
  if (!dbPromise) {
    dbPromise = (async (): Promise<SQLite.SQLiteDatabase> => {
      try {
        const db = await SQLite.openDatabaseAsync(OUTBOX_DB_NAME);
        await db.execAsync(`
          PRAGMA journal_mode = WAL;
          CREATE TABLE IF NOT EXISTS pending_outbox (
            id TEXT PRIMARY KEY NOT NULL,
            client_request_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            created_at_iso TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            last_error TEXT
          );
          CREATE INDEX IF NOT EXISTS idx_pending_outbox_created
            ON pending_outbox (created_at_iso ASC);
          CREATE TABLE IF NOT EXISTS dead_letter_outbox (
            id TEXT PRIMARY KEY NOT NULL,
            client_request_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            created_at_iso TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            dead_lettered_at_iso TEXT NOT NULL
          );
        `);
        return db;
      } catch (err: unknown) {
        dbPromise = null;
        throw err;
      }
    })();
  }
  return dbPromise;
};

const pruneExcessOutboxRows = async (db: SQLite.SQLiteDatabase): Promise<void> => {
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM pending_outbox'
  );
  const currentCount = row?.count ?? 0;
  const overflow = currentCount - MAX_OUTBOX_ROWS + 1;
  if (overflow <= 0) {
    return;
  }

  // Evict stale failed rows before newer pending items so the queue stays bounded at MAX_OUTBOX_ROWS.
  await db.runAsync(
    `DELETE FROM pending_outbox
     WHERE id IN (
       SELECT id FROM pending_outbox
       ORDER BY CASE
         WHEN attempts >= ? THEN 0
         WHEN attempts > 0 THEN 1
         ELSE 2
       END ASC,
       created_at_iso ASC
       LIMIT ?
     )`,
    MAX_RETRY_ATTEMPTS,
    overflow
  );
};

export const enqueueOutboxItem = async (
  kind: OutboxQueueItem['kind'],
  payload: unknown,
  clientRequestId?: string
): Promise<OutboxQueueItem> => {
  const payloadJson = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const payloadBytes = getUtf8ByteLength(payloadJson);
  if (payloadBytes > MAX_PAYLOAD_BYTES) {
    throw new Error(
      'Attachment payload exceeds the 1.8 MB offline queue limit. Retake a lighter photo or submit while online.'
    );
  }

  const db = await initOutboxDb();
  await pruneExcessOutboxRows(db);

  const id = createOutboxId();
  const reqId = (clientRequestId || '').trim() || generateClientRequestId();
  const createdAtIso = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO pending_outbox (id, client_request_id, kind, payload_json, created_at_iso, attempts, last_error)
     VALUES (?, ?, ?, ?, ?, 0, NULL)`,
    id,
    reqId,
    kind,
    payloadJson,
    createdAtIso
  );

  return {
    id,
    clientRequestId: reqId,
    kind,
    payloadJson,
    createdAtIso,
    attempts: 0,
    lastError: null
  };
};

export const getPendingOutboxCount = async (): Promise<number> => {
  const db = await initOutboxDb();
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM pending_outbox'
  );
  return row?.count ?? 0;
};

export const getPendingOutboxItems = async (): Promise<OutboxQueueItem[]> => {
  const db = await initOutboxDb();
  const rows = await db.getAllAsync<PendingOutboxRow>(
    'SELECT id, client_request_id, kind, payload_json, created_at_iso, attempts, last_error FROM pending_outbox ORDER BY created_at_iso ASC'
  );
  return rows.map(mapRowToOutboxItem);
};

export const removeOutboxItem = async (id: string): Promise<void> => {
  const db = await initOutboxDb();
  await db.runAsync('DELETE FROM pending_outbox WHERE id = ?', id);
};

const recordOutboxAttemptFailure = async (id: string, errorMessage: string): Promise<void> => {
  const db = await initOutboxDb();
  await db.runAsync(
    'UPDATE pending_outbox SET attempts = attempts + 1, last_error = ? WHERE id = ?',
    errorMessage.slice(0, 500),
    id
  );
};

const deadLetterOutboxItem = async (
  item: OutboxQueueItem,
  errorMessage: string,
  attempts: number
): Promise<void> => {
  const db = await initOutboxDb();
  const deadLetteredAtIso = new Date().toISOString();
  await db.runAsync(
    `INSERT OR REPLACE INTO dead_letter_outbox
      (id, client_request_id, kind, payload_json, created_at_iso, attempts, last_error, dead_lettered_at_iso)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    item.id,
    item.clientRequestId,
    item.kind,
    item.payloadJson,
    item.createdAtIso,
    attempts,
    errorMessage.slice(0, 500),
    deadLetteredAtIso
  );
  await db.runAsync('DELETE FROM pending_outbox WHERE id = ?', item.id);
  await db.runAsync(
    `DELETE FROM dead_letter_outbox
     WHERE id NOT IN (
       SELECT id FROM dead_letter_outbox
       ORDER BY dead_lettered_at_iso DESC
       LIMIT ?
     )`,
    MAX_OUTBOX_ROWS
  );
};

export const flushOutboxQueue = async (
  handler: (item: OutboxQueueItem) => Promise<void>
): Promise<FlushOutboxResult> => {
  if (flushInFlight) {
    return flushInFlight;
  }

  flushInFlight = (async (): Promise<FlushOutboxResult> => {
    const items = await getPendingOutboxItems();
    let flushed = 0;
    let failed = 0;
    let deadLettered = 0;

    for (const item of items) {
      if (item.attempts >= MAX_RETRY_ATTEMPTS) {
        await deadLetterOutboxItem(
          item,
          item.lastError || `Exceeded maximum retry limit (${MAX_RETRY_ATTEMPTS}).`,
          item.attempts
        );
        deadLettered += 1;
        continue;
      }

      try {
        await handler(item);
        await removeOutboxItem(item.id);
        flushed += 1;
      } catch (err: unknown) {
        const status = extractHttpStatus(err);
        if (status === 401) {
          // Preserve queued emergency items until the user re-authenticates.
          break;
        }

        failed += 1;
        const message = err instanceof Error ? err.message : 'Outbox delivery failed';
        const nextAttempts = item.attempts + 1;
        const isPermanentFailure =
          (status !== null && PERMANENT_OUTBOX_HTTP_STATUSES.has(status)) ||
          err instanceof SyntaxError;

        if (isPermanentFailure || nextAttempts >= MAX_RETRY_ATTEMPTS) {
          await deadLetterOutboxItem(item, message, nextAttempts);
          deadLettered += 1;
        } else {
          await recordOutboxAttemptFailure(item.id, message);
        }
      }
    }

    const remaining = await getPendingOutboxCount();
    return { flushed, failed, remaining, deadLettered };
  })();

  try {
    return await flushInFlight;
  } finally {
    flushInFlight = null;
  }
};
