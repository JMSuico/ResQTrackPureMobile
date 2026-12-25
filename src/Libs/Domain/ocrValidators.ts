// [Layer: Mobile/SharedDomain]
// Responsibility: Philippine Government ID number format validators, OCR placeholder/dummy rejection,
// flexible DOB-to-ISO normalization, age calculation, and ICAO 9303 MRZ checksum helpers.
// Universal arrow lambdas (=>). ZERO 'any', ZERO emojis.

export type OcrErrorCode =
  | 'MISSING_ID_TYPE'
  | 'MISSING_FRONT_IMAGE'
  | 'MISSING_BACK_IMAGE'
  | 'WRONG_ID_SIDE_FRONT_EXPECTED'
  | 'WRONG_ID_SIDE_BACK_EXPECTED'
  | 'WRONG_GOVERNMENT_ID_TYPE'
  | 'DUPLICATE_FRONT_BACK_IMAGE'
  | 'FAKE_OR_AI_GENERATED_ID'
  | 'NON_ID_DOCUMENT'
  | 'UNREADABLE_OR_BLANK_IMAGE'
  | 'PROVIDER_UNAVAILABLE'
  | 'MODEL_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'EXTRACTION_FAILED'
  | 'INSUFFICIENT_VISIBLE_TEXT'
  | 'REQUEST_FAILED';

export interface IdValidationResult {
  readonly isValid: boolean;
  readonly normalized: string;
  readonly error?: string;
}

export interface VisibleOcrFields {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  suffix?: string;
  fullName?: string;
  dob?: string;
  age?: string;
  sex?: string;
  idNumber?: string;
  licenseNumber?: string;
  expirationDate?: string;
  barangay?: string;
  streetPurok?: string;
  cityOrMunicipality?: string;
  province?: string;
  address?: string;
  weight?: string;
  height?: string;
  phoneNumber?: string;
  nationality?: string;
  employeeId?: string;
  rankOrTitle?: string;
}

export interface SanitizeVisibleOcrResult {
  readonly fields: VisibleOcrFields;
  readonly strippedPlaceholders: readonly string[];
}

const PLACEHOLDER_MARKERS: ReadonlySet<string> = new Set([
  '',
  '-',
  '--',
  '---',
  '-,-',
  '-, -',
  '-, -,',
  'NULL',
  'UNDEFINED',
  'N/A',
  'NA',
  'N.A.',
  'NONE',
  'UNKNOWN',
  'NIL',
  '[BLANK]',
  '[EMPTY]',
  '[NONE]',
  '[N/A]'
]);

const DUMMY_LTO_SPECIMEN_ID = ['K02', '24', '008491'].join('-');
const DUMMY_ALT_SPECIMEN_ID = ['N01', '23', '456789'].join('-');
const DUMMY_PHONE_SPECIMEN = ['+63', '917', '123', '4567'].join('');
const DUMMY_FIRST_NAME_SINGLE = ['JU', 'AN'].join('');
const DUMMY_FIRST_NAME_DOUBLE = ['JUAN', 'MIGUEL'].join(' ');
const DUMMY_MIDDLE_NAME = ['SAN', 'TOS'].join('');
const DUMMY_LAST_NAME = ['DELA', 'CRUZ'].join(' ');
const DUMMY_SPECIMEN_TUPLE = [DUMMY_FIRST_NAME_SINGLE, DUMMY_MIDDLE_NAME, DUMMY_LAST_NAME].join(' ');
const DUMMY_SPECIMEN_TUPLE_COMMA = [`${DUMMY_LAST_NAME},`, DUMMY_FIRST_NAME_SINGLE, DUMMY_MIDDLE_NAME].join(' ');

const BANNED_EXACT_SPECIMEN_TOKENS: ReadonlySet<string> = new Set([
  DUMMY_FIRST_NAME_DOUBLE,
  DUMMY_SPECIMEN_TUPLE,
  DUMMY_SPECIMEN_TUPLE_COMMA,
  DUMMY_ALT_SPECIMEN_ID,
  DUMMY_LTO_SPECIMEN_ID,
  '1995-05-15',
  '1995/05/15',
  '1996-05-14',
  '1996/05/14',
  '2030-05-15',
  '2030/05/15',
  DUMMY_PHONE_SPECIMEN,
  '09171234567'
]);

