// [Layer: App/Auth]
// Unified 5-Phase Registration Wizard:
// 01 Role -> 02 ID & Info (strict idType="" gate + dual-side OCR) -> 03 Facial (4-pose) -> 04 Auth (12+ chars + RA 10173) -> 05 Review.

import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Eye,
  EyeOff,
  FileCheck2,
  Flame,
  HeartPulse,
  Lock,
  Mail,
  ScanFace,
  Shield,
  Siren,
  User,
} from 'lucide-react-native';
import { ApiError } from '@/Endpoints/apiClient';
import { register as registerAccount } from '@/Features/Auth/Endpoints/authApi';
import {
  analyzeFacialGeometry,
  detectRoboflowFace,
  detectRoboflowId,
  extractOcrMultipart,
  type RoboflowPredictionItem,
} from '@/Features/Auth/Endpoints/identityApi';
import { ClayButton } from '@/Shared/ClayButton';
import { ClayCard } from '@/Shared/ClayCard';
import { StatusPill } from '@/Shared/StatusPill';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import {
  BiometricLivenessCamera,
  type BiometricLivenessResult,
} from '@/Features/Auth/Components/BiometricLivenessCamera';
import { GovIdCaptureCard } from '@/Features/Auth/Components/GovIdCaptureCard';
import { useToasts } from '@/Hooks/useToasts';
import { KATIPUNAN_BARANGAYS } from '@/Libs/Domain/mapAccuracy';
import {
  computeAgeFromIsoDob,
  mergeVisibleOcrFields,
  normalizeFlexibleDobToIso,
  normalizeVisibleSex,
} from '@/Libs/Domain/ocrValidators';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import type { RegisterPayload, ResponderUnitType } from '@/Types/contracts';

interface PhaseDescriptor {
  readonly index: number;
  readonly label: string;
  readonly shortLabel: string;
}

interface IdTypeOption {
  readonly value: string;
  readonly label: string;
}

interface PersonalInfoForm extends Record<string, string> {
  firstName: string;
  middleName: string;
  surname: string;
  suffix: string;
  dateOfBirth: string;
  age: string;
  sex: string;
  governmentIdNumber: string;
  phoneNumber: string;
  province: string;
  cityOrMunicipality: string;
  barangay: string;
  streetOrPurok: string;
  height: string;
  weight: string;
}

const PHASES: readonly PhaseDescriptor[] = [
  { index: 0, label: '01 Role', shortLabel: 'Role' },
  { index: 1, label: '02 ID & Info', shortLabel: 'ID Gate' },
  { index: 2, label: '03 Facial', shortLabel: 'Face' },
  { index: 3, label: '04 Auth', shortLabel: 'Auth' },
  { index: 4, label: '05 Review', shortLabel: 'Review' },
];

const ID_TYPE_OPTIONS: readonly IdTypeOption[] = [
  { value: '', label: 'Choose ID Type' },
  { value: 'philsys', label: 'PhilSys National ID (ePhilID)' },
  { value: 'drivers', label: "LTO Driver's License" },
  { value: 'postal', label: 'PHLPost Postal ID' },
  { value: 'passport', label: 'Philippine Passport' },
  { value: 'umid', label: 'UMID / SSS Card' },
  { value: 'prc', label: 'PRC Professional ID' },
];

