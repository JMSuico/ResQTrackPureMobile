// [Layer: Mobile/Api]
// Responsibility: Identity OCR extraction (multipart & base64), Philippine ID analysis, and 4-pose facial geometry verification APIs.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import * as FileSystem from 'expo-file-system/legacy';
import { requestFormData, requestJson } from '@/Endpoints/apiClient';
import type {
  FacialGeometryAnalysisResponse,
  OcrExtractResponse
} from '@/Types/contracts';

export interface MultipartImageFile {
  uri: string;
  name: string;
  type: string;
}

export interface ExtractOcrMultipartParams {
  frontImage: MultipartImageFile;
  backImage?: MultipartImageFile | null;
  idType: string;
  requireDualSide?: boolean;
  preferredProvider?: string;
}

export interface AiExtractPayload {
  imageDataUrl?: string;
  frontImageBase64?: string;
  backImageBase64?: string;
  hintType?: string;
  idType?: string;
  preferredProvider?: string;
}

export interface FacialGeometryAnalysisPayload {
  centerFrameBase64?: string;
  rightFrameBase64?: string;
  leftFrameBase64?: string;
  blinkFrameBase64?: string;
  centerFrameDataUrl?: string;
  rightFrameDataUrl?: string;
  leftFrameDataUrl?: string;
  blinkFrameDataUrl?: string;
  totalCachedFrames: number;
  samplingFps: number;
  blurVariance?: number;
  clientDescriptorVector?: number[];
  descriptorVector?: number[];
  geometricSignatureJson?: string;
  poseFramesJson?: string;
  frontIdImageBase64?: string;
  frontIdDataUrl?: string;
  idVerificationToken?: string;
}

export interface RoboflowDetectPayload {
  imageDataUrl?: string;
  imageBase64?: string;
  selectedIdType?: string;
  classes?: string;
}

export interface RoboflowPredictionItem {
  x: number;
  y: number;
  width: number;
  height: number;
  className: string;
  confidence: number;
  imageWidth?: number | null;
  imageHeight?: number | null;
}

export interface RoboflowDetectResponse {
  success: boolean;
  ranOnline: boolean;
  cacheHit: boolean;
  taskType: string;
  topClass?: string | null;
  topConfidence: number;
  canonicalIdType?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  predictions: RoboflowPredictionItem[];
}

export interface IdentityAiStatusResponse {
  claudeConfigured: boolean;
  geminiConfigured: boolean;
  openAiConfigured: boolean;
  azureConfigured: boolean;
  roboflowConfigured: boolean;
  hasAnyProvider: boolean;
  activeChain: string;
}

interface RawBackendOcrResponse {
  success?: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
  message?: string | null;
  idVerificationToken?: string | null;
  authenticityVerdict?: string | null;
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
  street?: string | null;
  streetOrPurok?: string | null;
  licenseNumber?: string | null;
  idNumber?: string | null;
  governmentIdNumber?: string | null;
  weight?: string | null;
  height?: string | null;
  bloodType?: string | null;
  confidence?: number | null;
  confidenceScore?: number | null;
}

interface RawBackendFacialGeometryResponse {
  isValidFaceGeometry?: boolean;
  isLiveHuman?: boolean;
  isFaceMatchedToId?: boolean;
  faceToIdSimilarity?: number;
  faceToIdMatchScore?: number;
  facialVerificationToken?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  message?: string | null;
  requiresPendingManualReview?: boolean;
}

const mapOcrResponse = (raw: RawBackendOcrResponse): OcrExtractResponse => ({
  success: Boolean(raw.success),
  errorCode: raw.errorCode ?? null,
  message: raw.message ?? raw.errorMessage ?? null,
  idVerificationToken: raw.idVerificationToken ?? null,
  verificationStatus: raw.authenticityVerdict ?? null,
  requiresPendingManualReview: Boolean(raw.requiresPendingManualReview),
  fullName: raw.fullName ?? null,
  firstName: raw.firstName ?? null,
  middleName: raw.middleName ?? null,
  surname: raw.surname ?? null,
  suffix: raw.suffix ?? null,
  dateOfBirth: raw.dateOfBirth ?? null,
  sex: raw.sex ?? null,
  address: raw.address ?? null,
  province: raw.province ?? null,
  cityOrMunicipality: raw.cityOrMunicipality ?? null,
  barangay: raw.barangay ?? null,
  streetOrPurok: raw.streetOrPurok ?? raw.street ?? null,
  governmentIdNumber: raw.governmentIdNumber ?? raw.idNumber ?? raw.licenseNumber ?? null,
  weight: raw.weight ?? null,
  height: raw.height ?? null,
  bloodType: raw.bloodType ?? null,
  confidenceScore: raw.confidenceScore ?? raw.confidence ?? null
});

const mapFacialGeometryResponse = (
  raw: RawBackendFacialGeometryResponse
): FacialGeometryAnalysisResponse => ({
  success: Boolean(raw.isValidFaceGeometry) && !raw.errorCode,
  isLiveHuman: raw.isLiveHuman,
  isFaceMatchedToId: raw.isFaceMatchedToId,
  faceToIdMatchScore: raw.faceToIdMatchScore ?? raw.faceToIdSimilarity,
  facialVerificationToken: raw.facialVerificationToken ?? null,
  errorCode: raw.errorCode ?? null,
  message: raw.message ?? raw.errorMessage ?? null,
  requiresPendingManualReview: raw.requiresPendingManualReview
});

