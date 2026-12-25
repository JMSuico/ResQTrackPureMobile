// [Layer: Mobile/Api]
// Responsibility: Mobile BFF bootstrap, push device registration/deactivation, and self-service profile APIs.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { requestJson } from '@/Endpoints/apiClient';
import type { MobileBootstrapResponse, OwnProfileDto } from '@/Types/contracts';

export interface RegisterMobileDevicePayload {
  token: string;
  platform: 'android' | 'ios';
  appVersion: string;
}

export interface RegisterMobileDeviceResponse {
  registered: boolean;
  platform: string;
  registeredAtUtc: string;
}

export interface UpdateOwnProfilePayload {
  fullName?: string;
  displayName?: string;
  phoneNumber?: string;
  departmentOrBarangay?: string;
  barangay?: string;
  streetOrPurok?: string;
  cityOrMunicipality?: string;
  province?: string;
  rankOrTitle?: string;
  bloodType?: string;
  allergies?: string;
  medicalConditions?: string;
  isOrganDonor?: boolean;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  secondaryContactName?: string;
  secondaryContactPhone?: string;
  avatarDataUrl?: string | null;
  clearAvatar?: boolean;
}

export const getMobileBootstrap = (): Promise<MobileBootstrapResponse> =>
  requestJson<MobileBootstrapResponse>('/api/mobile/bootstrap', {
    method: 'GET'
  });

export const registerMobileDevice = (
  payload: RegisterMobileDevicePayload
): Promise<RegisterMobileDeviceResponse> =>
  requestJson<RegisterMobileDeviceResponse>('/api/mobile/devices/register', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

export const deactivateMobileDevice = (
  token: string
): Promise<{ deactivated: boolean; message: string }> =>
  requestJson<{ deactivated: boolean; message: string }>(
    `/api/mobile/devices?token=${encodeURIComponent(token)}`,
    {
      method: 'DELETE'
    }
  );

export const getOwnProfile = (): Promise<OwnProfileDto> =>
  requestJson<OwnProfileDto>('/api/profile', {
    method: 'GET'
  });

export const updateOwnProfile = (
  payload: UpdateOwnProfilePayload
): Promise<{ message: string; user?: OwnProfileDto }> =>
  requestJson<{ message: string; user?: OwnProfileDto }>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