const RESPONDER_AGENCIES: ReadonlyArray<{
  unit: 'RHU' | 'FIRE' | 'PNP';
  label: string;
  subtitle: string;
  accentColor: string;
}> = [
  { unit: 'RHU', label: 'RHU Medic', subtitle: 'Medical EMS unit', accentColor: COLORS.agencyRhu },
  { unit: 'FIRE', label: 'BFP Fire', subtitle: 'Fire and rescue', accentColor: COLORS.agencyFire },
  { unit: 'PNP', label: 'PNP Police', subtitle: 'Police and blotter', accentColor: COLORS.agencyPnp },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const stripDataUrlToBase64 = (dataUrl: string): string => {
  const idx = dataUrl.indexOf('base64,');
  return idx >= 0 ? dataUrl.slice(idx + 7) : dataUrl;
};

const calculatePasswordScore = (pwd: string): number => {
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[a-z]/.test(pwd)) score += 1;
  if (/[A-Z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;
  return score;
};

const RegisterScreen: React.FC = () => {
  const layout = useResponsiveLayout();
  const router = useRouter();
  const { showToast } = useToasts();

  const [step, setStep] = useState<number>(0);

  // Phase 01: Role
  const [role, setRole] = useState<'Civilian' | 'Responder'>('Civilian');
  const [unit, setUnit] = useState<'RHU' | 'FIRE' | 'PNP'>('RHU');
  const [employeeId, setEmployeeId] = useState<string>('');
  const [rankOrTitle, setRankOrTitle] = useState<string>('');

  // Phase 02: ID & Personal Info (idType MUST start strictly at "")
  const [idType, setIdType] = useState<string>('');
  const [idFrontDataUrl, setIdFrontDataUrl] = useState<string | null>(null);
  const [idBackDataUrl, setIdBackDataUrl] = useState<string | null>(null);
  const [isVerifyingId, setIsVerifyingId] = useState<boolean>(false);
  const [idVerificationStatus, setIdVerificationStatus] = useState<
    'LOCKED' | 'VERIFIED_GENUINE' | 'PENDING_MANUAL_REVIEW' | 'REJECTED'
  >('LOCKED');
  const [idStatusMessage, setIdStatusMessage] = useState<string | null>(null);
  const [idVerificationToken, setIdVerificationToken] = useState<string | null>(null);
  const [roboflowIdPredictions, setRoboflowIdPredictions] = useState<RoboflowPredictionItem[]>([]);
  const [roboflowIdDataset, setRoboflowIdDataset] = useState<string | null>(null);
  const [roboflowIdCacheHit, setRoboflowIdCacheHit] = useState<boolean>(false);

  const [personalInfo, setPersonalInfo] = useState<PersonalInfoForm>({
    firstName: '',
    middleName: '',
    surname: '',
    suffix: '',
    dateOfBirth: '',
    age: '',
    sex: '',
    governmentIdNumber: '',
    phoneNumber: '',
    province: 'Zamboanga del Norte',
    cityOrMunicipality: 'Katipunan',
    barangay: '',
    streetOrPurok: '',
    height: '',
    weight: '',
  });
  const [showOptionalMetrics, setShowOptionalMetrics] = useState<boolean>(false);

  // Phase 03: Facial Liveness
  const [faceCameraOpen, setFaceCameraOpen] = useState<boolean>(false);
  const [isAnalyzingFace, setIsAnalyzingFace] = useState<boolean>(false);
  const [faceCaptureDataUrl, setFaceCaptureDataUrl] = useState<string | null>(null);
  const [poseFramesJson, setPoseFramesJson] = useState<string | null>(null);
  const [facialVerificationToken, setFacialVerificationToken] = useState<string | null>(null);
  const [faceMatchScore, setFaceMatchScore] = useState<number | null>(null);
  const [faceStatusMessage, setFaceStatusMessage] = useState<string | null>(null);
  const [facePassed, setFacePassed] = useState<boolean>(false);
  const [roboflowFaceBadge, setRoboflowFaceBadge] = useState<string | null>(null);

  // Phase 04: Auth + Dual Legal Certifications (RA 10173 + Affidavit)
  const [displayName, setDisplayName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);
  const [affidavitAccepted, setAffidavitAccepted] = useState<boolean>(false);
  const [protocolAccepted, setProtocolAccepted] = useState<boolean>(false);
  const consentAccepted = affidavitAccepted && protocolAccepted;

  // Phase 05: Submission
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isPersonalInfoUnlocked =
    idType !== '' &&
    (idVerificationStatus === 'VERIFIED_GENUINE' ||
      idVerificationStatus === 'PENDING_MANUAL_REVIEW');

  const computedAge = useMemo(
    () => computeAgeFromIsoDob(personalInfo.dateOfBirth),
    [personalInfo.dateOfBirth]
  );

  const ageValidationError = useMemo<string | null>(() => {
    const rawAge = personalInfo.age.trim() || computedAge;
    if (!rawAge) return null;
    const parsed = parseInt(rawAge, 10);
    if (Number.isNaN(parsed) || parsed < 18 || parsed > 100) {
      return !Number.isNaN(parsed) && parsed < 18
        ? 'Registrant must be at least 18 years old (Age 18-100).'
        : 'Age must be between 18 and 100.';
    }
    return null;
  }, [personalInfo.age, computedAge]);

  const passwordStrength = useMemo(() => {
    const score = calculatePasswordScore(password);
    const pct = score === 0 ? 8 : Math.min(100, Math.round((score / 6) * 100));
    if (score >= 5) {
      return { score, pct, label: 'STRONG', color: COLORS.successDark };
    }
    if (score >= 3) {
      return { score, pct, label: 'FAIR', color: COLORS.warningDark };
    }
    if (score >= 1) {
      return { score, pct, label: 'WEAK', color: COLORS.agencyFire };
    }
    return { score, pct, label: 'VERY WEAK', color: COLORS.errorContainer };
  }, [password]);

  const composedFullName = useMemo(
    () =>
      [
        personalInfo.firstName.trim(),
        personalInfo.middleName.trim(),
        personalInfo.surname.trim(),
        personalInfo.suffix.trim(),
      ]
        .filter((part) => part.length > 0)
        .join(' '),
    [personalInfo]
  );

  const updatePersonalField = (key: keyof PersonalInfoForm, value: string): void => {
    setPersonalInfo((prev) => ({ ...prev, [key]: value }));
  };

  const handleDateOfBirthChange = (value: string): void => {
    const trimmed = value.trim();
    const autoAge = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? computeAgeFromIsoDob(trimmed)
      : '';
    setPersonalInfo((prev) => ({
      ...prev,
      dateOfBirth: value,
      age: trimmed.length === 0 ? '' : autoAge || prev.age,
    }));
  };

  const handleSelectIdType = (nextType: string): void => {
    setIdType(nextType);
    setIdFrontDataUrl(null);
    setIdBackDataUrl(null);
    setIdVerificationToken(null);
    setIdVerificationStatus('LOCKED');
    setIdStatusMessage(null);
    setRoboflowIdPredictions([]);
    setRoboflowIdDataset(null);
    setRoboflowIdCacheHit(false);
  };

  const handleVerifyDualSideIds = async (): Promise<void> => {
    if (idType === '') {
      setIdStatusMessage('Select a valid Government ID type first.');
      return;
    }
    if (!idFrontDataUrl || !idBackDataUrl) {
      setIdStatusMessage('Capture both Front and Back sides of your Government ID.');
      return;
    }

    setIsVerifyingId(true);
    setIdStatusMessage(null);

    try {
      const [ocrResult, rfIdResult] = await Promise.allSettled([
        extractOcrMultipart({
          frontImage: {
            uri: idFrontDataUrl,
            name: 'gov-id-front.jpg',
            type: 'image/jpeg',
          },
          backImage: {
            uri: idBackDataUrl,
            name: 'gov-id-back.jpg',
            type: 'image/jpeg',
          },
          idType,
          requireDualSide: true,
        }),
        detectRoboflowId({
          imageDataUrl: idFrontDataUrl,
          selectedIdType: idType,
        }),
      ]);

      if (rfIdResult.status === 'fulfilled' && rfIdResult.value.success) {
        setRoboflowIdPredictions(
          Array.isArray(rfIdResult.value.predictions) ? rfIdResult.value.predictions : []
        );
        setRoboflowIdCacheHit(Boolean(rfIdResult.value.cacheHit));
        setRoboflowIdDataset(
          rfIdResult.value.topClass
            ? `Roboflow ID: ${rfIdResult.value.topClass}`
            : 'Roboflow Philippine IDs'
        );
      }

      if (ocrResult.status === 'rejected') {
        throw ocrResult.reason;
      }
      const ocr = ocrResult.value;

      if (!ocr.success && !ocr.requiresPendingManualReview) {
        setIdVerificationStatus('REJECTED');
        setIdVerificationToken(null);
        setIdStatusMessage(
          ocr.message || `Document rejected (${ocr.errorCode || 'VERIFICATION_FAILED'}).`
        );
        return;
      }

      const normalizedDob = ocr.dateOfBirth
        ? normalizeFlexibleDobToIso(ocr.dateOfBirth)
        : '';
      const normalizedSex = ocr.sex ? normalizeVisibleSex(ocr.sex) : '';
      const derivedAge = normalizedDob ? computeAgeFromIsoDob(normalizedDob) : '';

      setPersonalInfo((prev) =>
        mergeVisibleOcrFields(prev, {
          firstName: ocr.firstName ?? undefined,
          middleName: ocr.middleName ?? undefined,
          surname: ocr.surname ?? undefined,
          suffix: ocr.suffix ?? undefined,
          dateOfBirth: normalizedDob || undefined,
          age: derivedAge || undefined,
          sex: normalizedSex || undefined,
          governmentIdNumber: ocr.governmentIdNumber ?? undefined,
          province: ocr.province ?? undefined,
          cityOrMunicipality: ocr.cityOrMunicipality ?? undefined,
          barangay: ocr.barangay ?? undefined,
          streetOrPurok: ocr.streetOrPurok ?? undefined,
          height: ocr.height ?? undefined,
          weight: ocr.weight ?? undefined,
        })
      );

      if (ocr.height || ocr.weight) {
        setShowOptionalMetrics(true);
      }

      if (ocr.requiresPendingManualReview) {
        setIdVerificationStatus('PENDING_MANUAL_REVIEW');
        setIdVerificationToken(ocr.idVerificationToken ?? null);
        setIdStatusMessage(
          'OCR provider unavailable — unlocked for manual LDRRMO review. Fill only visible ID fields.'
        );
        showToast('Pending manual ID review mode enabled.', 'warning');
      } else {
        setIdVerificationStatus('VERIFIED_GENUINE');
        setIdVerificationToken(ocr.idVerificationToken ?? null);
        setIdStatusMessage('Dual-side ID verified');
        showToast('Government ID verified.', 'success');
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && (err.status === 503 || err.status === 0)) {
        setIdVerificationStatus('PENDING_MANUAL_REVIEW');
        setIdVerificationToken(null);
        setIdStatusMessage(
          'OCR verification service unavailable (503/offline). Switched to PENDING_MANUAL_REVIEW.'
        );
        showToast('Unlocked for manual verification review.', 'warning');
      } else {
        const message =
          err instanceof Error ? err.message : 'Dual-side ID verification failed.';
        setIdVerificationStatus('REJECTED');
        setIdVerificationToken(null);
        setIdStatusMessage(message);
        showToast(message, 'error');
      }
    } finally {
      setIsVerifyingId(false);
    }
  };

  const handleFaceComplete = async (result: BiometricLivenessResult): Promise<void> => {
    setFaceCameraOpen(false);
    setIsAnalyzingFace(true);
    setFaceStatusMessage(null);

    try {
      const [geomResult, rfFaceResult] = await Promise.allSettled([
        analyzeFacialGeometry({
          centerFrameBase64: result.framesBase64[0],
          rightFrameBase64: result.framesBase64[1],
          leftFrameBase64: result.framesBase64[2],
          blinkFrameBase64: result.framesBase64[3],
          centerFrameDataUrl: result.centerFrameDataUrl,
          totalCachedFrames: result.framesBase64.length,
          samplingFps: 30,
          poseFramesJson: result.poseFramesJson,
          frontIdImageBase64: idFrontDataUrl
            ? stripDataUrlToBase64(idFrontDataUrl)
            : undefined,
          frontIdDataUrl: idFrontDataUrl ?? undefined,
          idVerificationToken: idVerificationToken ?? undefined,
        }),
        detectRoboflowFace({
          imageDataUrl: result.centerFrameDataUrl,
        }),
      ]);

      if (rfFaceResult.status === 'fulfilled' && rfFaceResult.value.success) {
        const topFace = rfFaceResult.value.topClass || 'face';
        const pct = Math.round(Math.max(0, Math.min(1, rfFaceResult.value.topConfidence || 0)) * 100);
        setRoboflowFaceBadge(`Roboflow Face: ${topFace} (${pct}%)`);
      }

      if (geomResult.status === 'rejected') {
        throw geomResult.reason;
      }
      const response = geomResult.value;

      const isPassed =
        response.success &&
        response.isLiveHuman !== false &&
        (Boolean(response.facialVerificationToken) ||
          Boolean(response.requiresPendingManualReview));

      if (!isPassed) {
        setFacePassed(false);
        setFacialVerificationToken(null);
        setFaceStatusMessage(
          response.message ||
            '4-pose liveness or Face-to-ID match did not pass. Please recapture.'
        );
        showToast('Facial check failed. Please retake 4-pose capture.', 'error');
        return;
      }

      setFaceCaptureDataUrl(result.centerFrameDataUrl);
      setPoseFramesJson(result.poseFramesJson);
      setFacialVerificationToken(response.facialVerificationToken ?? null);
      setFaceMatchScore(
        typeof response.faceToIdMatchScore === 'number'
          ? response.faceToIdMatchScore
          : result.livenessScore
      );
      setFacePassed(true);
      setFaceStatusMessage(
        response.requiresPendingManualReview
          ? 'Saved for manual review'
          : 'Liveness and ID matched'
      );
      showToast('4-pose facial verification complete.', 'success');
    } catch (err: unknown) {
      if (err instanceof ApiError && (err.status === 503 || err.status === 0)) {
        setFaceCaptureDataUrl(result.centerFrameDataUrl);
        setPoseFramesJson(result.poseFramesJson);
        setFacialVerificationToken(null);
        setFaceMatchScore(result.livenessScore);
        setFacePassed(true);
        setFaceStatusMessage(
          'Biometric AI offline — 4-pose frames queued for PENDING_MANUAL_REVIEW.'
        );
        showToast('Facial frames saved for manual review.', 'warning');
      } else {
        const message =
          err instanceof Error ? err.message : 'Facial geometry analysis failed.';
        setFacePassed(false);
        setFaceStatusMessage(message);
        showToast(message, 'error');
      }
    } finally {
      setIsAnalyzingFace(false);
    }
  };

  const canAdvanceFromStep = (): { ok: boolean; reason?: string } => {
    if (step === 0) {
      if (role === 'Responder' && (!employeeId.trim() || !rankOrTitle.trim())) {
        return {
          ok: false,
          reason: 'Responders must enter their Agency Employee/Badge ID and Rank/Title.',
        };
      }
      return { ok: true };
    }
    if (step === 1) {
      if (idType === '') {
        return { ok: false, reason: 'Choose a Government ID Type first.' };
      }
      if (!isPersonalInfoUnlocked) {
        return {
          ok: false,
          reason: 'Capture Front & Back IDs and verify to unlock Personal Info.',
        };
      }
      if (!personalInfo.firstName.trim() || !personalInfo.surname.trim()) {
        return { ok: false, reason: 'First Name and Surname are required.' };
      }
      if (ageValidationError) {
        return { ok: false, reason: ageValidationError };
      }
      const phoneDigits = personalInfo.phoneNumber.replace(/\D/g, '');
      if (!personalInfo.phoneNumber.trim() || phoneDigits.length < 7) {
        return {
          ok: false,
          reason: 'Enter a valid Contact Number (at least 7 digits).',
        };
      }
      if (
        !personalInfo.province.trim() ||
        !personalInfo.cityOrMunicipality.trim()
      ) {
        return {
          ok: false,
          reason: 'Province and City / Municipality are required.',
        };
      }
      if (!personalInfo.barangay.trim()) {
        return { ok: false, reason: 'Select or enter your Barangay.' };
      }
      return { ok: true };
    }
    if (step === 2) {
      if (!facePassed || !faceCaptureDataUrl) {
        return {
          ok: false,
          reason: 'Complete the 4-pose Facial Liveness verification to continue.',
        };
      }
      return { ok: true };
    }
    if (step === 3) {
      if (displayName.trim().length < 2) {
        return {
          ok: false,
          reason: 'Display Name must be at least 2 characters long.',
        };
      }
      if (!EMAIL_REGEX.test(email.trim())) {
        return { ok: false, reason: 'Enter a valid email address.' };
      }
      if (password.length < 12) {
        return {
          ok: false,
          reason: 'Password must be at least 12 characters long.',
        };
      }
      if (displayName.trim() && displayName.trim() === password) {
        return {
          ok: false,
          reason: 'Password cannot match your Display Name.',
        };
      }
      if (password !== confirmPassword) {
        return { ok: false, reason: 'Password and confirmation do not match.' };
      }
      if (!consentAccepted) {
        return {
          ok: false,
          reason: 'Please accept both [AFFIDAVIT] and [PROTOCOL] legal certifications.',
        };
      }
      return { ok: true };
    }
    return { ok: true };
  };

  const navigateToStep = (nextStep: number): void => {
    const clamped = Math.min(4, Math.max(0, nextStep));
    if (
      clamped === 3 &&
      !displayName.trim() &&
      (personalInfo.firstName.trim() || personalInfo.surname.trim())
    ) {
      const autoDisplay = [
        personalInfo.firstName.trim(),
        personalInfo.surname.trim(),
      ]
        .filter((part) => part.length > 0)
        .join(' ');
      setDisplayName(autoDisplay);
    }
    setStep(clamped);
  };

  const handleNext = (): void => {
    const check = canAdvanceFromStep();
    if (!check.ok) {
      showToast(check.reason || 'Complete required fields.', 'warning');
      return;
    }
    navigateToStep(step + 1);
  };

  const handleSubmitRegistration = async (): Promise<void> => {
    setSubmitError(null);
    if (!idFrontDataUrl || !idBackDataUrl || !faceCaptureDataUrl) {
      setSubmitError('Missing required Government ID or Facial capture frames.');
      return;
    }

    const resolvedUnit: ResponderUnitType = role === 'Responder' ? unit : 'None';
    const parsedAgeNum = parseInt(personalInfo.age.trim() || computedAge, 10);
    const resolvedAge =
      !Number.isNaN(parsedAgeNum) && parsedAgeNum >= 18 && parsedAgeNum <= 100
        ? parsedAgeNum
        : undefined;

    setIsSubmitting(true);
    try {
      const payload: RegisterPayload & {
        displayName?: string;
        age?: number;
        height?: string;
        weight?: string;
      } = {
        email: email.trim().toLowerCase(),
        password,
        confirmPassword,
        fullName: composedFullName,
        displayName: displayName.trim() || undefined,
        firstName: personalInfo.firstName.trim(),
        middleName: personalInfo.middleName.trim() || undefined,
        surname: personalInfo.surname.trim(),
        suffix: personalInfo.suffix.trim() || undefined,
        phoneNumber: personalInfo.phoneNumber.trim() || undefined,
        employeeOrResidentId:
          role === 'Responder' ? employeeId.trim() : undefined,
        validIdType: idType,
        governmentIdType: idType,
        governmentIdNumber: personalInfo.governmentIdNumber.trim() || undefined,
        role,
        unit: resolvedUnit,
        departmentOrBarangay:
          role === 'Responder' ? unit : personalInfo.barangay.trim(),
        rankOrTitle: role === 'Responder' ? rankOrTitle.trim() : 'Resident',
        dateOfBirth: personalInfo.dateOfBirth.trim() || undefined,
        age: resolvedAge,
        sex: personalInfo.sex.trim() || undefined,
        province: personalInfo.province.trim() || undefined,
        cityOrMunicipality: personalInfo.cityOrMunicipality.trim() || undefined,
        barangay: personalInfo.barangay.trim() || undefined,
        streetOrPurok: personalInfo.streetOrPurok.trim() || undefined,
        height: personalInfo.height.trim() || undefined,
        weight: personalInfo.weight.trim() || undefined,
        idCaptureDataUrl: idFrontDataUrl,
        idBackCaptureDataUrl: idBackDataUrl,
        faceCaptureDataUrl,
        poseFramesJson: poseFramesJson ?? undefined,
        consentAccepted,
        consentNoticeVersion: 'RA10173-v2',
        idVerificationToken: idVerificationToken ?? undefined,
        facialVerificationToken: facialVerificationToken ?? undefined,
      };

      const response = await registerAccount(payload);

      showToast(
        response.message || 'Account registered! You may now sign in.',
        'success'
      );
      router.replace('/(auth)/login');
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Registration submission failed.';
      setSubmitError(message);
      showToast(message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TacticalHeader
        title="5-Phase Registration"
        subtitle={`Phase ${step + 1}/5: ${PHASES[step].label}`}
        showOfflineBadge={false}
        rightElement={
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/(auth)/login')}
            style={styles.backToLoginBtn}
          >
            <Text style={styles.backToLoginText}>Login</Text>
          </Pressable>
        }
      />

      <View style={styles.stepperBar}>
        <View style={styles.stepperInner}>
          <View style={styles.stepperTrackWrap} pointerEvents="none">
            <View style={styles.stepperTrackBg} />
            <View
              style={[
                styles.stepperTrackFill,
                { width: `${(Math.min(Math.max(step, 0), 4) / 4) * 100}%` },
              ]}
            />
          </View>

          <View style={styles.stepperNodesRow}>
            {PHASES.map((phase) => {
              const isCurrent = phase.index === step;
              const isDone = phase.index < step;
              const canTap = phase.index <= step;

              return (
                <Pressable
                  key={phase.label}
                  accessibilityRole="button"
                  accessibilityLabel={`Phase ${phase.index + 1}: ${phase.shortLabel}`}
                  accessibilityState={{ selected: isCurrent, disabled: !canTap }}
                  disabled={!canTap}
                  onPress={() => {
                    if (canTap) {
                      navigateToStep(phase.index);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.stepTouchWrap,
                    canTap && pressed ? styles.stepTouchPressed : null,
                  ]}
                >
                  <View style={[styles.stepRing, isCurrent && styles.stepRingActive]}>
                    <View
                      style={[
                        styles.stepCircle,
                        isDone
                          ? styles.stepCircleDone
                          : isCurrent
                          ? styles.stepCircleCurrent
                          : styles.stepCircleUpcoming,
                      ]}
                    >
                      {isDone ? (
                        <Check size={15} color={COLORS.ivoryCard} strokeWidth={2.5} />
                      ) : (
                        <Text
                          style={[
                            styles.stepNumberText,
                            isCurrent
                              ? styles.stepNumberCurrent
                              : styles.stepNumberUpcoming,
                          ]}
                        >
                          {phase.index + 1}
                        </Text>
                      )}
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.stepLabel,
                      isCurrent
                        ? styles.stepLabelCurrent
                        : isDone
                        ? styles.stepLabelDone
                        : styles.stepLabelUpcoming,
                    ]}
                    numberOfLines={1}
                  >
                    {phase.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              padding: layout.fluidPad,
              gap: layout.fluidGap,
              maxWidth: layout.contentMaxWidth,
              width: '100%',
              alignSelf: 'center',
            },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {step === 0 ? (
            <ClayCard variant="ivory" style={styles.phaseCard}>
              <Text style={[styles.sectionTitle, { fontSize: layout.fluidTitle }]}>
                01 / Account Role Selection
              </Text>
              <Text style={[styles.sectionHint, { fontSize: layout.fluidSm }]}>
                Select your account role
              </Text>

              <View style={[styles.roleRow, layout.isCompactPhone && { flexDirection: 'column' }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: role === 'Civilian' }}
                  onPress={() => setRole('Civilian')}
                  style={[styles.roleCard, role === 'Civilian' && styles.roleCardActive]}
                >
                  <View style={styles.roleCardTopRow}>
                    <View
                      style={[
                        styles.roleIconBadge,
                        role === 'Civilian' && styles.roleIconBadgeActive,
                      ]}
                    >
                      <User
                        size={19}
                        color={role === 'Civilian' ? COLORS.ivoryCard : COLORS.cherry}
                      />
                    </View>
                    {role === 'Civilian' ? (
                      <View style={styles.roleCheckBadge}>
                        <Check size={12} color={COLORS.ivoryCard} strokeWidth={3} />
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.roleCardTitle,
                      role === 'Civilian' && styles.roleCardTitleActive,
                    ]}
                  >
                    Civilian
                  </Text>
                  <Text
                    style={[
                      styles.roleCardSub,
                      role === 'Civilian' && styles.roleCardSubActive,
                    ]}
                  >
                    SOS live tracking
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: role === 'Responder' }}
                  onPress={() => setRole('Responder')}
                  style={[styles.roleCard, role === 'Responder' && styles.roleCardActive]}
                >
                  <View style={styles.roleCardTopRow}>
                    <View
                      style={[
                        styles.roleIconBadge,
                        role === 'Responder' && styles.roleIconBadgeActive,
                      ]}
                    >
                      <Shield
                        size={19}
                        color={role === 'Responder' ? COLORS.ivoryCard : COLORS.cherry}
                      />
                    </View>
                    {role === 'Responder' ? (
                      <View style={styles.roleCheckBadge}>
                        <Check size={12} color={COLORS.ivoryCard} strokeWidth={3} />
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.roleCardTitle,
                      role === 'Responder' && styles.roleCardTitleActive,
                    ]}
                  >
                    Responder
                  </Text>
                  <Text
                    style={[
                      styles.roleCardSub,
                      role === 'Responder' && styles.roleCardSubActive,
                    ]}
                  >
                    RHU / FIRE / PNP
                  </Text>
                </Pressable>
              </View>

              {role === 'Responder' ? (
                <View style={styles.responderSection}>
                  <Text style={styles.fieldLabel}>Agency Unit</Text>
                  <View style={styles.agencyList}>
                    {RESPONDER_AGENCIES.map((agency) => {
                      const active = unit === agency.unit;
                      return (
                        <Pressable
                          key={agency.unit}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => setUnit(agency.unit)}
                          style={[
                            styles.agencyChip,
                            active && [
                              styles.agencyChipActive,
                              { borderColor: agency.accentColor },
                            ],
                          ]}
                        >
                          <View
                            style={[
                              styles.agencyIconWrap,
                              active && { borderColor: agency.accentColor },
                            ]}
                          >
                            {agency.unit === 'RHU' ? (
                              <HeartPulse size={17} color={agency.accentColor} />
                            ) : agency.unit === 'FIRE' ? (
                              <Flame size={17} color={agency.accentColor} />
                            ) : (
                              <Siren size={17} color={agency.accentColor} />
                            )}
                          </View>
                          <View style={styles.agencyTextWrap}>
                            <Text
                              style={[
                                styles.agencyTitle,
                                active && styles.agencyTitleActive,
                              ]}
                            >
                              {agency.label}
                            </Text>
                            <Text
                              style={[
                                styles.agencySub,
                                active && styles.agencySubActive,
                              ]}
                            >
                              {agency.subtitle}
                            </Text>
                          </View>
                          {active ? (
                            <View
                              style={[
                                styles.agencyActiveCheck,
                                { backgroundColor: agency.accentColor },
                              ]}
                            >
                              <Check size={12} color={COLORS.ivoryCard} strokeWidth={3} />
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.fieldLabel}>Employee / Badge ID</Text>
                  <TextInput
                    value={employeeId}
                    onChangeText={setEmployeeId}
                    placeholder="e.g. BFP-ZN-2026-041"
                    placeholderTextColor={COLORS.outline}
                    style={styles.ivoryInput}
                  />

                  <Text style={styles.fieldLabel}>Rank or Official Designation</Text>
                  <TextInput
                    value={rankOrTitle}
                    onChangeText={setRankOrTitle}
                    placeholder="e.g. EMT Paramedic / FO1 / Patrolman"
                    placeholderTextColor={COLORS.outline}
                    style={styles.ivoryInput}
                  />
                </View>
              ) : null}
            </ClayCard>
          ) : null}

          {step === 1 ? (
            <View style={styles.stepStack}>
              <ClayCard variant="ivory" style={styles.phaseCard}>
                <Text style={styles.sectionTitle}>02 / Government ID Gate</Text>
                <Text style={styles.sectionHint}>
                  Choose ID type first
                </Text>

                <Text style={styles.fieldLabel}>Government ID Type</Text>
                <View style={styles.idTypeGrid}>
                  {ID_TYPE_OPTIONS.map((opt) => {
                    const selected = idType === opt.value;
                    return (
                      <Pressable
                        key={opt.value || 'empty'}
                        accessibilityRole="button"
                        onPress={() => handleSelectIdType(opt.value)}
                        style={[styles.idTypeChip, selected && styles.idTypeChipActive]}
                      >
                        <CreditCard
                          size={14}
                          color={selected ? COLORS.textOnDark : COLORS.ivoryInk}
                        />
                        <Text
                          style={[
                            styles.idTypeText,
                            selected && styles.idTypeTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ClayCard>

              {idType !== '' ? (
                <ClayCard variant="ivory" style={styles.phaseCard}>
                  <Text style={styles.sectionTitle}>
                    Dual-Side Government ID Capture
                  </Text>
                  <Text style={styles.sectionHint}>
                    Upload front and back ID photos
                  </Text>

                  <View style={styles.idCaptureWell}>
                    <GovIdCaptureCard
                      label="Front ID"
                      side="front"
                      imageDataUrl={idFrontDataUrl}
                      overlayPredictions={roboflowIdPredictions}
                      overlayDatasetLabel={roboflowIdDataset}
                      overlayCacheHit={roboflowIdCacheHit}
                      onCaptured={(url) => {
                        setIdFrontDataUrl(url);
                        setIdVerificationStatus('LOCKED');
                        setIdVerificationToken(null);
                        setRoboflowIdPredictions([]);
                      }}
                    />

                    <GovIdCaptureCard
                      label="Back ID"
                      side="back"
                      imageDataUrl={idBackDataUrl}
                      onCaptured={(url) => {
                        setIdBackDataUrl(url);
                        setIdVerificationStatus('LOCKED');
                        setIdVerificationToken(null);
                      }}
                    />
                  </View>

                  <ClayButton
                    title="Verify Dual-Side ID & Unlock Info"
                    variant="cherry"
                    loading={isVerifyingId}
                    disabled={!idFrontDataUrl || !idBackDataUrl}
                    icon={<FileCheck2 size={18} color={COLORS.ivoryCard} />}
                    onPress={() => void handleVerifyDualSideIds()}
                  />

                  {idStatusMessage ? (
                    <View
                      style={[
                        styles.statusBox,
                        idVerificationStatus === 'REJECTED'
                          ? styles.statusBoxError
                          : idVerificationStatus === 'VERIFIED_GENUINE'
                          ? styles.statusBoxSuccess
                          : styles.statusBoxInfo,
                      ]}
                    >
                      <AlertTriangle
                        size={16}
                        color={
                          idVerificationStatus === 'REJECTED'
                            ? COLORS.lightRoseInk
                            : idVerificationStatus === 'VERIFIED_GENUINE'
                            ? COLORS.lightSuccessInk
                            : COLORS.cherry
                        }
                      />
                      <Text
                        style={[
                          styles.statusBoxText,
                          idVerificationStatus === 'REJECTED'
                            ? styles.statusBoxTextError
                            : idVerificationStatus === 'VERIFIED_GENUINE'
                            ? styles.statusBoxTextSuccess
                            : null,
                        ]}
                      >
                        {idStatusMessage}
                      </Text>
                    </View>
                  ) : null}
                </ClayCard>
              ) : null}

              {isPersonalInfoUnlocked ? (
                <ClayCard variant="ivory" style={styles.phaseCard}>
                  <View style={styles.unlockedHeader}>
                    <Text style={styles.sectionTitle}>Personal Information</Text>
                    <StatusPill
                      label={
                        idVerificationStatus === 'PENDING_MANUAL_REVIEW'
                          ? 'MANUAL REVIEW'
                          : 'ID VERIFIED'
                      }
                      tone={
                        idVerificationStatus === 'PENDING_MANUAL_REVIEW'
                          ? 'warning'
                          : 'success'
                      }
                      surface="light"
                    />
                  </View>

                  <Text style={styles.sectionHint}>
                    Verify fields match ID
                  </Text>

                  <Text style={styles.fieldLabel}>First Name *</Text>
                  <TextInput
                    value={personalInfo.firstName}
                    onChangeText={(v) => updatePersonalField('firstName', v)}
                    placeholder="First name"
                    placeholderTextColor={COLORS.outline}
                    style={styles.ivoryInput}
                  />

                  <Text style={styles.fieldLabel}>Middle Name</Text>
                  <TextInput
                    value={personalInfo.middleName}
                    onChangeText={(v) => updatePersonalField('middleName', v)}
                    placeholder="Middle name (if visible)"
                    placeholderTextColor={COLORS.outline}
                    style={styles.ivoryInput}
                  />

                  <Text style={styles.fieldLabel}>Last Name / Surname *</Text>
                  <TextInput
                    value={personalInfo.surname}
                    onChangeText={(v) => updatePersonalField('surname', v)}
                    placeholder="Last name"
                    placeholderTextColor={COLORS.outline}
                    style={styles.ivoryInput}
                  />

                  <View
                    style={[
                      styles.twoColRow,
                      layout.isCompactPhone && styles.twoColStack,
                    ]}
                  >
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>Suffix</Text>
                      <TextInput
                        value={personalInfo.suffix}
                        onChangeText={(v) => updatePersonalField('suffix', v)}
                        placeholder="Jr. / III"
                        placeholderTextColor={COLORS.outline}
                        style={styles.ivoryInput}
                      />
                    </View>
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>Sex</Text>
                      <TextInput
                        value={personalInfo.sex}
                        onChangeText={(v) => updatePersonalField('sex', v)}
                        placeholder="Male / Female"
                        placeholderTextColor={COLORS.outline}
                        style={styles.ivoryInput}
                      />
                    </View>
                  </View>

                  <View
                    style={[
                      styles.twoColRow,
                      layout.isCompactPhone && styles.twoColStack,
                    ]}
                  >
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>Date of Birth (YYYY-MM-DD)</Text>
                      <TextInput
                        value={personalInfo.dateOfBirth}
                        onChangeText={handleDateOfBirthChange}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={COLORS.outline}
                        keyboardType="numbers-and-punctuation"
                        style={styles.ivoryInput}
                      />
                    </View>
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>Age (18-100)</Text>
                      <TextInput
                        value={personalInfo.age}
                        onChangeText={(v) =>
                          updatePersonalField('age', v.replace(/[^0-9]/g, ''))
                        }
                        placeholder="18-100"
                        placeholderTextColor={COLORS.outline}
                        keyboardType="number-pad"
                        maxLength={3}
                        style={[
                          styles.ivoryInput,
                          ageValidationError ? styles.ivoryInputError : null,
                        ]}
                      />
                    </View>
                  </View>

                  {ageValidationError ? (
                    <View style={styles.inlineErrorBox}>
                      <AlertTriangle size={15} color={COLORS.lightRoseInk} />
                      <Text style={styles.inlineErrorText}>{ageValidationError}</Text>
                    </View>
                  ) : null}

                  <View
                    style={[
                      styles.twoColRow,
                      layout.isCompactPhone && styles.twoColStack,
                    ]}
                  >
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>ID Number</Text>
                      <TextInput
                        value={personalInfo.governmentIdNumber}
                        onChangeText={(v) => updatePersonalField('governmentIdNumber', v)}
                        placeholder="Visible ID #"
                        placeholderTextColor={COLORS.outline}
                        style={styles.ivoryInput}
                      />
                    </View>
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>Contact Number *</Text>
                      <TextInput
                        value={personalInfo.phoneNumber}
                        onChangeText={(v) => updatePersonalField('phoneNumber', v)}
                        placeholder="09XXXXXXXXX"
                        placeholderTextColor={COLORS.outline}
                        keyboardType="phone-pad"
                        style={styles.ivoryInput}
                      />
                    </View>
                  </View>

                  <View
                    style={[
                      styles.twoColRow,
                      layout.isCompactPhone && styles.twoColStack,
                    ]}
                  >
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>Province *</Text>
                      <TextInput
                        value={personalInfo.province}
                        onChangeText={(v) => updatePersonalField('province', v)}
                        placeholder="Zamboanga del Norte"
                        placeholderTextColor={COLORS.outline}
                        style={styles.ivoryInput}
                      />
                    </View>
                    <View style={styles.halfCol}>
                      <Text style={styles.fieldLabel}>City / Municipality *</Text>
                      <TextInput
                        value={personalInfo.cityOrMunicipality}
                        onChangeText={(v) =>
                          updatePersonalField('cityOrMunicipality', v)
                        }
                        placeholder="Katipunan"
                        placeholderTextColor={COLORS.outline}
                        style={styles.ivoryInput}
                      />
                    </View>
                  </View>

                  <Text style={styles.fieldLabel}>Katipunan Barangay *</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.barangayChips}
                  >
                    {KATIPUNAN_BARANGAYS.map((brgy) => {
                      const active = personalInfo.barangay === brgy.name;
                      return (
                        <Pressable
                          key={brgy.name}
                          accessibilityRole="button"
                          onPress={() => updatePersonalField('barangay', brgy.name)}
                          style={[
                            styles.barangayChip,
                            active && styles.barangayChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.barangayChipText,
                              active && styles.barangayChipTextActive,
                            ]}
                          >
                            {brgy.displayName}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <TextInput
                    value={personalInfo.barangay}
                    onChangeText={(v) => updatePersonalField('barangay', v)}
                    placeholder="Barangay name"
                    placeholderTextColor={COLORS.outline}
                    style={styles.ivoryInput}
                  />

                  <Text style={styles.fieldLabel}>Street / Purok</Text>
                  <TextInput
                    value={personalInfo.streetOrPurok}
                    onChangeText={(v) => updatePersonalField('streetOrPurok', v)}
                    placeholder="Purok / Street"
                    placeholderTextColor={COLORS.outline}
                    style={styles.ivoryInput}
                  />

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showOptionalMetrics }}
                    onPress={() => setShowOptionalMetrics((prev) => !prev)}
                    style={styles.optionalToggleBtn}
                  >
                    <Text style={styles.optionalToggleText}>
                      Optional height, weight
                    </Text>
                    {showOptionalMetrics ? (
                      <ChevronUp size={16} color={COLORS.ivoryInk} />
                    ) : (
                      <ChevronDown size={16} color={COLORS.ivoryInk} />
                    )}
                  </Pressable>

                  {showOptionalMetrics ? (
                    <View
                      style={[
                        styles.twoColRow,
                        layout.isCompactPhone && styles.twoColStack,
                      ]}
                    >
                      <View style={styles.halfCol}>
                        <Text style={styles.fieldLabel}>Height (Optional)</Text>
                        <TextInput
                          value={personalInfo.height}
                          onChangeText={(v) => updatePersonalField('height', v)}
                          placeholder="e.g. 1.70 m"
                          placeholderTextColor={COLORS.outline}
                          style={styles.ivoryInput}
                        />
                      </View>
                      <View style={styles.halfCol}>
                        <Text style={styles.fieldLabel}>Weight (Optional)</Text>
                        <TextInput
                          value={personalInfo.weight}
                          onChangeText={(v) => updatePersonalField('weight', v)}
                          placeholder="e.g. 65 kg"
                          placeholderTextColor={COLORS.outline}
                          style={styles.ivoryInput}
                        />
                      </View>
                    </View>
                  ) : null}
                </ClayCard>
              ) : null}
            </View>
          ) : null}

          {step === 2 ? (
            <ClayCard variant="ivory" style={styles.phaseCard}>
              <Text style={styles.sectionTitle}>03 / 4-Pose Facial Liveness</Text>
              <Text style={styles.sectionHint}>
                Complete 4-pose face scan
              </Text>

              <ClayButton
                title={facePassed ? 'Recapture 4-Pose Biometrics' : 'Start 4-Pose Face Scan'}
                variant="cherry"
                loading={isAnalyzingFace}
                icon={<ScanFace size={18} color={COLORS.textOnDark} />}
                onPress={() => setFaceCameraOpen(true)}
              />

              {faceStatusMessage ? (
                <ClayCard variant="well" style={styles.faceSummaryBox}>
                  <View style={styles.unlockedHeader}>
                    <Text style={styles.faceSummaryTitle}>
                      {facePassed ? 'Biometric Check Complete' : 'Recapture Required'}
                    </Text>
                    <StatusPill
                      label={facePassed ? 'PASSED' : 'FAILED'}
                      tone={facePassed ? 'success' : 'danger'}
                      surface="light"
                    />
                  </View>
                  <Text style={styles.faceSummarySub}>{faceStatusMessage}</Text>
                  {roboflowFaceBadge ? (
                    <Text style={styles.faceScoreText}>{roboflowFaceBadge}</Text>
                  ) : null}
                  {faceMatchScore !== null ? (
                    <Text style={styles.faceScoreText}>
                      Match / Liveness Score: {Math.round(faceMatchScore * 100)}%
                    </Text>
                  ) : null}
                </ClayCard>
              ) : null}
            </ClayCard>
          ) : null}

          {step === 3 ? (
            <ClayCard variant="ivory" style={styles.phaseCard}>
              <Text style={styles.sectionTitle}>04 / Account Security & Consent</Text>
              <Text style={styles.sectionHint}>
                Set password and consent
              </Text>

              <Text style={styles.fieldLabel}>Display Name *</Text>
              <View style={styles.inputRow}>
                <User size={16} color={COLORS.ivorySubtleInk} />
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Enter display name"
                  placeholderTextColor={COLORS.outline}
                  style={styles.inputRowField}
                />
              </View>

              <Text style={styles.fieldLabel}>Email Address *</Text>
              <View style={styles.inputRow}>
                <Mail size={16} color={COLORS.ivorySubtleInk} />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="name@domain.com"
                  placeholderTextColor={COLORS.outline}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={styles.inputRowField}
                />
              </View>

              <Text style={styles.fieldLabel}>Password (min 12 characters) *</Text>
              <View style={styles.inputRowWithToggle}>
                <Lock size={16} color={COLORS.ivorySubtleInk} />
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="At least 12 characters"
                  placeholderTextColor={COLORS.outline}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  style={styles.inputRowField}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.eyeButton}
                >
                  {showPassword ? (
                    <EyeOff size={18} color={COLORS.ivorySubtleInk} />
                  ) : (
                    <Eye size={18} color={COLORS.ivorySubtleInk} />
                  )}
                </Pressable>
              </View>

              {password.length > 0 ? (
                <View style={styles.strengthBox}>
                  <View style={styles.strengthHeader}>
                    <Text style={styles.strengthMeta}>
                      {`${password.length}/12+ mixed chars`}
                    </Text>
                    <Text
                      style={[
                        styles.strengthBadge,
                        { color: passwordStrength.color },
                      ]}
                    >
                      {passwordStrength.label}
                    </Text>
                  </View>
                  <View style={styles.strengthTrack}>
                    <View
                      style={[
                        styles.strengthFill,
                        {
                          width: `${passwordStrength.pct}%`,
                          backgroundColor: passwordStrength.color,
                        },
                      ]}
                    />
                  </View>
                </View>
              ) : null}

              <Text style={styles.fieldLabel}>Confirm Password *</Text>
              <View style={styles.inputRowWithToggle}>
                <Lock size={16} color={COLORS.ivorySubtleInk} />
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Repeat password"
                  placeholderTextColor={COLORS.outline}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  style={styles.inputRowField}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showConfirmPassword
                      ? 'Hide confirm password'
                      : 'Show confirm password'
                  }
                  onPress={() => setShowConfirmPassword((prev) => !prev)}
                  style={styles.eyeButton}
                >
                  {showConfirmPassword ? (
                    <EyeOff size={18} color={COLORS.ivorySubtleInk} />
                  ) : (
                    <Eye size={18} color={COLORS.ivorySubtleInk} />
                  )}
                </Pressable>
              </View>

              <View style={styles.legalSection}>
                <View style={styles.legalHeaderRow}>
                  <View style={styles.legalTitleWrap}>
                    <Shield size={16} color={COLORS.cherry} />
                    <Text style={styles.legalTitle}>Legal Certifications</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      consentAccepted
                        ? 'Deselect both legal certifications'
                        : 'Accept both legal certifications'
                    }
                    onPress={() => {
                      const nextVal = !consentAccepted;
                      setAffidavitAccepted(nextVal);
                      setProtocolAccepted(nextVal);
                    }}
                    style={styles.acceptBothBtn}
                  >
                    <Text style={styles.acceptBothText}>
                      {consentAccepted ? 'Deselect All' : 'Accept Both'}
                    </Text>
                  </Pressable>
                </View>

                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: affidavitAccepted }}
                  onPress={() => setAffidavitAccepted((prev) => !prev)}
                  style={[
                    styles.consentBox,
                    affidavitAccepted && styles.consentBoxActive,
                  ]}
                >
                  <View
                    style={[
                      styles.checkbox,
                      affidavitAccepted && styles.checkboxChecked,
                    ]}
                  >
                    {affidavitAccepted ? (
                      <Check size={14} color={COLORS.textOnDark} />
                    ) : null}
                  </View>
                  <Text style={styles.consentText}>
                    <Text style={styles.consentTag}>[AFFIDAVIT] </Text>
                    Sworn Information Truthfulness: All personal information and Government IDs
                    submitted are genuine and accurate.
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: protocolAccepted }}
                  onPress={() => setProtocolAccepted((prev) => !prev)}
                  style={[
                    styles.consentBox,
                    protocolAccepted && styles.consentBoxActive,
                  ]}
                >
                  <View
                    style={[
                      styles.checkbox,
                      protocolAccepted && styles.checkboxChecked,
                    ]}
                  >
                    {protocolAccepted ? (
                      <Check size={14} color={COLORS.textOnDark} />
                    ) : null}
                  </View>
                  <Text style={styles.consentText}>
                    <Text style={styles.consentTag}>[PROTOCOL] </Text>
                    RA 10173 Biometric Data Privacy Protocol: I explicitly consent to Katipunan
                    LDRRMO processing my Government ID, 4-pose facial biometrics, and GPS
                    distress telemetry for emergency dispatch.
                  </Text>
                </Pressable>
              </View>
            </ClayCard>
          ) : null}

          {step === 4 ? (
            <ClayCard variant="ivory" style={styles.phaseCard}>
              <Text style={styles.sectionTitle}>05 / Final Verification Review</Text>
              <Text style={styles.sectionHint}>
                Review details before submitting
              </Text>

              <ClayCard variant="well" style={styles.reviewRow}>
                <View style={styles.reviewTextWrap}>
                  <Text style={styles.reviewLabel}>01 Role & Agency</Text>
                  <Text style={styles.reviewValue}>
                    {role === 'Responder'
                      ? `Responder (${unit}) • ${employeeId} • ${rankOrTitle}`
                      : 'Civilian Resident'}
                  </Text>
                </View>
                <Pressable onPress={() => navigateToStep(0)} style={styles.editLink}>
                  <Text style={styles.editLinkText}>Edit</Text>
                </Pressable>
              </ClayCard>

              <ClayCard variant="well" style={styles.reviewRow}>
                <View style={styles.reviewTextWrap}>
                  <Text style={styles.reviewLabel}>02 Identity & Address</Text>
                  <Text style={styles.reviewValue}>
                    {composedFullName}
                    {personalInfo.age.trim() ? ` (Age ${personalInfo.age.trim()})` : ''} •{' '}
                    {idType.toUpperCase()} • {personalInfo.barangay},{' '}
                    {personalInfo.cityOrMunicipality}, {personalInfo.province}
                  </Text>
                </View>
                <Pressable onPress={() => navigateToStep(1)} style={styles.editLink}>
                  <Text style={styles.editLinkText}>Edit</Text>
                </Pressable>
              </ClayCard>

              <ClayCard variant="well" style={styles.reviewRow}>
                <View style={styles.reviewTextWrap}>
                  <Text style={styles.reviewLabel}>03 Facial Liveness</Text>
                  <Text style={styles.reviewValue}>
                    {facialVerificationToken
                      ? 'Biometric Token Issued'
                      : 'Pending Manual Review'}
                  </Text>
                </View>
                <Pressable onPress={() => navigateToStep(2)} style={styles.editLink}>
                  <Text style={styles.editLinkText}>Edit</Text>
                </Pressable>
              </ClayCard>

              <ClayCard variant="well" style={styles.reviewRow}>
                <View style={styles.reviewTextWrap}>
                  <Text style={styles.reviewLabel}>04 Login Email & Privacy</Text>
                  <Text style={styles.reviewValue}>
                    {displayName.trim() ? `${displayName.trim()} • ` : ''}
                    {email.trim()} • Affidavit & RA 10173 Accepted
                  </Text>
                </View>
                <Pressable onPress={() => navigateToStep(3)} style={styles.editLink}>
                  <Text style={styles.editLinkText}>Edit</Text>
                </Pressable>
              </ClayCard>

              {submitError ? (
                <View style={[styles.statusBox, styles.statusBoxError]}>
                  <AlertTriangle size={16} color={COLORS.lightRoseInk} />
                  <Text style={[styles.statusBoxText, styles.statusBoxTextError]}>
                    {submitError}
                  </Text>
                </View>
              ) : null}

              <ClayButton
                title={
                  idVerificationToken && facialVerificationToken
                    ? 'Submit & Auto-Activate'
                    : 'Submit for Review'
                }
                variant="cherry"
                loading={isSubmitting}
                icon={<CheckCircle2 size={18} color={COLORS.ivoryCard} />}
                onPress={() => void handleSubmitRegistration()}
              />
            </ClayCard>
          ) : null}

          <View style={styles.navRow}>
            {step > 0 ? (
              <ClayButton
                title="Back"
                variant="outline"
                icon={<ArrowLeft size={16} color={COLORS.ivoryCard} />}
                onPress={() => navigateToStep(step - 1)}
                style={styles.navBtn}
              />
            ) : (
              <View style={styles.navBtn} />
            )}

            {step < 4 ? (
              <ClayButton
                title="Continue"
                variant="ivory"
                icon={<ArrowRight size={16} color={COLORS.cherry} />}
                onPress={handleNext}
                style={styles.navBtn}
              />
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <BiometricLivenessCamera
        visible={faceCameraOpen}
        mode="registration"
        defaultCameraFacing="front"
        onClose={() => setFaceCameraOpen(false)}
        onComplete={(result) => void handleFaceComplete(result)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  backToLoginBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  backToLoginText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  stepperBar: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.ivoryInputBorder,
  },
  stepperInner: {
    position: 'relative',
    width: '100%',
  },
  stepperTrackWrap: {
    position: 'absolute',
    top: 21,
    left: '10%',
    right: '10%',
    height: 2,
    zIndex: 0,
  },
  stepperTrackBg: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.full,
  },
  stepperTrackFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: '100%',
    backgroundColor: COLORS.cherry,
    borderRadius: RADII.full,
  },
  stepperNodesRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    zIndex: 1,
  },
  stepTouchWrap: {
    flex: 1,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 2,
    gap: 4,
  },
  stepTouchPressed: {
    opacity: 0.78,
  },
  stepRing: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepRingActive: {
    backgroundColor: 'rgba(103, 6, 38, 0.14)',
  },
  stepCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleDone: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherry,
  },
  stepCircleCurrent: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.cherry,
  },
  stepCircleUpcoming: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryInputBorder,
  },
  stepNumberText: {
    fontSize: 12,
    fontWeight: '800',
  },
  stepNumberCurrent: {
    color: COLORS.cherry,
  },
  stepNumberUpcoming: {
    color: COLORS.ivorySubtleInk,
  },
  stepLabel: {
    fontSize: 11,
    textAlign: 'center',
  },
  stepLabelCurrent: {
    color: COLORS.cherry,
    fontWeight: '800',
  },
  stepLabelDone: {
    color: COLORS.cherry,
    fontWeight: '700',
  },
  stepLabelUpcoming: {
    color: COLORS.ivorySubtleInk,
    fontWeight: '600',
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  stepStack: {
    gap: SPACING.md,
  },
  phaseCard: {
    gap: SPACING.sm + 4,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.ivoryHeadingInk,
  },
  sectionHint: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.ivorySubtleInk,
  },
  idCaptureWell: {
    gap: SPACING.sm + 2,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.lg,
    padding: SPACING.sm,
  },
  roleRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  roleCard: {
    flex: 1,
    minHeight: 104,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryInputBorder,
    padding: SPACING.md,
    gap: 6,
  },
  roleCardActive: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 2,
    borderColor: COLORS.cherry,
  },
  roleCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  roleIconBadge: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleIconBadgeActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherryDeep,
  },
  roleCheckBadge: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    backgroundColor: COLORS.cherry,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  roleCardTitleActive: {
    color: COLORS.cherry,
  },
  roleCardSub: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  roleCardSubActive: {
    color: COLORS.mutedCherry,
    fontWeight: '600',
  },
  responderSection: {
    gap: SPACING.sm,
    paddingTop: 4,
  },
  agencyList: {
    gap: SPACING.sm,
  },
  agencyChip: {
    minHeight: TOUCH_MIN + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  agencyChipActive: {
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 2,
  },
  agencyIconWrap: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agencyTextWrap: {
    flex: 1,
  },
  agencyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  agencyTitleActive: {
    color: COLORS.cherry,
  },
  agencySub: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  agencySubActive: {
    color: COLORS.ivoryInk,
    fontWeight: '600',
  },
  agencyActiveCheck: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryHeadingInk,
  },
  ivoryInput: {
    minHeight: TOUCH_MIN,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  idTypeGrid: {
    gap: SPACING.sm,
  },
  idTypeChip: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  idTypeChipActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherryDeep,
  },
  idTypeText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  idTypeTextActive: {
    color: COLORS.ivoryCard,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.sm + 4,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  statusBoxError: {
    backgroundColor: COLORS.lightRoseBg,
    borderColor: COLORS.lightRoseBorder,
  },
  statusBoxSuccess: {
    backgroundColor: COLORS.lightSuccessBg,
    borderColor: COLORS.lightSuccessBorder,
  },
  statusBoxInfo: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.ivoryInputBorder,
  },
  statusBoxText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.cherry,
  },
  statusBoxTextError: {
    color: COLORS.lightRoseInk,
  },
  statusBoxTextSuccess: {
    color: COLORS.lightSuccessInk,
  },
  unlockedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  twoColStack: {
    flexDirection: 'column',
  },
  halfCol: {
    flex: 1,
    gap: 6,
  },
  ivoryInputError: {
    borderColor: COLORS.errorContainer,
    borderWidth: 1.5,
  },
  inlineErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.lightRoseBg,
    borderWidth: 1,
    borderColor: COLORS.lightRoseBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.lightRoseInk,
  },
  optionalToggleBtn: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  optionalToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  barangayChips: {
    gap: SPACING.xs + 2,
    paddingVertical: 4,
  },
  barangayChip: {
    minHeight: TOUCH_MIN,
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
  },
  barangayChipActive: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherryDeep,
  },
  barangayChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivoryInk,
  },
  barangayChipTextActive: {
    color: COLORS.ivoryCard,
  },
  faceSummaryBox: {
    gap: 6,
  },
  faceSummaryTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  faceSummarySub: {
    fontSize: 12,
    color: COLORS.ivorySubtleInk,
  },
  faceScoreText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  inputRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  inputRowWithToggle: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs,
  },
  inputRowField: {
    flex: 1,
    minHeight: TOUCH_MIN,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.ivoryInk,
  },
  eyeButton: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strengthBox: {
    gap: 6,
  },
  strengthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  strengthMeta: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.ivorySubtleInk,
  },
  strengthBadge: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  strengthTrack: {
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: COLORS.ivoryBeige,
    overflow: 'hidden',
  },
  strengthFill: {
    height: '100%',
    borderRadius: RADII.full,
  },
  legalSection: {
    gap: SPACING.sm,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    padding: SPACING.sm + 4,
  },
  legalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  legalTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  legalTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  acceptBothBtn: {
    minHeight: TOUCH_MIN,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1,
    borderColor: COLORS.cherry,
  },
  acceptBothText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  consentBox: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm + 2,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryInputBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  consentBoxActive: {
    backgroundColor: COLORS.ivoryWell,
    borderColor: COLORS.cherry,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.cherry,
    backgroundColor: COLORS.ivoryCard,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: {
    backgroundColor: COLORS.cherry,
    borderColor: COLORS.cherry,
  },
  consentText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.ivoryInk,
  },
  consentTag: {
    fontWeight: '800',
    color: COLORS.cherry,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  reviewTextWrap: {
    flex: 1,
    gap: 2,
  },
  reviewLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  reviewValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ivoryInk,
  },
  editLink: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editLinkText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.cherry,
  },
  navRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  navBtn: {
    flex: 1,
  },
});

export default RegisterScreen;
