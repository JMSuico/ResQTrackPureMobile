// [Layer: Mobile/Hooks]
// Responsibility: Decouples responder modal UI components from direct @/Endpoints/* and feature endpoint imports.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { useCallback } from 'react';
import {
  submitClosureEvidence,
  type SubmitClosureEvidencePayload,
} from '@/Endpoints/reportsApi';
import {
  filePoliceBlotter,
  getUnitColleagues,
} from '@/Features/Responder/Endpoints/responderOpsApi';
import type { CreateBlotterPayload } from '@/Types/contracts';

export interface ResponderColleagueItem {
  id: string;
  fullName: string;
  displayName?: string;
  unit: string;
  rankOrTitle?: string;
}

export interface ClosureResultSummary {
  reportStatus: string;
  approvalMode: string;
  verdict: string;
  aiReasoning: string;
}

export interface FiledBlotterResult {
  id: string;
  blotterNumber: string;
  cryptographicSeal: string;
  incidentClassification: string;
  complainantName: string;
  incidentLocation: string;
  createdAt: string;
}

export const useResponderActions = () => {
  const loadUnitColleagues = useCallback(
    async (scope?: string): Promise<ResponderColleagueItem[]> => {
      const list = await getUnitColleagues(undefined, scope);
      return Array.isArray(list)
        ? list.map((c) => ({
            id: c.id,
            fullName: c.fullName,
            displayName: c.displayName,
            unit: c.unit,
            rankOrTitle: c.rankOrTitle,
          }))
        : [];
    },
    []
  );

  const submitClosureEvidenceAction = useCallback(
    async (
      reportId: string,
      payload: SubmitClosureEvidencePayload
    ): Promise<ClosureResultSummary> => {
      const res = await submitClosureEvidence(reportId, payload);
      return {
        reportStatus: res.reportStatus || 'InProgress',
        approvalMode: res.approvalMode || 'AWAITING_ADMIN_MANUAL_APPROVAL',
        verdict: res.verdict || 'InProgress',
        aiReasoning:
          res.aiReasoning || res.message || 'Submitted for LDRRMO Admin manual review.',
      };
    },
    []
  );

  const filePoliceBlotterAction = useCallback(
    async (payload: CreateBlotterPayload): Promise<FiledBlotterResult> => {
      const res = await filePoliceBlotter(payload);
      const entry = res.data;
      return {
        id: entry.id,
        blotterNumber: entry.blotterNumber,
        cryptographicSeal: entry.cryptographicSeal,
        incidentClassification: entry.incidentClassification,
        complainantName: entry.complainantName,
        incidentLocation: entry.incidentLocation,
        createdAt: entry.createdAt,
      };
    },
    []
  );

  return {
    loadUnitColleagues,
    submitClosureEvidenceAction,
    filePoliceBlotterAction,
  };
};
