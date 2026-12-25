// [Layer: Mobile/Api]
// Responsibility: Responder duty status, dispatch orders, police blotter, hydrants, and colleague directory APIs.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { requestJson } from '@/Endpoints/apiClient';
import { KATIPUNAN_BASE_COORDS } from '@/Libs/Domain/mapAccuracy';
import type {
  CreateBlotterPayload,
  DispatchRequestDirection,
  DispatchRequestRecord,
  DutyStatus,
  DutyUnit,
  PoliceBlotterSummaryItem
} from '@/Types/contracts';

export type { CreateBlotterPayload };
export type PoliceBlotterEntry = PoliceBlotterSummaryItem;

export interface HydrantFixture {
  id: string;
  fixtureCode: string;
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  flowRateGpm: number;
  flowClass: string;
  isActive: boolean;
}

export interface ColleagueResponderItem {
  id: string;
  fullName: string;
  displayName: string;
  email: string;
  unit: string;
  rankOrTitle: string;
  employeeOrResidentId: string;
}

export interface CreateDispatchRequestPayload {
  requestCode?: string;
  direction?: DispatchRequestDirection;
  targetUnit?: string;
  originUnit?: string;
  title: string;
  description?: string;
  severity?: string;
  status?: string;
  locationLabel?: string;
  latitude: number;
  longitude: number;
  requestedByName?: string;
  incidentId?: string;
  category?: string;
  evidenceUrl?: string;
  allocatedUnitId?: string | null;
}

export const getDutyRoster = (agency?: string): Promise<DutyUnit[]> =>
  requestJson<DutyUnit[]>(
    `/api/responder-ops/roster${agency ? `?agency=${encodeURIComponent(agency)}` : ''}`,
    { method: 'GET' }
  );

export const updateDutyStatus = (
  status: DutyStatus,
  unitId?: string,
  unitCode?: string
): Promise<{ message: string; data?: DutyUnit }> =>
  requestJson<{ message: string; data?: DutyUnit }>('/api/responder-ops/duty-status', {
    method: 'PUT',
    body: JSON.stringify({ status, unitId, unitCode })
  });

export const updateUnitDutyStatus = (
  unitId: string,
  status: DutyStatus
): Promise<{ message: string }> =>
  requestJson<{ message: string }>(
    `/api/responder-ops/units/${encodeURIComponent(unitId)}/status`,
    {
      method: 'PUT',
      body: JSON.stringify({ status })
    }
  );

