// [Layer: Mobile/Api]
// Responsibility: Authentication, biometric login, registration, and session lifecycle API calls.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { requestJson } from '@/Endpoints/apiClient';
import type {
  BiometricLoginPayload,
  LoginPayload,
  LoginResponse,
  RegisterPayload,
  SessionResponse
} from '@/Types/contracts';

export interface RegisterResponse {
  message: string;
  userId?: string;
  email?: string;
  displayName?: string;
  fullName?: string;
  role?: string;
  unit?: string;
  status: string;
  faceVerified: boolean;
  identityVerificationStatus?: string;
  facialVerificationStatus?: string;
  verificationStatus?: string;
  autoApprovedByAi?: boolean;
  autoApprovalReason?: string | null;
  biometricTrainingStatus?: string | null;
  biometricTrainingReadyTargetUtc?: string | null;
  trainedFrameCount?: number;
}

export interface BiometricTrainingStatusResponse {
  email?: string;
  exists?: boolean;
  found?: boolean;
  hasBiometricEnrollment?: boolean;
  biometricTrainingStatus?: string;
  trainingStatus?: string;
  isReady?: boolean;
  ready?: boolean;
  remainingSeconds?: number;
  remainingMinutes?: number;
  biometricTrainingReadyTargetUtc?: string | null;
  readyTargetUtc?: string | null;
  completedAtUtc?: string | null;
  trainedFrameCount?: number;
  message?: string;
}

export interface VerificationProvidersResponse {
  activeIdentityProvider: string;
  activeIdentityMode: string;
  activeFacialProvider: string;
  activeFacialMode: string;
}

export const login = (payload: Omit<LoginPayload, 'portalOrigin'>): Promise<LoginResponse> =>
  requestJson<LoginResponse>('/api/login', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({
      ...payload,
      portalOrigin: 'Mobile'
    })
  });

export const biometricLogin = (
  payload: Omit<BiometricLoginPayload, 'portalOrigin'>
): Promise<LoginResponse> =>
  requestJson<LoginResponse>('/api/biometric-login', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({
      ...payload,
      portalOrigin: 'Mobile'
    })
  });

export const register = (payload: RegisterPayload): Promise<RegisterResponse> =>
  requestJson<RegisterResponse>('/api/register', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify(payload)
  });

export const getSession = (): Promise<SessionResponse> =>
  requestJson<SessionResponse>('/api/session', {
    method: 'GET'
  });

export const logout = (): Promise<{ message: string }> =>
  requestJson<{ message: string }>('/api/logout', {
    method: 'POST'
  });

export const getBiometricTrainingStatus = (
  email: string
): Promise<BiometricTrainingStatusResponse> =>
  requestJson<BiometricTrainingStatusResponse>(
    `/api/identity/biometrics/training-status?email=${encodeURIComponent(email.trim().toLowerCase())}`,
    {
      method: 'GET',
      skipAuth: true
    }
  );

export const getVerificationProviders = (): Promise<VerificationProvidersResponse> =>
  requestJson<VerificationProvidersResponse>('/api/auth/verification-providers', {
    method: 'GET',
    skipAuth: true
  });
