// [Layer: Mobile/SharedDomain]
// Responsibility: Single source of truth for incident dispatch status normalization, active responder unit aggregation,
// agency summary badges, and already-dispatched checks across mobile maps and responder dispatch views.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import type {
  DispatchedUnitSummary,
  DispatchRequestRecord,
  ResponderUnitType
} from '@/types/contracts';

export interface DispatchCheckCandidate {
  readonly id: string;
  readonly referenceCode?: string | null;
  readonly status?: string | null;
  readonly allocatedUnitId?: string | null;
  readonly allocatedUnitCode?: string | null;
  readonly recommendedAgency?: string | null;
  readonly dispatchedUnits?: DispatchedUnitSummary[];
  readonly resolvedAt?: string | null;
  readonly closedAt?: string | null;
}

const TERMINAL_DISPATCH_STATUSES = new Set([
  'CANCELLED',
  'CANCELED',
  'DECLINED',
  'CLOSED'
]);

const ACTIVE_DISPATCH_RECORD_STATUSES = new Set([
  'TO BE DEPLOYED',
  'DEPLOY',
  'APPROVED',
  'ACCEPTED',
  'DISPATCHED',
  'RESPONDED'
]);

const ACTIVE_INCIDENT_DISPATCH_STATUSES = new Set([
  'allocated',
  'dispatched',
  'enroute',
  'en_route',
  'onscene',
  'on_scene',
  'responded'
]);

const CLOSED_OR_REJECTED_INCIDENT_STATUSES = new Set([
  'resolved',
  'closed',
  'completed',
  'done',
  'rejected',
  'declined'
]);

export const normalizeIncidentId = (id?: string | null): string =>
  (id || '').trim().replace(/^(my-report-|community-report-)/i, '');

export const isTerminalDispatchStatus = (status?: string | null): boolean =>
  TERMINAL_DISPATCH_STATUSES.has((status || '').trim().toUpperCase());

export const isActiveDispatchRecord = (req: DispatchRequestRecord): boolean => {
  const upper = (req.status || '').trim().toUpperCase();
  if (isTerminalDispatchStatus(upper)) return false;
  if (upper === 'PENDING' && req.direction !== 'ADMIN_ORDER') return false;
  return true;
};

export type NormalizedDispatchedAgency = 'RHU' | 'FIRE' | 'PNP' | 'UNIT';

export const resolveFieldAgencyFromText = (raw?: string | null): 'RHU' | 'FIRE' | 'PNP' | null => {
  const upper = (raw || '').trim().toUpperCase();
  if (!upper) return null;
  if (
    upper.includes('FIRE') ||
    upper.includes('BFP') ||
    upper.includes('HYDRANT') ||
    upper.includes('BLAZE')
  ) {
    return 'FIRE';
  }
  if (
    upper.includes('PNP') ||
    upper.includes('POLICE') ||
    upper.includes('PATROL') ||
    upper.includes('BLOTTER') ||
    upper.includes('CRIME') ||
    upper.includes('SECURITY')
  ) {
    return 'PNP';
  }
  if (
    upper.includes('RHU') ||
    upper.includes('MEDIC') ||
    upper.includes('MEDICAL') ||
    upper.includes('EMS') ||
    upper.includes('AMB') ||
    upper.includes('HOSPITAL') ||
    upper.includes('TRAUMA')
  ) {
    return 'RHU';
  }
  return null;
};

const resolveFieldAgencyCode = (raw?: string | null): 'RHU' | 'FIRE' | 'PNP' | null => {
  const upper = (raw || '').trim().toUpperCase();
  if (!upper) return null;
  if (upper.includes('LDRRMO') || upper.includes('ADMIN') || upper.includes('COMMAND')) {
    return null;
  }
  return resolveFieldAgencyFromText(upper);
};

export const classifyDispatchAgency = (req: DispatchRequestRecord): 'RHU' | 'FIRE' | 'PNP' => {
  const direct =
    resolveFieldAgencyFromText(req.targetUnit) ?? resolveFieldAgencyFromText(req.originUnit);
  if (direct) return direct;
  const fallbackText = `${req.allocatedUnitId || ''} ${req.category || ''} ${req.title || ''} ${req.description || ''}`;
  return resolveFieldAgencyFromText(fallbackText) ?? 'RHU';
};

export const isFieldResponderAgencyCode = (agency?: string | null): boolean =>
  resolveFieldAgencyCode(agency) !== null;

export const normalizeDispatchedAgency = (
  agency?: string | null,
  fallbackCode?: string | null
): NormalizedDispatchedAgency => {
  const fromAgency = resolveFieldAgencyCode(agency);
  if (fromAgency) return fromAgency;
  const fromCode = resolveFieldAgencyCode(fallbackCode);
  if (fromCode) return fromCode;
  return 'UNIT';
};