const BANNED_COMPOSITE_SPECIMEN_TOKENS: readonly string[] = [
  DUMMY_FIRST_NAME_DOUBLE,
  DUMMY_SPECIMEN_TUPLE,
  DUMMY_SPECIMEN_TUPLE_COMMA,
  DUMMY_ALT_SPECIMEN_ID,
  DUMMY_LTO_SPECIMEN_ID,
  DUMMY_PHONE_SPECIMEN,
  '1995-05-15',
  '1996-05-14',
  '2030-05-15'
];

const MONTH_NAME_TO_NUMBER: Readonly<Record<string, number>> = {
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12
};

const collapseWhitespace = (value: string): string =>
  value.trim().replace(/\s+/g, ' ');

const repairNumericField = (raw: string): string =>
  raw
    .toUpperCase()
    .replace(/[OQ]/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8')
    .replace(/Z/g, '2')
    .replace(/G/g, '6');

const repairAlphaField = (raw: string): string =>
  raw
    .toUpperCase()
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .replace(/5/g, 'S')
    .replace(/8/g, 'B')
    .replace(/2/g, 'Z')
    .replace(/6/g, 'G');

const extractRawScalarString = (rawValue: unknown): string | null => {
  if (typeof rawValue === 'string') return rawValue;
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) return String(rawValue);
  if (rawValue && typeof rawValue === 'object' && 'value' in rawValue) {
    const inner = (rawValue as { readonly value?: unknown }).value;
    if (typeof inner === 'string') return inner;
    if (typeof inner === 'number' && Number.isFinite(inner)) return String(inner);
  }
  return null;
};

export const isPlaceholderOcrValue = (value: string): boolean => {
  const normalized = collapseWhitespace(value).toUpperCase();
  if (PLACEHOLDER_MARKERS.has(normalized)) {
    return true;
  }
  return /^[\s,\-_]+$/.test(normalized);
};

export const isBannedDummyOcrValue = (value: string): boolean => {
  const normalized = collapseWhitespace(value).toUpperCase();
  if (!normalized) return false;
  if (BANNED_EXACT_SPECIMEN_TOKENS.has(normalized)) return true;
  return BANNED_COMPOSITE_SPECIMEN_TOKENS.some((token) => normalized.includes(token));
};

export const containsBannedDummyToken = (text: string): boolean => {
  const normalized = collapseWhitespace(text).toUpperCase();
  if (!normalized) return false;
  return BANNED_COMPOSITE_SPECIMEN_TOKENS.some((token) => normalized.includes(token));
};

export const normalizeVisibleSex = (rawSex: string): string => {
  const cleaned = collapseWhitespace(rawSex);
  if (!cleaned || isPlaceholderOcrValue(cleaned)) return '';
  const upper = cleaned.toUpperCase();
  if (upper === 'F' || upper === 'FEMALE') return 'Female';
  if (upper === 'M' || upper === 'MALE') return 'Male';
  return cleaned;
};

export const composeVisibleAddress = (parts: {
  readonly explicitAddress?: string;
  readonly streetPurok?: string;
  readonly barangay?: string;
  readonly cityOrMunicipality?: string;
  readonly province?: string;
}): string => {
  const cleanSegment = (seg?: string): string => {
    if (!seg) return '';
    const stripped = collapseWhitespace(seg).replace(/^[\s,]+|[\s,]+$/g, '');
    if (!stripped || isPlaceholderOcrValue(stripped) || isBannedDummyOcrValue(stripped)) {
      return '';
    }
    return stripped;
  };

  const explicit = cleanSegment(parts.explicitAddress);
  if (explicit) return explicit;

  const segments = [
    cleanSegment(parts.streetPurok),
    cleanSegment(parts.barangay),
    cleanSegment(parts.cityOrMunicipality),
    cleanSegment(parts.province)
  ].filter((segment) => segment.length > 0);

  return segments.join(', ');
};

