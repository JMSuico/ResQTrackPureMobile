// [Layer: Mobile/Api]
// Responsibility: Responder duty status, dispatch orders, police blotter, hydrants, and colleague directory APIs.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { requestJson } from '@/api/apiClient';
import type {
  CreateBlotterPayload,
  DispatchRequestDirection,
  DispatchRequestRecord,
  DutyStatus,
  DutyUnit
} from '@/types/contracts';

export type { CreateBlotterPayload };

export interface PoliceBlotterEntry {
  id: string;
  blotterNumber: string;
  reportId?: string | null;
  incidentClassification: string;
  complainantName: string;
  complainantContact?: string | null;
  complainantAddress?: string | null;
  suspectName?: string | null;
  suspectDescription?: string | null;
  witnesses?: string | null;
  narrativeStatement: string;
  incidentLocation: string;
  incidentDateTime: string;
  investigatingOfficerName: string;
  investigatingOfficerBadge: string;
  station: string;
  cryptographicSeal: string;
  createdAt: string;
  isSuspectEscaping?: boolean;
}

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
    latitude: payload.latitude ?? 8.5147,
    longitude: payload.longitude ?? 123.2842,
    requestedByName: payload.responderName,
    incidentId: payload.incidentId,
    category: payload.category,
    allocatedUnitId: payload.allocatedUnitId
  });

export const updateDispatchRequestStatus = (
  idOrCode: string,
  status: string,
  notes?: string,
  respondedByName?: string
): Promise<DispatchRequestRecord> =>
  requestJson<DispatchRequestRecord>(
    `/api/dispatch-requests/${encodeURIComponent(idOrCode)}/status`,
    {
      method: 'PUT',
      body: JSON.stringify({ status, notes, respondedByName })
    }
  );

export const respondToAdminDeployOrder = (
  idOrCode: string,
  decision: 'ACCEPT' | 'DECLINE'
): Promise<DispatchRequestRecord> => {
  const status = decision === 'ACCEPT' ? 'DEPLOY' : 'DECLINED';
  const notes =
    decision === 'ACCEPT'
      ? 'Responder ACCEPTED Admin deployment order from mobile unit.'
      : 'Responder DECLINED Admin deployment order from mobile unit.';
  return updateDispatchRequestStatus(idOrCode, status, notes);
};
