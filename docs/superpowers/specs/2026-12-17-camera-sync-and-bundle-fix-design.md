# ResQTrack Mobile Camera Sync & Physical Bundle Reliability Design

**Date:** 2026-12-17  
**Target Workspace:** `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2`  
**AVD Target:** `ResQTrack_Pixel8_API37` (`C:\Users\Mervin\.android\avd\ResQTrack_Pixel8_API37.avd\config.ini`)  
**Package ID:** `ph.gov.katipunan.resqtrack`

---

## 1. Problem Statement & Verified Root Causes

1. **Physical Phone Bundle Corruption (`[runtime not ready]: Compiling JS failed: 326333:84:non-terminated string`)**
   - Full PC Metro bundle (`13,331,460` bytes) compiles with `hermesc.exe` exit code `0`.
   - Byte comparison against `files/BridgelessReactNativeDevBundle.js` (`13,331,460` bytes) on Redmi Note 12 Pro 5G (`byfajj6t7t45uwau`) showed two 8-byte corruptions introduced mid-stream over USB (`adb reverse tcp:8081`): offsets `11124660..11124667` (`../createLucideIcon.mjs` -> `../createLucideIc1 0 0 \fH`) and `11489204..11489211` (`_interopDefault` -> `_inter?????K??t`).
   - Once written, `files/BridgelessReactNativeDevBundle.js` persists on the phone across reloads unless purged or replaced cleanly via Wi-Fi LAN Metro (`--host lan`).

2. **Emulator Not Linked to Laptop Webcam**
   - `ResQTrack_Pixel8_API37.avd/config.ini` currently uses `hw.camera.back=virtualscene` and `hw.camera.front=emulated`.
   - Host hardware reports `Camera 'Acer FHD User Facing'` as `webcam0` (`NV12`) via `emulator.exe -avd ResQTrack_Pixel8_API37 -webcam-list`.
   - Launcher scripts neither sync `config.ini` nor pass `-camera-front webcam0 -camera-back webcam0`.