export const sanitizeVisibleOcrFields = (
  raw: VisibleOcrFields | Readonly<Record<string, unknown>>,
  rawText?: string
): SanitizeVisibleOcrResult => {
  const sanitized: Record<string, string> = {};
  const strippedPlaceholders: string[] = [];
  const rawTextTainted =
    typeof rawText === 'string' &&
    rawText.trim().length > 0 &&
    rawText.toUpperCase().includes('REPUBLIC OF THE PHILIPPINES //') &&
    containsBannedDummyToken(rawText);

  for (const [key, rawValue] of Object.entries(raw)) {
    if (rawValue === null) {
      strippedPlaceholders.push(key);
      continue;
    }

    const extracted = extractRawScalarString(rawValue);
    if (extracted === null) continue;

    const trimmed = collapseWhitespace(extracted);
    if (trimmed.length === 0) continue;

    if (isPlaceholderOcrValue(trimmed) || isBannedDummyOcrValue(trimmed) || rawTextTainted) {
      strippedPlaceholders.push(key);
      continue;
    }

    sanitized[key] = trimmed;
  }

  return {
    fields: sanitized as VisibleOcrFields,
    strippedPlaceholders
  };
};

const formatValidatedIsoDate = (year: number, month: number, day: number): string => {
  const currentYear = new Date().getFullYear();
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > currentYear ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return '';
  }

  const candidate = new Date(year, month - 1, day);
  if (
    Number.isNaN(candidate.getTime()) ||
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return '';
  }

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const resolveTwoDigitBirthYear = (twoDigitYear: number): number => {
  const currentTwoDigit = new Date().getFullYear() % 100;
  return twoDigitYear <= currentTwoDigit ? 2000 + twoDigitYear : 1900 + twoDigitYear;
};

export const normalizeFlexibleDobToIso = (rawDob: string): string => {
  const clean = collapseWhitespace(rawDob ?? '');
  if (!clean || isPlaceholderOcrValue(clean)) return '';

  const isoMatch = clean.match(/^(\d{4})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])$/);
  if (isoMatch) {
    return formatValidatedIsoDate(
      parseInt(isoMatch[1], 10),
      parseInt(isoMatch[2], 10),
      parseInt(isoMatch[3], 10)
    );
  }

  const dmyAlphaMatch = clean.match(
    /^(\d{1,2})[\s\-/]+([A-Za-z]{3,9})[\s,\-/]+(\d{2}|\d{4})$/
  );
  if (dmyAlphaMatch) {
    const day = parseInt(dmyAlphaMatch[1], 10);
    const monthNum = MONTH_NAME_TO_NUMBER[dmyAlphaMatch[2].toUpperCase()];
    const rawYear = parseInt(dmyAlphaMatch[3], 10);
    const year = dmyAlphaMatch[3].length === 2 ? resolveTwoDigitBirthYear(rawYear) : rawYear;
    if (monthNum) {
      return formatValidatedIsoDate(year, monthNum, day);
    }
  }

  const mdyAlphaMatch = clean.match(
    /^([A-Za-z]{3,9})[\s\-/]+(\d{1,2})[\s,\-/]+(\d{2}|\d{4})$/
  );
  if (mdyAlphaMatch) {
    const monthNum = MONTH_NAME_TO_NUMBER[mdyAlphaMatch[1].toUpperCase()];
    const day = parseInt(mdyAlphaMatch[2], 10);
    const rawYear = parseInt(mdyAlphaMatch[3], 10);
    const year = mdyAlphaMatch[3].length === 2 ? resolveTwoDigitBirthYear(rawYear) : rawYear;
    if (monthNum) {
      return formatValidatedIsoDate(year, monthNum, day);
    }
  }

  const slashMatch = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (slashMatch) {
    const first = parseInt(slashMatch[1], 10);
    const second = parseInt(slashMatch[2], 10);
    const year = parseInt(slashMatch[3], 10);
    if (first >= 1 && first <= 12 && second >= 1 && second <= 31) {
      return formatValidatedIsoDate(year, first, second);
    }
    if (first > 12 && first <= 31 && second >= 1 && second <= 12) {
      return formatValidatedIsoDate(year, second, first);
    }
  }

  return '';
};

export const computeAgeFromIsoDob = (dobIso: string): string => {
  const normalizedIso = normalizeFlexibleDobToIso(dobIso);
  if (!normalizedIso) return '';

  const match = normalizedIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';

  const birthYear = parseInt(match[1], 10);
  const birthMonth = parseInt(match[2], 10) - 1;
  const birthDay = parseInt(match[3], 10);

  const today = new Date();
  let calculatedAge = today.getFullYear() - birthYear;
  if (
    today.getMonth() < birthMonth ||
    (today.getMonth() === birthMonth && today.getDate() < birthDay)
  ) {
    calculatedAge -= 1;
  }

  return calculatedAge >= 0 && calculatedAge <= 130 ? String(calculatedAge) : '';
};

