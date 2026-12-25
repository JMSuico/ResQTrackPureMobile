// [Layer: Mobile/SharedDomain]
// Responsibility: Deterministic 4-stage incident status progression mapper and native Tactical Crimson Clay color tokens.
// Strictly 100% arrow functions (=>), ZERO 'any', ZERO emojis.

import { COLORS } from '@/LayoutStyles/tokens';

export type NormalizedReportStatus =
  | 'Submitted'
  | 'Verified'
  | 'Dispatched'
  | 'Working Progress'
  | 'Done'
  | 'Rejected';

export type ReportStageIndex = -1 | 0 | 1 | 2 | 3;

export interface ReportStatusProgressionInput {
  status?: string | null;
  verifiedAt?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
  allocatedUnitCode?: string | null;
  aiAutoApproved?: boolean | null;
  aiVerificationStatus?: string | null;
  roboflowPrediction?: string | null;
  claudeModelUsed?: string | null;
}

export interface ReportStatusProgression {
  normalizedStatus: NormalizedReportStatus;
  pillLabel: string;
  currentStage: ReportStageIndex;
  stageTitle: string;
  stageSubtext: string;
  badgeBgColor: string;
  badgeTextColor: string;
  badgeBorderColor: string;
  dotColor: string;
  progressColor: string;
  progressPercent: number;
  isActiveProcess: boolean;
  isDispatched: boolean;
  isWorkingProgress: boolean;
}

export const REPORT_STAGE_LABELS = [
  'Submitted',
  'Approved (AI / Manual)',
  'Dispatched / Working Progress',
  'Mark as Done'
] as const;

const WORKING_PROGRESS_STATUSES = new Set<string>([
  'RESPONDED',
  'WORKING_PROGRESS',
  'WORKINGPROGRESS',
  'IN_PROGRESS',
  'INPROGRESS'
]);

const DISPATCHED_STATUSES = new Set<string>([
  'ALLOCATED',
  'ENROUTE',
  'EN_ROUTE',
  'ONSCENE',
  'ON_SCENE',
  'DISPATCHED'
]);

const DONE_STATUSES = new Set<string>(['RESOLVED', 'CLOSED']);

