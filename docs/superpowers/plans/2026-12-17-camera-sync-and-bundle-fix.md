# Emulator Webcam Sync, USB/Wireless Camera Enablement & Bundle Corruption Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Link laptop `webcam0` to Android Emulator Front/Back cameras, add Front/Back camera enablement + verification in both USB (`Option 9`) and Wireless (`Option 8`) launcher menus, harden camera lens switching in `src/components/Vision/`, and eliminate the Redmi `BridgelessReactNativeDevBundle.js` corruption (`326333:84:non-terminated string`).

**Architecture:** Extract a focused PowerShell provisioning module (`scripts/launcher/CameraAndBundle.ps1`) dot-sourced by `preview-mobile.ps1`, integrate it into `AndroidPreview.ps1` and `DeviceConnectivity.ps1`, add `CameraView` remount-safe switching to the 3 Vision modals, and validate with PowerShell AST checks, `npm run typecheck`, live emulator boot, and live Redmi phone verification.

**Tech Stack:** Windows PowerShell 5.1, Android SDK (`emulator.exe`, `adb.exe`), React Native 0.88 / Expo ~58 (`expo-camera`), TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-17-camera-sync-and-bundle-fix-design.md`

## Global Constraints

- PowerShell 5.1 compatible syntax only (`;`, `$LASTEXITCODE`, zero ternary `?:` or `&&`).
- Do NOT put executable test logic in `scripts/launcher/*.ps1`; put verification harness in `scripts/Verify-CameraAndLauncher.ps1`.
- TypeScript: strict types (zero `any`), universal arrow lambdas (`=>`), zero emojis anywhere in code/comments/UI.
- Never use `pm clear` when purging dev bundles; delete only `files/BridgelessReactNativeDevBundle.js` and `cache/http*` via `run-as ph.gov.katipunan.resqtrack`.

---

### Task 1: Create Shared `scripts/launcher/CameraAndBundle.ps1`

**Files:**
- Create: `scripts/launcher/CameraAndBundle.ps1`
- Test: `scripts/Verify-CameraAndLauncher.ps1` (created in Task 4)

**Interfaces:**
- Consumes globals defined by `preview-mobile.ps1`: `$sdk`, `$emulatorExe`, `$adbExe`, `$avdName`, `$appPackageId`
- Produces:
  - `Get-HostWebcamList` -> `PSCustomObject[]` (`Label`, `Name`, `Format`)
  - `Sync-EmulatorCameraConfig [-AvdName <string>] [-FrontMode <string>] [-BackMode <string>]` -> `PSCustomObject` (`Front`, `Back`, `WebcamLabel`, `WebcamName`, `Changed`, `ConfigPath`)
  - `Get-DeviceCameraHardwareReport -Serial <string>` -> `PSCustomObject` (`Serial`, `Model`, `FrontCount`, `BackCount`, `CameraIds`, `CameraPermissionGranted`, `AppOpsMode`, `SensorPrivacyBlocked`)
  - `Enable-DeviceCameras -Serial <string> [-QuietOnSuccess]` -> `PSCustomObject` (report object)
  - `Clear-PhoneCorruptedDevBundle -Serial <string> [-Quiet]` -> `[bool]`
  - `Get-PcLanIpv4Address` -> `[string]`
  - `Set-PhoneMetroDebugHost -Serial <string> [-DebugHost <string>]` -> `[void]`
  - `Show-CameraAndWebcamManagerMenu` -> `[void]`

- [ ] **Step 1:** Implement `scripts/launcher/CameraAndBundle.ps1` covering AVD `config.ini` INI key upsert, `emulator -webcam-list` parsing, `dumpsys media.camera` + `pm grant android.permission.CAMERA` + `appops set CAMERA allow`, non-destructive `run-as` bundle purge, LAN IPv4 detection (`10.0.0.104` style Wi-Fi first), and interactive `[C]` submenu (`Sync Front+Back -> webcam0`, `Front=webcam0 / Back=virtualscene`, `Restart running emulator with synced webcam`, `Verify & enable connected phone cameras`).
- [ ] **Step 2:** Verify PowerShell 5.1 AST parse reports 0 errors on `CameraAndBundle.ps1`.

---

### Task 2: Integrate Camera & Bundle Engine into `AndroidPreview.ps1`, `DeviceConnectivity.ps1`, and `preview-mobile.ps1`

**Files:**
- Modify: `scripts/launcher/AndroidPreview.ps1:33-80,392-473`
- Modify: `scripts/launcher/DeviceConnectivity.ps1:127-185,273-386,470-588`
- Modify: `preview-mobile.ps1:66-113`

**Interfaces:**
- Consumes all Task 1 functions from `CameraAndBundle.ps1`.
- Produces:
  - `Start-ExpoMetro [-ClearCache] [-HostMode 'localhost'|'lan']` in `AndroidPreview.ps1`
  - Emulator boots pass `-camera-front <front> -camera-back <back>` synced via `Sync-EmulatorCameraConfig`
  - Option `[8]` Wireless menu `[7] Enable & Verify Front & Back Cameras + Purge Corrupted Dev Bundle`
  - Option `[9]` USB menu `[7] Enable & Verify Front & Back Cameras + Purge Corrupted Dev Bundle`
  - Main Menu `[C]` Laptop Webcam Sync & Camera Manager

- [ ] **Step 1:** Update `AndroidPreview.ps1` (`Connect-AndroidPreviewDevice`, `Connect-ExistingBuiltEmulatorOnly`, `Configure-AdbPortsAndGps`, `Start-ExpoMetro` `-HostMode`) so emulator launches sync & pass `-camera-front`/`-camera-back`, port setup auto-enables `CAMERA` permission, and Metro supports `--host lan`.
- [ ] **Step 2:** Update `DeviceConnectivity.ps1` (`Invoke-LaunchOnSpecificPhysicalDevice`, `Show-WirelessDebugMenu`, `Show-UsbConnectorDebugMenu`) so physical phone launches call `Enable-DeviceCameras`, `Clear-PhoneCorruptedDevBundle`, offer LAN Wi-Fi (`--host lan`) vs USB `localhost` delivery (auto-configuring `debug_http_host`), and expose `[7]` Camera Enable/Verify + Bundle Purge in both Option 8 and Option 9.
- [ ] **Step 3:** Add `[C]` menu item and `-CameraSync` switch to `preview-mobile.ps1`.
- [ ] **Step 4:** Run AST parse across all `.ps1` launcher scripts (`0` syntax errors).

---

### Task 3: Harden Mobile Vision Camera Lens-Flip & Error Messages

**Files:**
- Modify: `src/components/Vision/BiometricLivenessCamera.tsx:165-185,400-415`
- Modify: `src/components/Vision/AntiSpoofIncidentCamera.tsx:196-215,498-510`
- Modify: `src/components/Vision/GovIdCaptureCard.tsx:73-95,228-260`

**Interfaces:**
- Consumes `expo-camera` `CameraView` (`facing`, `onCameraReady`).
- Produces safe lens remount cycle (`isSwitchingLens` + `key={`cam-${cameraFacing}`}`) preventing single-webcam HAL lock contention on Android Emulator when toggling Front <-> Back, plus accurate `'Front camera is not mounted.'` / `'Back camera is not mounted.'` errors.

- [ ] **Step 1:** Update `BiometricLivenessCamera.tsx` with `isSwitchingLens` 150ms remount guard, `key={`biometric-cam-${cameraFacing}`}`, and dynamic Front/Back error message.
- [ ] **Step 2:** Update `AntiSpoofIncidentCamera.tsx` and `GovIdCaptureCard.tsx` with matching `isSwitchingLens` remount guard and `key`.
- [ ] **Step 3:** Run `npm run typecheck` (`0` errors).

---

### Task 4: Update `PREVIEWDEVMOBILE.md` & Add Verification Harness

**Files:**
- Modify: `PREVIEWDEVMOBILE.md`
- Create: `scripts/Verify-CameraAndLauncher.ps1`

**Interfaces:**
- Consumes all scripts in `scripts/launcher/` & `preview-mobile.ps1`.
- Produces AST parse validator + dot-source export check (`Verify-CameraAndLauncher.ps1`) + updated user documentation.

- [ ] **Step 1:** Create `scripts/Verify-CameraAndLauncher.ps1` asserting 0 AST parse errors across `preview-mobile.ps1` and `scripts/launcher/*.ps1`, verifying all new functions exist cleanly, and verifying `config.ini` INI updater logic on a temp file.
- [ ] **Step 2:** Document Emulator Laptop Webcam Sync, USB/Wireless Front+Back Camera Enablement, and `326333:84:non-terminated string` bundle corruption recovery in `PREVIEWDEVMOBILE.md`.
- [ ] **Step 3:** Run `scripts/Verify-CameraAndLauncher.ps1`, `npm run typecheck`, then verify live on attached Redmi (`byfajj6t7t45uwau`) + synced Emulator (`ResQTrack_Pixel8_API37`).