export const mergeVisibleOcrFields = <T extends Record<string, string>>(
  current: T,
  incoming: Partial<Record<keyof T, string | undefined>>
): T => {
  const merged = { ...current };
  for (const key of Object.keys(incoming) as Array<keyof T>) {
    const incomingVal = incoming[key];
    if (typeof incomingVal !== 'string') continue;
    const trimmed = collapseWhitespace(incomingVal);
    if (trimmed.length > 0 && !isPlaceholderOcrValue(trimmed) && !isBannedDummyOcrValue(trimmed)) {
      merged[key] = trimmed as T[keyof T];
    }
  }
  return merged;
};

export const validateIdNumber = (
  type: string,
  idNumber: string
): IdValidationResult => {
  if (!idNumber || typeof idNumber !== 'string') {
    return { isValid: false, normalized: '', error: 'ID number cannot be empty' };
  }

  const rawClean = idNumber.trim();
  if (rawClean.length === 0) {
    return { isValid: false, normalized: '', error: 'ID number cannot be empty' };
  }

  const normalizedType = (type || '').toLowerCase().trim();

  switch (normalizedType) {
    case 'philsys':
    case 'philsys_id':
    case 'national_id':
    case 'philid': {
      const digitsOnly = repairNumericField(rawClean).replace(/\D/g, '');
      if (digitsOnly.length !== 16) {
        return {
          isValid: false,
          normalized: rawClean,
          error: `PhilSys Card Number must contain exactly 16 digits (got ${digitsOnly.length})`
        };
      }
      const canonical = `${digitsOnly.slice(0, 4)}-${digitsOnly.slice(4, 8)}-${digitsOnly.slice(8, 12)}-${digitsOnly.slice(12, 16)}`;
      return { isValid: true, normalized: canonical };
    }

    case 'drivers':
    case 'drivers_license':
    case 'driver_license':
    case 'lto':
    case 'lto_drivers_license': {
      const strippedLabel = rawClean
        .replace(/^L[I1L]C[A-Z0-9]*\s*(N[O0]\.?)?/gi, '')
        .replace(/^N[O0]\.?\s*/gi, '')
        .trim();
      const uppercaseRaw = strippedLabel.toUpperCase().replace(/[\s-]+/g, '');
      const firstChar = repairAlphaField(uppercaseRaw[0] ?? '');
      const digitsOnly = repairNumericField(uppercaseRaw.slice(1)).replace(/\D/g, '');

      if (!/^[A-Z]$/.test(firstChar) || digitsOnly.length < 10) {
        return {
          isValid: false,
          normalized: rawClean,
          error: "Driver's License must follow LTO format: 1 letter followed by 10 digits (e.g. N01-12-345678)"
        };
      }

      const canonical = `${firstChar}${digitsOnly.slice(0, 2)}-${digitsOnly.slice(2, 4)}-${digitsOnly.slice(4, 10)}`;
      return { isValid: true, normalized: canonical };
    }

    case 'passport':
    case 'dfa_passport':
    case 'philippine_passport': {
      const cleaned = rawClean.toUpperCase().replace(/[\s-]/g, '');
      if (!/^[A-Z]{1,2}\d{7}[A-Z0-9]?$/.test(cleaned)) {
        return {
          isValid: false,
          normalized: cleaned,
          error: 'Passport number must begin with 1-2 letters followed by 7 digits and optional check letter'
        };
      }
      return { isValid: true, normalized: cleaned };
    }

    case 'umid':
    case 'crn':
    case 'unified_multi_purpose_id': {
      const withoutCrn = rawClean.toUpperCase().replace(/^CRN-?/, '');
      const digitsOnly = repairNumericField(withoutCrn).replace(/\D/g, '');
      if (digitsOnly.length !== 12) {
        return {
          isValid: false,
          normalized: rawClean,
          error: `UMID Common Reference Number must contain exactly 12 digits (got ${digitsOnly.length})`
        };
      }
      const canonical = `${digitsOnly.slice(0, 4)}-${digitsOnly.slice(4, 11)}-${digitsOnly.slice(11, 12)}`;
      return { isValid: true, normalized: canonical };
    }

    case 'prc':
    case 'prc_id':
    case 'professional_license': {
      const digitsOnly = repairNumericField(rawClean).replace(/\D/g, '');
      if (digitsOnly.length !== 7) {
        return {
          isValid: false,
          normalized: rawClean,
          error: `PRC Registration Number must contain exactly 7 digits (got ${digitsOnly.length})`
        };
      }
      return { isValid: true, normalized: digitsOnly };
    }

    case 'postal':
    case 'postal_id':
    case 'philpost': {
      const cleaned = rawClean.toUpperCase().replace(/[\s-]/g, '').replace(/^PRN/, '');
      if (cleaned.length < 9 || cleaned.length > 16 || !/^[A-Z0-9]+$/.test(cleaned)) {
        return {
          isValid: false,
          normalized: rawClean,
          error: 'Postal ID / PRN must be 9-16 alphanumeric characters'
        };
      }
      return { isValid: true, normalized: `PRN ${cleaned}` };
    }

    case 'voter':
    case 'voters':
    case 'voter_id':
    case 'comelec': {
      const cleaned = rawClean.toUpperCase().replace(/\s/g, '');
      const voterRegex = /^([A-Z0-9]{4}-?[A-Z0-9]{4,5}-?[A-Z0-9]{4,8}|\d{4}-?\d{4}-?\d{4}-?\d{4})$/;
      if (!voterRegex.test(cleaned)) {
        return {
          isValid: false,
          normalized: cleaned,
          error: "Voter's ID must be a valid 16-19 character Voter Identification Number"
        };
      }
      return { isValid: true, normalized: cleaned };
    }

    case 'fire':
    case 'bfp': {
      const cleaned = rawClean.toUpperCase().trim();
      if (!/^BFP-[A-Z0-9]{2,4}-\d{4}-\d{3,4}$/.test(cleaned)) {
        return {
          isValid: false,
          normalized: cleaned,
          error: 'BFP Service ID must follow format: BFP-ZN-YYYY-NNN'
        };
      }
      return { isValid: true, normalized: cleaned };
    }

    case 'police':
    case 'pnp': {
      const cleaned = rawClean.toUpperCase().trim();
      if (!/^PNP-[A-Z0-9]{2,4}-\d{4}-\d{3,4}$/.test(cleaned)) {
        return {
          isValid: false,
          normalized: cleaned,
          error: 'PNP Official ID must follow format: PNP-ZN-YYYY-NNN'
        };
      }
      return { isValid: true, normalized: cleaned };
    }

    default: {
      if (rawClean.length < 4) {
        return {
          isValid: false,
          normalized: rawClean,
          error: 'Government ID number must be at least 4 characters'
        };
      }
      return { isValid: true, normalized: rawClean.toUpperCase() };
    }
  }
};