export const getReportStatusProgression = (
  report: ReportStatusProgressionInput
): ReportStatusProgression => {
  const raw = (report.status || 'REPORTED')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

  if (raw === 'REJECTED') {
    return {
      normalizedStatus: 'Rejected',
      pillLabel: 'Rejected',
      currentStage: -1,
      stageTitle: 'Rejected',
      stageSubtext: 'Rejected during verification',
      badgeBgColor: COLORS.primaryContainer,
      badgeTextColor: COLORS.ivoryCard,
      badgeBorderColor: COLORS.primaryContainer,
      dotColor: COLORS.ivoryCard,
      progressColor: COLORS.primaryContainer,
      progressPercent: 0,
      isActiveProcess: false,
      isDispatched: false,
      isWorkingProgress: false
    };
  }

  if (
    DONE_STATUSES.has(raw) ||
    Boolean(report.resolvedAt) ||
    Boolean(report.closedAt)
  ) {
    return {
      normalizedStatus: 'Done',
      pillLabel: 'Mark as Done',
      currentStage: 3,
      stageTitle: 'Mark as Done',
      stageSubtext: 'Completed & verified closed',
      badgeBgColor: COLORS.lightSuccessBg,
      badgeTextColor: '#14532D',
      badgeBorderColor: '#22C55E',
      dotColor: '#16A34A',
      progressColor: '#16A34A',
      progressPercent: 100,
      isActiveProcess: false,
      isDispatched: false,
      isWorkingProgress: false
    };
  }

  if (WORKING_PROGRESS_STATUSES.has(raw)) {
    const isResponded = raw === 'RESPONDED';
    return {
      normalizedStatus: 'Working Progress',
      pillLabel: isResponded ? 'Responded · Working' : 'Working Progress',
      currentStage: 2,
      stageTitle: 'Dispatched / Working Progress',
      stageSubtext: isResponded
        ? 'Responder on site - working in progress'
        : 'Working Progress - active field response',
      badgeBgColor: COLORS.lightIndigoBg,
      badgeTextColor: COLORS.lightIndigoInk,
      badgeBorderColor: COLORS.lightIndigoBorder,
      dotColor: '#4F46E5',
      progressColor: '#4F46E5',
      progressPercent: 85,
      isActiveProcess: true,
      isDispatched: false,
      isWorkingProgress: true
    };
  }

  if (DISPATCHED_STATUSES.has(raw) || Boolean(report.allocatedUnitCode)) {
    return {
      normalizedStatus: 'Dispatched',
      pillLabel: 'Dispatched',
      currentStage: 2,
      stageTitle: 'Dispatched / Working Progress',
      stageSubtext: 'Dispatched - response unit en route',
      badgeBgColor: COLORS.lightSkyBg,
      badgeTextColor: COLORS.lightSkyInk,
      badgeBorderColor: COLORS.lightSkyBorder,
      dotColor: '#0284C7',
      progressColor: '#0284C7',
      progressPercent: 75,
      isActiveProcess: true,
      isDispatched: true,
      isWorkingProgress: false
    };
  }

  if (
    raw === 'VERIFIED' ||
    Boolean(report.verifiedAt) ||
    Boolean(report.aiAutoApproved)
  ) {
    const isAiApproved =
      Boolean(report.aiAutoApproved) ||
      report.aiVerificationStatus === 'AI_AUTO_APPROVED';
    return {
      normalizedStatus: 'Verified',
      pillLabel: isAiApproved ? 'AI Auto-Approved' : 'Manual Approved',
      currentStage: 1,
      stageTitle: 'Approved (AI / Manual)',
      stageSubtext: isAiApproved
        ? 'AI Auto-Approved - awaiting unit dispatch'
        : 'Manual Approved - awaiting unit dispatch',
      badgeBgColor: '#D1FAE5',
      badgeTextColor: '#064E3B',
      badgeBorderColor: '#34D399',
      dotColor: '#059669',
      progressColor: '#059669',
      progressPercent: 50,
      isActiveProcess: true,
      isDispatched: false,
      isWorkingProgress: false
    };
  }

  const hasAiSignals = Boolean(
    report.roboflowPrediction || report.claudeModelUsed
  );
  return {
    normalizedStatus: 'Submitted',
    pillLabel: hasAiSignals ? 'AI Reviewing' : 'Awaiting Triage',
    currentStage: 0,
    stageTitle: 'Submitted',
    stageSubtext: hasAiSignals
      ? 'AI triage & verification in progress'
      : 'Awaiting AI / officer triage',
    badgeBgColor: COLORS.lightAmberBg,
    badgeTextColor: COLORS.lightAmberInk,
    badgeBorderColor: '#FBBF24',
    dotColor: '#D97706',
    progressColor: '#D97706',
    progressPercent: 25,
    isActiveProcess: true,
    isDispatched: false,
    isWorkingProgress: false
  };
};

export type SharedStatusPillTone = 'neutral' | 'info' | 'warning' | 'danger' | 'success';

const TERMINAL_REPORT_STATUS_SET = new Set<string>([
  'resolved',
  'closed',
  'completed',
  'done',
  'rejected',
  'declined',
]);

export const isTerminalReportRecord = (input: {
  status?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
}): boolean => {
  const norm = (input.status || '').trim().toLowerCase();
  return (
    TERMINAL_REPORT_STATUS_SET.has(norm) ||
    Boolean(input.resolvedAt || input.closedAt)
  );
};

export const resolveIncidentSeverityTone = (
  severity?: string | null
): SharedStatusPillTone => {
  const sev = (severity || '').trim().toLowerCase();
  if (sev === 'critical') return 'danger';
  if (sev === 'high') return 'warning';
  if (sev === 'low') return 'success';
  return 'info';
};

export const resolveNormalizedStatusTone = (
  normalizedStatus: NormalizedReportStatus | string
): SharedStatusPillTone => {
  if (normalizedStatus === 'Done' || normalizedStatus === 'Verified') return 'success';
  if (normalizedStatus === 'Rejected') return 'danger';
  if (normalizedStatus === 'Dispatched' || normalizedStatus === 'Working Progress') return 'info';
  return 'warning';
};
