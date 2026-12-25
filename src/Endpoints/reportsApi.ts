// [Layer: Mobile/Api]
// Responsibility: Incident reporting, AI image triage, closure evidence, distress beacons, feedback, and alerts APIs.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { requestJson } from '@/Endpoints/apiClient';
import type {
  AlertItem,
  AnalyzeIncidentImageResponse,
  CameraFovMode,
  CreateReportPayload,
  DispatchedUnitSummary,
  IncidentFixtureItem,
  ReportItem
} from '@/Types/contracts';

export interface AnalyzeIncidentImagePayload {
  imageDataUrl: string;
  captureSource?: 'LIVE_CAMERA' | 'MANUAL_UPLOAD';
  titleHint?: string;
  noteHint?: string;
  categoryHint?: string;
  isBlurry?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  gpsAccuracyMeters?: number | null;
  plusCode?: string | null;
  locationLabel?: string | null;
  cameraFovMode?: CameraFovMode | null;
}

export interface SubmitClosureEvidencePayload {
  imageDataUrl: string;
  notes?: string;
  requestedOutcome?: 'InProgress' | 'Resolved' | 'Auto';
  taggedColleagueIds?: string[];
  triggerAiAutoApprove?: boolean;
}

export interface ClosureEvidenceSubmissionResult {
  success: boolean;
  message: string;
  verdict: string;
  autoApproved: boolean;
  approvalMode: string;
  reportStatus: string;
  aiReasoning: string;
  modelUsed: string;
  report: ReportItem;
}

export interface ReportEvidenceItem {
  id: string;
  reportId: string;
  url: string;
  mediaType: string;
  caption: string;
  uploadedByName: string;
  createdAtUtc: string;
  closureOutcome?: string;
  aiVerdict?: string;
  aiReasoning?: string;
}

export interface DistressBeaconPayload {
  latitude: number;
  longitude: number;
  gpsAccuracyMeters?: number | null;
  timestamp?: number;
  locationLabel?: string;
}

export const analyzeIncidentImage = (
  payload: AnalyzeIncidentImagePayload
): Promise<AnalyzeIncidentImageResponse> =>
  requestJson<AnalyzeIncidentImageResponse>('/api/reports/analyze-image', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

export const createReport = (
  payload: CreateReportPayload
): Promise<{ message: string; report: ReportItem; event: string }> =>
  requestJson<{ message: string; report: ReportItem; event: string }>('/api/reports', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

export const getAllReports = (): Promise<ReportItem[]> =>
  requestJson<ReportItem[]>('/api/reports', { method: 'GET' });

export const getMyReports = (): Promise<ReportItem[]> =>
  requestJson<ReportItem[]>('/api/reports/mine', { method: 'GET' });

export const getAgencyReports = (agency: string): Promise<ReportItem[]> =>
  requestJson<ReportItem[]>(`/api/reports/agency/${encodeURIComponent(agency)}`, {
    method: 'GET'
  });

export const getReportDispatchedUnits = (reportId: string): Promise<DispatchedUnitSummary[]> =>
  requestJson<DispatchedUnitSummary[]>(
    `/api/reports/${encodeURIComponent(reportId)}/dispatched-units`,
    { method: 'GET' }
  );

export const getReportEvidences = (reportId: string): Promise<ReportEvidenceItem[]> =>
  requestJson<ReportEvidenceItem[]>(`/api/reports/${encodeURIComponent(reportId)}/evidences`, {
    method: 'GET'
  });

export const uploadReportEvidence = (
  reportId: string,
  imageDataUrl: string,
  caption?: string
): Promise<ReportEvidenceItem> =>
  requestJson<ReportEvidenceItem>(`/api/reports/${encodeURIComponent(reportId)}/evidences`, {
    method: 'POST',
    body: JSON.stringify({
      dataUrl: imageDataUrl,
      imageDataUrl,
      caption: caption || '',
      mediaType: 'image'
    })
  });

export const submitClosureEvidence = (
  reportId: string,
  payload: SubmitClosureEvidencePayload
): Promise<ClosureEvidenceSubmissionResult> =>
  requestJson<ClosureEvidenceSubmissionResult>(
    `/api/reports/${encodeURIComponent(reportId)}/submit-closure-evidence`,
    {
      method: 'POST',
      body: JSON.stringify(payload)
    }
  );

export const submitReportFeedback = (
  reportId: string,
  rating: number,
  comment?: string
): Promise<{ id: string; rating: number; comment: string }> =>
  requestJson<{ id: string; rating: number; comment: string }>(
    `/api/reports/${encodeURIComponent(reportId)}/feedback`,
    {
      method: 'POST',
      body: JSON.stringify({ rating, comment })
    }
  );

export interface DistressBeaconResponse {
  message: string;
  reportId: string;
  latitude: number;
  longitude: number;
}

export interface DistressBeaconRequestOptions {
  signal?: AbortSignal;
}

export const sendDistressBeacon = (
  reportId: string,
  payload: DistressBeaconPayload,
  options?: DistressBeaconRequestOptions
): Promise<DistressBeaconResponse> =>
  requestJson<DistressBeaconResponse>(
    `/api/reports/${encodeURIComponent(reportId)}/beacon`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: options?.signal
    }
  );

export const sendReportBeaconPing = sendDistressBeacon;
export const pingDistressBeacon = sendDistressBeacon;

export interface RawBackendAlertResponse {
  id?: string;
  reportId?: string;
  referenceCode?: string;
  title?: string;
  message?: string | null;
  severity?: string | number;
  category?: string | number;
  isRead?: boolean;
  createdAt?: string;
  timestamp?: string;
  locationLabel?: string | null;
}

export const normalizeAlertItem = (raw: RawBackendAlertResponse): AlertItem => ({
  id: raw.id || raw.reportId || raw.referenceCode || '',
  referenceCode: raw.referenceCode || '',
  title: raw.title || 'Tactical Alert',
  message: raw.message ?? raw.title ?? '',
  severity: String(raw.severity ?? 'INFO'),
  category: String(raw.category ?? 'Alert'),
  isRead: Boolean(raw.isRead),
  createdAt: raw.createdAt || raw.timestamp || new Date().toISOString(),
  locationLabel: raw.locationLabel ?? undefined,
});

export const getAlerts = async (): Promise<AlertItem[]> => {
  const rows = await requestJson<RawBackendAlertResponse[]>('/api/alerts', { method: 'GET' });
  return Array.isArray(rows) ? rows.map(normalizeAlertItem) : [];
};

export const markAlertRead = (reportId: string): Promise<{ message: string }> =>
  requestJson<{ message: string }>(`/api/alerts/${encodeURIComponent(reportId)}/read`, {
    method: 'POST'
  });

export const markAllAlertsRead = (): Promise<{ message: string; markedCount: number }> =>
  requestJson<{ message: string; markedCount: number }>('/api/alerts/mark-all-read', {
    method: 'POST'
  });

export const getIncidentFixtures = (): Promise<IncidentFixtureItem[]> =>
  requestJson<IncidentFixtureItem[]>('/api/incidents/fixtures', { method: 'GET' });

export type NonIncidentWarningPayload = {
  reportId?: string;
  reason?: string;
  imageSummary?: string;
};

export const sendNonIncidentWarning = (
  payload: NonIncidentWarningPayload
): Promise<{ message: string; alertId?: string }> =>
  requestJson<{ message: string; alertId?: string }>('/api/alerts/non-incident-warning', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