export const getIdentityAiStatus = (): Promise<IdentityAiStatusResponse> =>
  requestJson<IdentityAiStatusResponse>('/api/identity/ai-status', {
    method: 'GET',
    skipAuth: true
  });

interface PreparedMultipartFile {
  file: MultipartImageFile;
  tempUri: string | null;
}

const DATA_IMAGE_URI_PATTERN = /^data:([^;,]+)?(?:;[^;,]+)*;base64,([\s\S]+)$/i;

const resolveExtensionFromMime = (mimeType: string): string => {
  const normalized = mimeType.trim().toLowerCase();
  if (normalized === 'image/png') return 'png';
  if (normalized === 'image/webp') return 'webp';
  return 'jpg';
};

const prepareMultipartImageFile = async (
  image: MultipartImageFile,
  slotLabel: string
): Promise<PreparedMultipartFile> => {
  const trimmedUri = image.uri.trim();
  if (trimmedUri.startsWith('file://') || trimmedUri.startsWith('content://')) {
    return {
      file: {
        uri: trimmedUri,
        name: image.name,
        type: image.type
      },
      tempUri: null
    };
  }

  if (trimmedUri.startsWith('data:')) {
    const match = DATA_IMAGE_URI_PATTERN.exec(trimmedUri);
    if (!match || !match[2]) {
      throw new Error(`Invalid base64 image data URI for ${slotLabel}.`);
    }

    const cacheDir = FileSystem.cacheDirectory;
    if (!cacheDir) {
      throw new Error('Temporary cache directory is unavailable for OCR image upload.');
    }

    const resolvedMime = (match[1] || image.type || 'image/jpeg').trim();
    const ext = resolveExtensionFromMime(resolvedMime);
    const normalizedDir = cacheDir.endsWith('/') ? cacheDir : `${cacheDir}/`;
    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const tempUri = `${normalizedDir}resq-ocr-${slotLabel}-${uniqueSuffix}.${ext}`;
    const base64Body = match[2].replace(/\s+/g, '');

    await FileSystem.writeAsStringAsync(tempUri, base64Body, {
      encoding: FileSystem.EncodingType.Base64
    });

    return {
      file: {
        uri: tempUri,
        name: image.name || `${slotLabel}.${ext}`,
        type: resolvedMime
      },
      tempUri
    };
  }

  return {
    file: {
      uri: trimmedUri,
      name: image.name,
      type: image.type
    },
    tempUri: null
  };
};

export const extractOcrMultipart = async (
  params: ExtractOcrMultipartParams
): Promise<OcrExtractResponse> => {
  const tempFilesToDelete: string[] = [];

  try {
    const preparedFront = await prepareMultipartImageFile(params.frontImage, 'front');
    if (preparedFront.tempUri) {
      tempFilesToDelete.push(preparedFront.tempUri);
    }

    const formData = new FormData();
    formData.append('frontImage', preparedFront.file as unknown as Blob);

    if (params.backImage) {
      const preparedBack = await prepareMultipartImageFile(params.backImage, 'back');
      if (preparedBack.tempUri) {
        tempFilesToDelete.push(preparedBack.tempUri);
      }
      formData.append('backImage', preparedBack.file as unknown as Blob);
    }

    formData.append('idType', params.idType);
    if (params.requireDualSide !== undefined) {
      formData.append('requireDualSide', params.requireDualSide ? 'true' : 'false');
    }
    if (params.preferredProvider) {
      formData.append('preferredProvider', params.preferredProvider);
    }

    const raw = await requestFormData<RawBackendOcrResponse>(
      '/api/identity/ocr/extract',
      formData,
      { skipAuth: true }
    );
    return mapOcrResponse(raw);
  } finally {
    await Promise.all(
      tempFilesToDelete.map((tempUri) =>
        FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => undefined)
      )
    );
  }
};

export const aiExtractIdentity = async (
  payload: AiExtractPayload
): Promise<OcrExtractResponse> => {
  const raw = await requestJson<RawBackendOcrResponse>('/api/identity/ai-extract', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify(payload)
  });
  return mapOcrResponse(raw);
};

export const analyzeFacialGeometry = async (
  payload: FacialGeometryAnalysisPayload
): Promise<FacialGeometryAnalysisResponse> => {
  const raw = await requestJson<RawBackendFacialGeometryResponse>(
    '/api/identity/biometrics/analyze-geometry',
    {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(payload)
    }
  );
  return mapFacialGeometryResponse(raw);
};

export const detectRoboflowFace = (
  payload: RoboflowDetectPayload
): Promise<RoboflowDetectResponse> =>
  requestJson<RoboflowDetectResponse>('/api/identity/roboflow/detect-face', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify(payload)
  });

export const detectRoboflowId = (
  payload: RoboflowDetectPayload
): Promise<RoboflowDetectResponse> =>
  requestJson<RoboflowDetectResponse>('/api/identity/roboflow/detect-id', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify(payload)
  });