3. **Physical Phone USB (`Option 9`) & Wireless (`Option 8`) Lack Camera Enablement Actions**
   - Neither menu detects hardware `Front` / `Back` cameras via `dumpsys media.camera`, grants runtime `CAMERA` permission + `appops CAMERA allow`, inspects `sensor_privacy`, nor purges poisoned dev bundles before Metro launch.
   - Note on OS/hardware reality: non-rooted Android phones expose their own built-in Front and Back Camera2 hardware sensors (`adb` cannot mount a Windows PC webcam into a real phone's `/dev/video*` HAL); the emulator maps the laptop `webcam0` to Front and Back.

4. **Mobile Camera Lens-Flip Safety on Single-Webcam Emulators**
   - `BiometricLivenessCamera`, `AntiSpoofIncidentCamera`, and `GovIdCaptureCard` mount `<CameraView>` without a `facing` key remount guard (`key={`cam-${cameraFacing}`}`), which can hold a single-webcam `webcam0` session open briefly during `front <-> back` switches. `BiometricLivenessCamera.tsx` also hardcodes `'Front camera is not mounted.'` regardless of active lens.

---

## 2. Architecture & Component Responsibilities

### 2.1 Shared PowerShell Module: `scripts/launcher/CameraAndBundle.ps1`
Cleanly dot-sourced by `preview-mobile.ps1`. Provides:
- `Get-HostWebcamList`: parses `emulator.exe -avd $avdName -webcam-list` (`Label`, `Name`, `Format`).
- `Sync-EmulatorCameraConfig`: sets `hw.camera.front` (`webcam0` when detected, fallback `emulated`) and `hw.camera.back` (`webcam0` when `-BackMode 'webcam0'`, or `'virtualscene'` when `-BackMode 'virtualscene'`; default `'webcam0'` when webcam exists) in AVD `config.ini`. Returns `[PSCustomObject]@{ Front; Back; WebcamLabel; WebcamName; Changed }`.
- `Get-DeviceCameraHardwareReport`: runs `adb -s $Serial shell dumpsys media.camera`, `appops get`, `dumpsys package` permission check, and `dumpsys sensor_privacy` to report `FrontCount`, `BackCount`, `CameraPermissionGranted`, `AppOpsMode`, `SensorPrivacyBlocked`, `Model`.
- `Enable-DeviceCameras`: grants `android.permission.CAMERA` (`pm grant`), sets `appops set $appPackageId CAMERA allow`, prints `Front` & `Back` hardware readiness + Xiaomi/HyperOS permission hints when needed. Supports `-QuietOnSuccess`.
- `Clear-PhoneCorruptedDevBundle`: purges `files/BridgelessReactNativeDevBundle.js` and `cache/http*` inside `$appPackageId` via `run-as` (preserving SQLite/SecureStore/AsyncStorage session data).
- `Get-PcLanIpv4Address`: dynamically selects active Wi-Fi/Ethernet IPv4 address (excluding `Loopback`, `vEthernet`, `WSL`, `Hyper-V`, `Bluetooth`, `Local Area Connection*` hotspot, `169.254.*`).
- `Write-PhoneDebugHttpHost`: writes `$appPackageId`'s `shared_prefs/${appPackageId}_preferences.xml` `debug_http_host` key cleanly via `run-as` when switching between USB (`localhost:8081` or cleared) and Wi-Fi LAN (`<PcIp>:8081`).

### 2.2 Launcher & Menu Wiring (`AndroidPreview.ps1`, `DeviceConnectivity.ps1`, `preview-mobile.ps1`)
- Emulator launch paths (`Connect-AndroidPreviewDevice`, `Connect-ExistingBuiltEmulatorOnly`) call `Sync-EmulatorCameraConfig` and pass `-camera-front`, `-camera-back` to `emulator.exe`. If an emulator is already running without `webcam0` synced and user selects sync, support clean relaunch.
- `Configure-AdbPortsAndGps` calls `Enable-DeviceCameras -Serial $serial -QuietOnSuccess` on every attached emulator/phone.
- `Invoke-LaunchOnSpecificPhysicalDevice` (used by both `Option 8` Wireless & `Option 9` USB):
  1. Calls `Enable-DeviceCameras -Serial $Serial`
  2. Calls `Clear-PhoneCorruptedDevBundle -Serial $Serial`
  3. Offers transport choice: `[W] Wi-Fi LAN Metro (--host lan, immune to USB chunk corruption — Recommended)` vs `[U] USB Tunnel (adb reverse tcp:8081)`, updating `debug_http_host` cleanly (`<LanIp>:8081` vs removing override for `localhost:8081`) and ensuring `New-NetFirewallRule` tip if Wi-Fi chosen.
- **Wireless Debug Menu (`Option 8`):** adds `[7] Enable & Verify Front & Back Cameras + Purge Corrupted Dev Bundle (Wi-Fi Phone)`.
- **USB Connector Menu (`Option 9`):** adds `[7] Enable & Verify Front & Back Cameras + Purge Corrupted Dev Bundle (USB Phone)`.
- **Main Menu (`preview-mobile.ps1`):** adds `[C] Link Laptop Webcam (webcam0) to Emulator Front/Back & Verify Device Cameras`.

### 2.3 Mobile App Vision Components (`src/components/Vision/`)
- Shared clean lens-remount state pattern across `BiometricLivenessCamera.tsx`, `AntiSpoofIncidentCamera.tsx`, and `GovIdCaptureCard.tsx`:
  - Briefly toggles `isSwitchingLens` (`140ms`) + uses `key={`camera-${cameraFacing}`}` so native Android `CameraView` closes its active Camera2 stream before binding the swapped lens (`webcam0` single-webcam safety).
  - `BiometricLivenessCamera.tsx` replaces hardcoded `'Front camera is not mounted.'` with `${cameraFacing === 'front' ? 'Front' : 'Back'} camera is not mounted.`.
  - All arrow functions (`=>`), zero `any`, zero emojis preserved.

### 2.4 Documentation & Verification
- Update `PREVIEWDEVMOBILE.md` with Emulator Webcam Sync, USB/Wireless Front+Back Camera Enablement, and Bundle Corruption recovery instructions.
- Add standalone `scripts/Verify-CameraAndLauncher.ps1` (outside `scripts/launcher/` so `preview-mobile.ps1` never executes tests during menu load) to run AST parse validation + contract self-checks across all launcher modules.

---

## 3. Global Constraints
- Zero `any`, 100% arrow lambdas (`=>`) in TypeScript edits, zero emojis in source/scripts/UI copy.
- Never run unit/verification scripts inside `scripts/launcher/*.ps1` top-level scope (`preview-mobile.ps1` dot-sources every `.ps1` file there).
- Preserve all user login/session state on phone during `Clear-PhoneCorruptedDevBundle` (never run `pm clear`; only unlink `files/BridgelessReactNativeDevBundle.js` & HTTP cache).
- Windows PowerShell 5.1 syntax only in all `.ps1` files (no `&&`/`||`, explicit `try/finally`, compatible cmdlets).
