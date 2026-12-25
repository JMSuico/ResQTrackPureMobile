// [Layer: Mobile/Types]
// Strict TypeScript contracts mirroring ResQ Backend DTOs and Enums (Zero any).

export type UserRole = 'LDRRMO_Admin' | 'Responder' | 'Civilian';
export type ResponderUnitType = 'None' | 'LDRRMO' | 'RHU' | 'FIRE' | 'PNP' | 'Security';
export type AccountStatus = 'Pending' | 'Verified' | 'Suspended';
export type IncidentCategory = 'VehicularAccident' | 'MedicalEmergency' | 'StructuralFire' | 'CrimeOrSecurity';
export type IncidentSeverity = 'Low' | 'Medium' | 'High' | 'Critical';
export type ReportStatus =
  | 'Reported'
  | 'Verified'
  | 'Allocated'
  | 'EnRoute'
  | 'OnScene'
  | 'Resolved'
  | 'Rejected'
  | 'Responded'
  | 'Closed'
  | 'InProgress';
export type DutyStatus = 'OnDuty' | 'Dispatched' | 'Standby' | 'OffDuty';
export type ResponderVisibilityScope =
  | 'UnassignedOrAdminOnly'
  | 'MedicOnly'
  | 'FireOnly'
  | 'FireAndMedic'
  | 'PnpOnly'
  | 'PnpAndMedic'
  | 'FireAndPnp'
  | 'AllResponders';
export type DispatchRequestDirection = 'MEDIC_REQUEST' | 'ADMIN_ORDER';
export type DispatchRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'DEPLOY'
  | 'TO BE DEPLOYED'
  | 'ACCEPTED'
  | 'DISPATCHED'
  | 'RESPONDED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'CLOSED';

export interface SessionResponse {
  userId: string;
  fullName: string;
  email: string;
  employeeOrResidentId: string;
  role: UserRole;
  unit: ResponderUnitType;
  status: AccountStatus;
  faceVerified: boolean;
  departmentOrBarangay?: string | null;
  rankOrTitle?: string | null;
  targetDashboardUrl: string;
  displayName?: string;
  identityVerificationStatus?: string;
  facialVerificationStatus?: string;
}

export interface MobileSessionDto {
  userId: string;
  fullName: string;
  email: string;
  employeeOrResidentId: string;
  role: UserRole;
  unit: ResponderUnitType;
  status: AccountStatus;
  faceVerified: boolean;
  departmentOrBarangay?: string | null;
  rankOrTitle?: string | null;
  displayName?: string;
  identityVerificationStatus?: string;
  facialVerificationStatus?: string;
  validationVerdict?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  portalOrigin: 'Mobile';
}

export interface LoginResponse {
  token: string;
  session: SessionResponse;
  redirectUrl: string;
}

export interface BiometricLoginPayload {
  email?: string;
  portalOrigin: 'Mobile';
  livenessScore: number;
  liveCaptureBase64?: string;
  liveCaptureFramesBase64?: string[];
  liveDescriptorVector?: number[];
  liveGeometricSignatureJson?: string;
}

export interface OcrExtractResponse {
  success: boolean;
  errorCode?: string | null;
  message?: string | null;
  idVerificationToken?: string | null;
  verificationStatus?: string | null;
  requiresPendingManualReview?: boolean;
  fullName?: string | null;
  firstName?: string | null;
  middleName?: string | null;
  surname?: string | null;
  suffix?: string | null;
  dateOfBirth?: string | null;
  sex?: string | null;
  address?: string | null;
  province?: string | null;
  cityOrMunicipality?: string | null;
  barangay?: string | null;
  streetOrPurok?: string | null;
  governmentIdNumber?: string | null;
  weight?: string | null;
  height?: string | null;
  bloodType?: string | null;
  confidenceScore?: number | null;
}

export interface FacialGeometryAnalysisResponse {
  success: boolean;
  isLiveHuman?: boolean;
  isFaceMatchedToId?: boolean;
  faceToIdMatchScore?: number;
  facialVerificationToken?: string | null;
  errorCode?: string | null;
  message?: string | null;
  requiresPendingManualReview?: boolean;
}

export interface RegisterPayload {
  email: string;
  password: string;
  confirmPassword: string;
  fullName: string;
  firstName?: string;
  middleName?: string;
  surname?: string;
  suffix?: string;
  phoneNumber?: string;
  employeeOrResidentId?: string;
  validIdType: string;
  governmentIdType: string;
  governmentIdNumber?: string;
  role: 'Civilian' | 'Responder';
  unit: ResponderUnitType;
  departmentOrBarangay?: string;
  rankOrTitle?: string;
  dateOfBirth?: string;
  sex?: string;
  province?: string;
  cityOrMunicipality?: string;
  barangay?: string;
  streetOrPurok?: string;
  idCaptureDataUrl: string;
  idBackCaptureDataUrl: string;
  faceCaptureDataUrl: string;
  poseFramesJson?: string;
  consentAccepted: boolean;
  consentNoticeVersion: string;
  idVerificationToken?: string;
  facialVerificationToken?: string;
}