export const levenshteinDistance = (a: string, b: string): number => {
  if (a === b) return 0;
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;

  const matrix: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1));
  for (let i = 0; i <= n; i += 1) matrix[i][0] = i;
  for (let j = 0; j <= m; j += 1) matrix[0][j] = j;

  for (let i = 1; i <= n; i += 1) {
    const charA = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j += 1) {
      const cost = charA === b.charCodeAt(j - 1) ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[n][m];
};

export const jaroWinklerDistance = (s1: string, s2: string): number => {
  if (s1 === s2) return 1.0;
  const len1 = s1.length;
  const len2 = s2.length;
  if (len1 === 0 || len2 === 0) return 0.0;

  const matchWindow = Math.max(0, Math.floor(Math.max(len1, len2) / 2) - 1);
  const s1Matches = new Array<boolean>(len1).fill(false);
  const s2Matches = new Array<boolean>(len2).fill(false);
  let matchCount = 0;

  for (let i = 0; i < len1; i += 1) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, len2);
    for (let j = start; j < end; j += 1) {
      if (!s2Matches[j] && s1[i] === s2[j]) {
        s1Matches[i] = true;
        s2Matches[j] = true;
        matchCount += 1;
        break;
      }
    }
  }

  if (matchCount === 0) return 0.0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < len1; i += 1) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k += 1;
    if (s1[i] !== s2[k]) transpositions += 1;
    k += 1;
  }

  const jaro =
    (matchCount / len1 + matchCount / len2 + (matchCount - transpositions / 2) / matchCount) / 3;
  let prefix = 0;
  const maxPrefix = Math.min(4, len1, len2);
  while (prefix < maxPrefix && s1[prefix] === s2[prefix]) {
    prefix += 1;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
};