export const filePoliceBlotter = (
  payload: CreateBlotterPayload
): Promise<{ message: string; data: PoliceBlotterEntry }> =>
  requestJson<{ message: string; data: PoliceBlotterEntry }>('/api/responder-ops/blotter', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

export const getPoliceBlotters = (reportId?: string): Promise<PoliceBlotterEntry[]> =>
  requestJson<PoliceBlotterEntry[]>(
    `/api/responder-ops/blotter${reportId ? `?reportId=${encodeURIComponent(reportId)}` : ''}`,
    { method: 'GET' }
  );

export const getNearbyHydrants = (): Promise<HydrantFixture[]> =>
  requestJson<HydrantFixture[]>('/api/responder-ops/hydrants', { method: 'GET' });

export const getUnitColleagues = (
  query?: string,
  agency?: string
): Promise<ColleagueResponderItem[]> => {
  const params: string[] = [];
  if (query && query.trim()) params.push(`q=${encodeURIComponent(query.trim())}`);
  if (agency && agency.trim()) params.push(`agency=${encodeURIComponent(agency.trim())}`);
  const qs = params.length > 0 ? `?${params.join('&')}` : '';
  return requestJson<ColleagueResponderItem[]>(`/api/responder-ops/colleagues${qs}`, {
    method: 'GET'
  });
};

export const getDispatchRequests = (): Promise<DispatchRequestRecord[]> =>
  requestJson<DispatchRequestRecord[]>('/api/dispatch-requests', { method: 'GET' });

export interface CreateMedicDispatchRequestPayload {
  incidentId?: string;
  incidentCode?: string;
  incidentTitle: string;
  category?: string;
  severity?: string;
  location: string;
  latitude?: number;
  longitude?: number;
  responderName?: string;
  targetUnit?: string;
  originUnit?: string;
  direction?: DispatchRequestDirection;
  status?: string;
  notes?: string;
  allocatedUnitId?: string | null;
}

export const createDispatchRequest = (
  payload: CreateDispatchRequestPayload
): Promise<DispatchRequestRecord> =>
  requestJson<DispatchRequestRecord>('/api/dispatch-requests', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

export const createMedicDispatchRequest = (
  payload: CreateMedicDispatchRequestPayload
): Promise<DispatchRequestRecord> =>
  createDispatchRequest({
    requestCode: payload.incidentCode,
    direction: payload.direction ?? 'MEDIC_REQUEST',
    targetUnit: payload.targetUnit ?? 'LDRRMO',
    originUnit: payload.originUnit ?? 'RHU',
    title: payload.incidentTitle,
    description: payload.notes,
    severity: payload.severity ?? 'High',
    status: payload.status,
    locationLabel: payload.location,
    latitude: payload.latitude ?? KATIPUNAN_BASE_COORDS.latitude,
    longitude: payload.longitude ?? KATIPUNAN_BASE_COORDS.longitude,
    requestedByName: payload.responderName,
    incidentId: payload.incidentId,
    category: payload.category,
    allocatedUnitId: payload.allocatedUnitId
  });

export interface RespondToAdminDeployOrderOptions {
  notes?: string;
  respondedByName?: string;
  declineReason?: string;
  isAutoDeclined?: boolean;
}

export const updateDispatchRequestStatus = (
  idOrCode: string,
  status: string,
  notes?: string,
  respondedByName?: string,
  declineReason?: string,
  isAutoDeclined?: boolean
): Promise<DispatchRequestRecord> => {
  const payload: {
    status: string;
    notes?: string;
    respondedByName?: string;
    declineReason?: string;
    isAutoDeclined?: boolean;
  } = { status };

  if (notes !== undefined) payload.notes = notes;
  if (respondedByName !== undefined) payload.respondedByName = respondedByName;
  if (declineReason !== undefined) payload.declineReason = declineReason;
  if (isAutoDeclined !== undefined) payload.isAutoDeclined = isAutoDeclined;

  return requestJson<DispatchRequestRecord>(
    `/api/dispatch-requests/${encodeURIComponent(idOrCode)}/status`,
    {
      method: 'PUT',
      body: JSON.stringify(payload)
    }
  );
};

export const respondToAdminDeployOrder = (
  idOrCode: string,
  decision: 'ACCEPT' | 'DECLINE',
  options?: RespondToAdminDeployOrderOptions | string,
  isAutoDeclined?: boolean
): Promise<DispatchRequestRecord> => {
  const status = decision === 'ACCEPT' ? 'DEPLOY' : 'DECLINED';
  const resolvedOptions: RespondToAdminDeployOrderOptions =
    typeof options === 'string'
      ? { declineReason: options, isAutoDeclined }
      : options ?? {};
  const trimmedDeclineReason = resolvedOptions.declineReason?.trim() || undefined;
  const notes =
    resolvedOptions.notes ??
    (decision === 'ACCEPT'
      ? 'Responder ACCEPTED Admin deployment order from mobile unit.'
      : trimmedDeclineReason ?? 'Responder DECLINED Admin deployment order from mobile unit.');

  return updateDispatchRequestStatus(
    idOrCode,
    status,
    notes,
    resolvedOptions.respondedByName,
    decision === 'DECLINE' ? trimmedDeclineReason : undefined,
    decision === 'DECLINE' ? Boolean(resolvedOptions.isAutoDeclined) : undefined
  );
};