const toResponderUnitType = (agency: NormalizedDispatchedAgency): ResponderUnitType =>
  agency === 'UNIT' ? 'None' : agency;

export const computeActiveDispatchedUnits = (
  candidate: DispatchCheckCandidate,
  dispatchRequests: DispatchRequestRecord[]
): DispatchedUnitSummary[] => {
  const cleanId = normalizeIncidentId(candidate.id);
  const cleanRef = normalizeIncidentId(candidate.referenceCode);
  const byKey = new Map<string, DispatchedUnitSummary>();

  (candidate.dispatchedUnits || []).forEach((unit) => {
    if (isTerminalDispatchStatus(unit.dispatchStatus)) return;
    const key = (unit.unitId || unit.unitCode || '').trim().toUpperCase();
    if (!key) return;
    byKey.set(key, {
      ...unit,
      agency: toResponderUnitType(normalizeDispatchedAgency(unit.agency, unit.unitCode))
    });
  });

  dispatchRequests.forEach((req) => {
    const reqIncId = normalizeIncidentId(req.incidentId);
    const reqCodeId = normalizeIncidentId(req.requestCode);
    const matchesIncident =
      (Boolean(cleanId) && (reqIncId === cleanId || reqCodeId === cleanId)) ||
      (Boolean(cleanRef) && reqCodeId === cleanRef);
    if (!matchesIncident) return;

    const statusUpper = (req.status || '').trim().toUpperCase();
    if (isTerminalDispatchStatus(statusUpper)) return;
    const activeRecord =
      ACTIVE_DISPATCH_RECORD_STATUSES.has(statusUpper) ||
      statusUpper !== 'PENDING' ||
      req.direction === 'ADMIN_ORDER';
    if (!activeRecord) return;

    const unitId = (req.allocatedUnitId || req.targetUnit || req.id || '').trim();
    const unitCode = (req.targetUnit || req.respondedByName || unitId || 'UNIT').trim();
    const keyById = unitId.toUpperCase();
    const keyByCode = unitCode.toUpperCase();
    if (!keyById || byKey.has(keyById) || byKey.has(keyByCode)) return;

    byKey.set(keyById, {
      unitId,
      unitCode,
      unitName: req.respondedByName || req.requestedByName || unitCode,
      agency: toResponderUnitType(normalizeDispatchedAgency(undefined, unitCode)),
      unitStatus: 'Dispatched',
      dispatchRequestId: req.id,
      dispatchRequestCode: req.requestCode,
      dispatchStatus: req.status,
      isPrimary: byKey.size === 0
    });
  });

  if (byKey.size === 0 && (candidate.allocatedUnitId || candidate.allocatedUnitCode)) {
    const fallbackId = (candidate.allocatedUnitId || candidate.allocatedUnitCode || 'UNIT').trim();
    const fallbackCode = (candidate.allocatedUnitCode || fallbackId).trim();
    byKey.set(fallbackId.toUpperCase(), {
      unitId: fallbackId,
      unitCode: fallbackCode,
      unitName: fallbackCode,
      agency: toResponderUnitType(
        normalizeDispatchedAgency(candidate.recommendedAgency, fallbackCode)
      ),
      unitStatus: 'Dispatched',
      dispatchStatus: 'DEPLOY',
      isPrimary: true
    });
  }

  return Array.from(byKey.values());
};

export const isIncidentAlreadyDispatched = (
  candidate: DispatchCheckCandidate,
  dispatchRequests: DispatchRequestRecord[],
  precomputedUnits?: DispatchedUnitSummary[]
): boolean => {
  const statusNorm = (candidate.status || '').trim().toLowerCase();
  if (
    CLOSED_OR_REJECTED_INCIDENT_STATUSES.has(statusNorm) ||
    Boolean(candidate.resolvedAt) ||
    Boolean(candidate.closedAt)
  ) {
    return false;
  }
  const activeUnits =
    precomputedUnits ?? computeActiveDispatchedUnits(candidate, dispatchRequests);
  if (activeUnits.length > 0) return true;
  if (candidate.allocatedUnitId || candidate.allocatedUnitCode) return true;
  return ACTIVE_INCIDENT_DISPATCH_STATUSES.has(statusNorm);
};

export const summarizeDispatchedAgencies = (
  units: DispatchedUnitSummary[]
): Array<{ agency: string; count: number }> => {
  const counts = new Map<string, number>();
  units.forEach((u) => {
    const ag = normalizeDispatchedAgency(u.agency, u.unitCode);
    counts.set(ag, (counts.get(ag) || 0) + 1);
  });
  return Array.from(counts.entries()).map(([agency, count]) => ({ agency, count }));
};
