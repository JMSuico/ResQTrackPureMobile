// [Layer: Mobile/Services]
// Responsibility: Incident image downscaling, deterministic clarity/entropy estimation, and GPS/PlusCode watermark metadata.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { encodePlusCode, formatLocationPlusCode } from '@/Libs/Domain/plusCode';

const DEFAULT_INCIDENT_MAX_WIDTH = 1280;
const DEFAULT_INCIDENT_COMPRESS = 0.88;
const BLUR_BPP_THRESHOLD = 0.045;
const SHARP_BPP_REFERENCE = 0.2;
const BLUR_SCORE_THRESHOLD = 22;
const MIN_VALID_DIMENSION_PX = 160;
const MIN_VALID_IMAGE_BYTES = 6000;

export interface ClarityEstimate {
  score: number;
  isBlurry: boolean;
  bytesPerPixel: number;
  label: 'SHARP' | 'ACCEPTABLE' | 'BLURRY';
}

export interface ProcessedIncidentCapture {
  uri: string;
  dataUrl: string;
  base64: string;
  width: number;
  height: number;
  clarity: ClarityEstimate;
  watermarkBanner: string;
}

export interface ProcessIncidentCaptureOptions {
  uri: string;
  sourceWidth?: number;
  latitude: number;
  longitude: number;
  timestampMs?: number;
  maxWidth?: number;
  compress?: number;
}

export const buildWatermarkBanner = (
  latitude: number,
  longitude: number,
  timestampMs = Date.now()
): string => {
  const shortCode = formatLocationPlusCode(latitude, longitude, true);
  const plusCode = shortCode || encodePlusCode(latitude, longitude, 11) || 'UNRESOLVED';
  const iso = new Date(timestampMs).toISOString();
  const latStr = Number.isFinite(latitude) ? latitude.toFixed(6) : '0.000000';
  const lonStr = Number.isFinite(longitude) ? longitude.toFixed(6) : '0.000000';
  return `RESQTRACK LIVE GPS | ${plusCode} | ${latStr},${lonStr} | ${iso}`;
};

export const estimateImageClarity = (
  base64Length: number,
  width: number,
  height: number
): ClarityEstimate => {
  if (base64Length <= 0 || width <= 0 || height <= 0) {
    return {
      score: 0,
      isBlurry: true,
      bytesPerPixel: 0,
      label: 'BLURRY',
    };
  }

  const estimatedBytes = Math.floor(base64Length * 0.75);
  const totalPixels = Math.max(1, width * height);
  const bytesPerPixel = estimatedBytes / totalPixels;
  const rawScore = Math.round((bytesPerPixel / SHARP_BPP_REFERENCE) * 100);
  const score = Math.min(100, Math.max(0, rawScore));
  const isSeverelyDegraded =
    width < MIN_VALID_DIMENSION_PX ||
    height < MIN_VALID_DIMENSION_PX ||
    estimatedBytes < MIN_VALID_IMAGE_BYTES;
  const isBlurry =
    isSeverelyDegraded || bytesPerPixel < BLUR_BPP_THRESHOLD || score < BLUR_SCORE_THRESHOLD;

  const label: ClarityEstimate['label'] = isBlurry
    ? 'BLURRY'
    : score >= 60
      ? 'SHARP'
      : 'ACCEPTABLE';

  return {
    score,
    isBlurry,
    bytesPerPixel: Number(bytesPerPixel.toFixed(4)),
    label,
  };
};

export const processIncidentCapture = async (
  options: ProcessIncidentCaptureOptions
): Promise<ProcessedIncidentCapture> => {
  const maxWidth = options.maxWidth ?? DEFAULT_INCIDENT_MAX_WIDTH;
  const compress = options.compress ?? DEFAULT_INCIDENT_COMPRESS;
  const shouldResize = !options.sourceWidth || options.sourceWidth > maxWidth;

  const manipulated = await manipulateAsync(
    options.uri,
    shouldResize ? [{ resize: { width: maxWidth } }] : [],
    {
      compress,
      format: SaveFormat.JPEG,
      base64: true,
    }
  );

  const base64 = manipulated.base64 ?? '';
  if (!base64) {
    throw new Error('Failed to encode captured evidence frame as JPEG base64.');
  }

  const clarity = estimateImageClarity(base64.length, manipulated.width, manipulated.height);
  const watermarkBanner = buildWatermarkBanner(
    options.latitude,
    options.longitude,
    options.timestampMs ?? Date.now()
  );

  return {
    uri: manipulated.uri,
    dataUrl: `data:image/jpeg;base64,${base64}`,
    base64,
    width: manipulated.width,
    height: manipulated.height,
    clarity,
    watermarkBanner,
  };
};