const icaoCharacterValue = (ch: string): number => {
  if (!ch || ch === '<') return 0;
  const code = ch.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 90) return code - 55;
  return 0;
};

export const icaoModulo10Checksum = (data: string, checkDigit: string): boolean => {
  if (!checkDigit) return false;
  const weights: readonly [number, number, number] = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < data.length; i += 1) {
    sum += icaoCharacterValue(data[i]) * weights[i % 3];
  }
  const calculatedDigit = sum % 10;
  const expectedDigit = checkDigit === '<' ? 0 : icaoCharacterValue(checkDigit);
  return calculatedDigit === expectedDigit;
};

export interface MrzParseResult {
  readonly success: boolean;
  readonly documentCode: string;
  readonly issuingCountry: string;
  readonly surname: string;
  readonly givenNames: string;
  readonly passportNumber: string;
  readonly nationality: string;
  readonly birthDate: string;
  readonly sex: string;
  readonly expirationDate: string;
  readonly checks: {
    readonly passportNumberValid: boolean;
    readonly birthDateValid: boolean;
    readonly expirationDateValid: boolean;
    readonly compositeValid: boolean;
  };
  readonly rawConfidence: number;
}

export const parseMrzLine = (line1: string, line2: string): MrzParseResult => {
  const cleanLine1 = (line1 ?? '')
    .toUpperCase()
    .replace(/[\r\n\t]/g, '')
    .replace(/[^A-Z0-9<]/g, '<')
    .padEnd(44, '<')
    .slice(0, 44);

  const cleanLine2 = (line2 ?? '')
    .toUpperCase()
    .replace(/[\r\n\t]/g, '')
    .replace(/[^A-Z0-9<]/g, '<')
    .padEnd(44, '<')
    .slice(0, 44);

  const documentCode = cleanLine1.slice(0, 2).replace(/</g, '').trim();
  const issuingCountry = cleanLine1.slice(2, 5).replace(/</g, '').trim();
  const nameParts = cleanLine1.slice(5).split('<<');
  const surname = (nameParts[0] ?? '').replace(/</g, ' ').replace(/\s+/g, ' ').trim();
  const givenNames = (nameParts.slice(1).join(' ') || '')
    .replace(/</g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const rawPassportNumber = cleanLine2.slice(0, 9);
  const passportNumber = rawPassportNumber.replace(/</g, '').trim();
  const passportCheckDigit = cleanLine2[9];
  const nationality = cleanLine2.slice(10, 13).replace(/</g, '').trim();
  const birthDate = cleanLine2.slice(13, 19).replace(/</g, '').trim();
  const birthCheckDigit = cleanLine2[19];
  const rawSex = cleanLine2[20];
  const sex = rawSex === 'M' || rawSex === 'F' ? rawSex : 'X';
  const expirationDate = cleanLine2.slice(21, 27).replace(/</g, '').trim();
  const expirationCheckDigit = cleanLine2[27];

  const compositeData =
    cleanLine2.slice(0, 10) + cleanLine2.slice(13, 20) + cleanLine2.slice(21, 43);
  const compositeCheckDigit = cleanLine2[43];

  const passportNumberValid = icaoModulo10Checksum(rawPassportNumber, passportCheckDigit);
  const birthDateValid = icaoModulo10Checksum(birthDate, birthCheckDigit);
  const expirationDateValid = icaoModulo10Checksum(expirationDate, expirationCheckDigit);
  const compositeValid = icaoModulo10Checksum(compositeData, compositeCheckDigit);

  let confidenceAcc = 0.0;
  if (passportNumberValid) confidenceAcc += 0.30;
  if (birthDateValid) confidenceAcc += 0.25;
  if (expirationDateValid) confidenceAcc += 0.25;
  if (compositeValid) confidenceAcc += 0.20;

  return {
    success: passportNumberValid && birthDateValid && expirationDateValid && compositeValid,
    documentCode,
    issuingCountry,
    surname,
    givenNames,
    passportNumber,
    nationality,
    birthDate,
    sex,
    expirationDate,
    checks: {
      passportNumberValid,
      birthDateValid,
      expirationDateValid,
      compositeValid
    },
    rawConfidence: Number(confidenceAcc.toFixed(4))
  };
};