export interface DispatchedUnitSummary {
  unitId: string;
  unitCode: string;
  unitName: string;
  agency: ResponderUnitType;
  unitStatus: DutyStatus;
  dispatchRequestId?: string | null;
  dispatchRequestCode?: string | null;
  dispatchStatus: string;
  isPrimary: boolean;
}

export interface PoliceBlotterSummaryItem {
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

export interface ReportItem {
  id: string;
  referenceCode: string;
  reporterId: string;
  reporterName: string;
  reporterRole: UserRole;
  reporterContactNumber?: string | null;
  title: string;
  note: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  status: ReportStatus;
  latitude: number;
  longitude: number;
  currentLatitude?: number | null;
  currentLongitude?: number | null;
  lastBeaconAt?: string | null;
  beaconCount: number;
  locationLabel: string;
  imageCapturePath?: string | null;
  imageUrl?: string | null;
  submittedIpAddress?: string | null;
  aiAutoApproved?: boolean;
  aiVerificationStatus?: string | null;
  taggedColleagues?: string[] | null;
  gpsAccuracyMeters?: number | null;
  isHardwareGeolocated: boolean;
  isBlurry: boolean;
  requiresManualVerification: boolean;
  recommendedAgencyUnit?: string | null;
  allocatedUnitId?: string | null;
  allocatedUnitCode?: string | null;
  createdAt: string;
  verifiedAt?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
  closureSummary?: string | null;
  closureApprovalMode?: string | null;
  responderNotes?: string;
  closureNotes?: string;
  approvedBy?: string;
  feedbackRating?: number | null;
  roboflowPrediction?: string | null;
  roboflowConfidence?: number | null;
  claudeIncidentCategory?: string | null;
  claudeSituationSummary?: string | null;
  claudeVisibleHazards?: string | null;
  pointerIconType?: string | null;
  visibilityScope?: ResponderVisibilityScope;
  dispatchedUnits?: DispatchedUnitSummary[];
  policeBlotters?: PoliceBlotterSummaryItem[];
}

export interface AnalyzeIncidentImageResponse {
  roboflowModelId?: string | null;
  roboflowPrediction?: string | null;
  roboflowConfidence?: number | null;
  roboflowNeedsReview?: boolean;
  roboflowAuthTransport?: string | null;
  claudeModelUsed?: string | null;
  claudeRanOnline?: boolean;
  isGenuineIncident: boolean;
  autoApproveEligible?: boolean;
  aiVerificationStatus?: string | null;
  detectedCategory: string;
  recommendedSeverity: string;
  recommendedAgencyUnit: string;
  recommendedAgencies?: string[];
  situationDescription: string;
  visibleHazards: string;
  uncertaintyNotes?: string | null;
  verificationStatus?: string | null;
  pointerIconType: string;
  isBlurryImage: boolean;
  isNonIncidentRejection: boolean;
  nonIncidentReason?: string | null;
  confidence?: number;
  visibleLandmarks?: string | null;
  roadContext?: string | null;
  locationContextUsed?: string | null;
  roboflowOnline?: boolean | null;
  claudeOnline?: boolean | null;
  diagnosticReason?: string | null;
  requiresManualVerification?: boolean | null;
}

export interface CreateReportPayload {
  title: string;
  note: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  latitude: number;
  longitude: number;
  gpsAccuracyMeters?: number | null;
  isHardwareGeolocated: boolean;
  isBlurry: boolean;
  requiresManualVerification: boolean;
  locationLabel: string;
  imageDataUrl?: string | null;
  reporterContactNumber?: string | null;
  captureSource: 'LIVE_CAMERA';
  requestedResponderAgencies?: string[];
  visibilityScope?: string;
  recommendedAgency?: string;
  roboflowModelId?: string | null;
  roboflowPrediction?: string | null;
  roboflowConfidence?: number | null;
  roboflowNeedsReview?: boolean;
  claudeModelUsed?: string | null;
  claudeIncidentCategory?: string | null;
  claudeSituationSummary?: string | null;
  claudeVisibleHazards?: string | null;
  claudeUncertaintyNotes?: string | null;
  pointerIconType?: string | null;
  clientRequestId: string;
}

export interface DutyUnit {
  id: string;
  unitCode: string;
  unitName: string;
  agency: ResponderUnitType;
  commanderName: string;
  status: DutyStatus;
  baseLatitude: number;
  baseLongitude: number;
  contactHotline: string;
  activePersonnelCount: number;
  shiftSchedule: string;
  updatedAt: string;
}

export interface DispatchRequestRecord {
  id: string;
  requestCode: string;
  direction: DispatchRequestDirection;
  targetUnit: string;
  originUnit: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  locationLabel: string;
  latitude: number;
  longitude: number;
  requestedByName: string;
  respondedByName?: string | null;
  incidentId?: string | null;
  category?: string | null;
  allocatedUnitId?: string | null;
  declineReason?: string | null;
  declinedAtUtc?: string | null;
  isAutoDeclined?: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface AlertItem {
  id: string;
  referenceCode: string;
  title: string;
  message: string;
  severity: string;
  category: string;
  isRead: boolean;
  createdAt: string;
  locationLabel?: string;
}

export interface OwnProfileDto {
  id: string;
  email: string;
  fullName: string;
  displayName?: string;
  phoneNumber?: string | null;
  role: UserRole;
  unit: ResponderUnitType;
  status: AccountStatus;
  barangay?: string | null;
  streetOrPurok?: string | null;
  cityOrMunicipality?: string | null;
  province?: string | null;
  bloodType?: string | null;
  allergies?: string | null;
  medicalConditions?: string | null;
  isOrganDonor?: boolean;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelationship?: string | null;
  secondaryContactName?: string | null;
  secondaryContactPhone?: string | null;
  rankOrTitle?: string | null;
  employeeOrResidentId?: string | null;
  avatarCapturePath?: string | null;
  avatarUrl?: string | null;
  faceVerified?: boolean;
}

export interface MobileIncidentSummary {
  id: string;
  referenceCode: string;
  reporterId: string;
  reporterName: string;
  title: string;
  note: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  status: ReportStatus;
  latitude: number;
  longitude: number;
  currentLatitude?: number | null;
  currentLongitude?: number | null;
  lastBeaconAt?: string | null;
  beaconCount: number;
  locationLabel: string;
  imageUrl?: string | null;
  allocatedUnitCode?: string | null;
  createdAt: string;
}

export interface MobileDispatchSummary {
  id: string;
  requestCode: string;
  direction: DispatchRequestDirection;
  targetUnit: string;
  originUnit: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  locationLabel: string;
  latitude: number;
  longitude: number;
  requestedByName: string;
  respondedByName?: string | null;
  incidentId?: string | null;
  category?: string | null;
  allocatedUnitId?: string | null;
  declineReason?: string | null;
  declinedAtUtc?: string | null;
  isAutoDeclined?: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface MobileBootstrapResponse {
  session: MobileSessionDto;
  unreadAlertCount: number;
  activeDutyUnit: DutyUnit | null;
  activeReports: MobileIncidentSummary[];
  activeDispatchRequests: MobileDispatchSummary[];
  settings: Record<string, string>;
  serverTimestampUtc: string;
}

export interface CreateBlotterPayload {
  reportId?: string;
  incidentClassification: string;
  complainantName: string;
  complainantContact?: string;
  complainantAddress?: string;
  suspectName?: string;
  suspectDescription?: string;
  witnesses?: string;
  narrativeStatement: string;
  incidentLocation: string;
  incidentDateTime?: string;
  investigatingOfficerName?: string;
  investigatingOfficerBadge?: string;
  station?: string;
  isSuspectEscaping?: boolean;
}

export interface IncidentFixtureItem {
  id: string;
  fixtureCode: string;
  title: string;
  category: string;
  severity: IncidentSeverity | string;
  latitude: number;
  longitude: number;
  assignedUnitType: string;
  isActive: boolean;
  description: string;
}

export interface OutboxQueueItem {
  id: string;
  clientRequestId: string;
  kind: 'CREATE_REPORT' | 'CLOSURE_EVIDENCE' | 'BEACON';
  payloadJson: string;
  createdAtIso: string;
  attempts: number;
  lastError?: string | null;
}

export type CameraFovMode = 'WIDE_ANGLE' | 'STANDARD';

export type MessageChannelType = 'UnitChannel' | 'Direct' | 'IncidentThread' | 'CommandAll';

export interface ResponderMessageDto {
  id: string;
  channelType: MessageChannelType;
  channelKey: string;
  senderId: string;
  senderName: string;
  senderUnit: string;
  recipientUserId?: string | null;
  incidentId?: string | null;
  body: string;
  replyToMessageId?: string | null;
  taggedUserIds: string[];
  createdAtUtc: string;
  clientMessageId?: string | null;
}

export interface MessageChannelSummaryDto {
  channelKey: string;
  channelType: MessageChannelType;
  title: string;
  subtitle: string;
  unreadCount: number;
  lastMessagePreview?: string | null;
  lastMessageAtUtc?: string | null;
  participantUserId?: string | null;
  incidentId?: string | null;
}

export interface MessagePageResponseDto {
  channelKey: string;
  items: ResponderMessageDto[];
  hasMore: boolean;
  nextBeforeUtc?: string | null;
}

export interface SendResponderMessagePayload {
  channelKey: string;
  body: string;
  replyToMessageId?: string | null;
  taggedUserIds?: string[];
  clientMessageId?: string;
}
