# PREVIEWDEVMOBILE — Run, Update, Hard Refresh & Build ResQTrack Mobile Without Android Studio

This guide explains how to launch the standalone **Pixel 8 Android Emulator** directly on Windows (no Android Studio IDE needed), keep **ResQTrackMobileV2** live-updating during development, perform hard refreshes or full clean rebuilds, and build standalone APKs connected to the Dockerized `ResQ` C# .NET 10 backend.

---

## 1. Prerequisites (Already Configured)

- **JDK 17:** `C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot` (`JAVA_HOME`)
- **Android SDK & Emulator:** `%LOCALAPPDATA%\Android\Sdk` (`ANDROID_HOME`)
- **Prebuilt Pixel 8 AVD:** `ResQTrack_Pixel8_API37` (`480x960` compact single display, `240 dpi`, `swiftshader_indirect` GPU, `-no-snapshot` cold boot, Google Play API 37, WHPX accelerated)
- **Docker Backend (`ResQ`):** Running on `http://127.0.0.1:1999` (reachable inside the Android Emulator at **`http://10.0.2.2:1999`** or `http://127.0.0.1:1999` via `adb reverse`)

---

## 2. Interactive Console Launcher & Quick Command Cheat Sheet (`ResQTrackMobileV2`)

Double-clicking **`ResQTrackMobileV2\preview-mobile.bat`** or running **`npm run preview:menu`** (or **`.\preview-mobile.ps1`** with no flags) opens the **Interactive Console Launcher** and prompts you to choose an option before proceeding:

```text
  [1] Preview Test Run Dev
      Launch emulator/device, bridge ports 8081 & 1999, live Metro Hot Reload
  [2] Hard Refresh
      Force-stop app, clear Metro cache (--clear), relaunch
  [3] Rebuild then Preview Test Run Dev
      Choose x86_64 fast emulator APK, universal phone+emulator APK,
      hard clean rebuild, or standalone release APK
  [4] CLI User Creation & ResQ\CommandStart Terminal (PowerShell / CMD)
      Launch or run CommandStart manage.ps1 / manage.bat and Docker CLI user commands
  [5] Run Verification Tests
      dotnet test (230 Backend tests) + npm run typecheck + expo-doctor + bundle export
  [6] Exit (also [0] exits cleanly)
  [7] See Tables and Rows Interaction in the Same Shared Database
      Inspect ResQTrackDb inside resqtrack-postgres-primary (live row counts,
      masked rows, search/refresh across Web + Mobile + CLI data)
  [8] Wireless Debug Connectivity (Real Android Device)
      Runs Stack Pre-Flight Health FIRST, tests Internet + Router + Phone Wi-Fi latency/jitter/loss,
      pairs (adb pair) & connects (adb connect), bridges 8081/1999,
      auto-notifies if Developer Mode / Wireless Debugging is disabled + exact click steps,
      and offers [9] Live Backend / API / Login / DB Monitor Window (incl. DB Account Check)
  [9] USB Connector Connectivity (Real Android Device)
      Runs Stack Pre-Flight Health + tcp:1999 reverse tunnel verification FIRST,
      provides Live 2-second Watch Mode + ADB/Windows USB hardware detector,
      and offers [9] Live Backend / API / Login / DB Monitor Window (Real-Time Logs)
  [0 / O] Launch Emulator + Run Latest Build (Recommended for Latest Full Code)
      Reuses running/existing Pixel 8 AVD (or boots built AVD), runs tsc --noEmit, compiles a
      fresh x86_64 Debug APK, clears port 8081 Metro cache, reinstalls & launches the fresh app
  [C] Camera & Webcam Manager (Emulator webcam0 / VirtualScene + Phone Camera & Bundle Fix)
      Inspect host laptop webcam (`Acer FHD User Facing`), sync `hw.camera.front` / `hw.camera.back`
      to `webcam0` or `virtualscene`, verify real-device cameras, or purge corrupted Metro bundles
  [M] Live Backend, Docker, API Request/Response & DB Monitor Window
      Opens a separate real-time monitor window streaming Docker stack status, backend HTTP
      requests/responses, login/auth verification, and shared PostgreSQL DB telemetry
  [H] Check Docker, Web Apps, Backend Server & Database Health Now
      Runs immediate Pre-Flight Stack Health + optional email/role lookup in PostgreSQL "Users"
```

**Launcher File Structure (`preview-mobile.bat` -> `preview-mobile.ps1` -> `scripts\launcher\{AndroidPreview.ps1, CameraAndBundle.ps1, CliAndCommandStart.ps1, SharedDbBrowser.ps1, DeviceConnectivity.ps1, StackAndApiMonitor.ps1}`):**
- `preview-mobile.bat` -> `preview-mobile.ps1`: Thin entry point, SDK/JDK/Gradle setup, main menu `[1]`-`[9]`, `[0/O]`, `[C]`, `[M]`, `[H]`, and CLI flag dispatch (`wireless` / `usb` / `o` / `fresh` / `-LiveMonitor`).
- `scripts\launcher\AndroidPreview.ps1`: Docker `:1999` check, ADB/emulator bridge + GPS lock, Gradle daemon lock guard before `prebuild --clean`, Gradle builds, Metro (`adb reverse` or Wi-Fi LAN `[W]`), and verification tests.
- `scripts\launcher\CameraAndBundle.ps1`: Host webcam detection (`webcam0`), AVD `config.ini` camera sync, real-device camera hardware/permission checks (`dumpsys media.camera`, `pm grant`, `appops`), corrupted `BridgelessReactNativeDevBundle.js` purge, and PC LAN IPv4 / Metro `--host lan` helpers.
- `scripts\launcher\DeviceConnectivity.ps1`: Option `[8]` Wireless Debugging and Option `[9]` USB Connector Debugging with Pre-Flight Stack Health first, Developer Mode disabled alerts, step-by-step phone instructions, Option `[7]` camera + bundle recovery tools, and Option `[9]` Live Backend/API/DB Monitor launch (plus monitor prompt before Metro on device launch).
- `scripts\launcher\StackAndApiMonitor.ps1` & `scripts\Live-BackendMonitorWindow.ps1`: Unified Pre-Flight Stack Health (`Get-ResQStackHealthSnapshot`, `Show-ResQStackPreFlightReport`), PostgreSQL `"Users"` login verification (`Find-ResQDatabaseAccount`), and the standalone real-time Backend / API / Login / DB monitor window (`Start-LiveBackendMonitorWindow`).
- `scripts\launcher\CliAndCommandStart.ps1` & `SharedDbBrowser.ps1`: `ResQ\CommandStart` (`manage.ps1` / `manage.bat`) CLI flows and masked `ResQTrackDb` inspector.

### Direct One-Line Shortcuts (Skip the Interactive Menu)

Run in `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2`:

```powershell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
```

| Goal | Command | When to Use |
| :--- | :--- | :--- |
| **Open Interactive Launcher Menu** | `npm run preview:menu` *(or double-click `preview-mobile.bat` / `.\preview-mobile.ps1`)* | Choose `[1]`-`[9]`, `[O]` Fresh Emulator Build, `[M]` Live Monitor, `[H]` Stack Health (`[0]`/`[6]` exits) interactively |
| **Open Live Backend/API/DB Monitor** | `.\preview-mobile.ps1 -LiveMonitor` | Opens the separate real-time Docker, API Request/Response, Login & PostgreSQL DB Monitor window directly |
| **Fresh App Build + Existing Emulator (`[O]`)** | `.\preview-mobile.bat o` *(or `npm run preview:fresh`)* | Reuses/boots your existing Pixel 8 AVD, compiles a fresh `x86_64` APK, clears Metro `8081`, reinstalls & launches |
| **Start Emulator + Live Dev Preview (Direct)** | `npm run preview:emulator` | Direct `-DevRun` without stopping at the menu: opens Pixel 8 emulator, bridges `8081` & `1999`, starts live Fast Refresh |
| **Hard Refresh JS / Clear Metro Cache** | `npm run preview:refresh` | Force-stops app, clears Metro cache (`--clear`), relaunches when screens look stale or imports changed |
| **Rebuild Debug APK + Refresh** | `npm run preview:rebuild` | Added/changed npm packages, `app.json`, icons, or Android permissions (universal multi-ABI APK) |
| **Fast Emulator-Only Rebuild (`x86_64`)** | `npm run preview:rebuild:fast` *(or `npm run build:apk:emulator`)* | 4x faster local APK compile by skipping `armeabi-v7a` / `arm64-v8a` / `x86` |
| **Full Hard Rebuild + Cold Boot** | `npm run preview:hard-rebuild` | Major native/Gradle errors; wipes & regenerates `android/`, cleans Gradle, cold-boots AVD |
| **Build Debug APK Only** | `npm run build:apk:debug` | Compiles `android\app\build\outputs\apk\debug\app-debug.apk` |
| **Build Standalone Release APK** | `npm run build:apk:release` | Compiles `android\app\build\outputs\apk\release\app-release.apk` (works with **no** Metro terminal!) |
| **TypeScript Verification** | `npm run typecheck` | Verifies zero TypeScript errors (`tsc --noEmit`) |

### Menu Option `[4]`: CLI User Creation & `ResQ\CommandStart` Terminal (PowerShell / CMD)

Option `[4]` bridges directly to the `ResQ` Unified Management Engine and Docker CLI user-provisioning tools. Full reference files:
- `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ\CommandStart\install_requirements.ps1` (1-click host dependency & DB setup)
- `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ\CommandStart\manage.ps1` (Unified PowerShell management console)
- `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ\CommandStart\manage.bat` (CMD / double-click launcher for `manage.ps1`)
- `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ\FRESHSTARTDOCKER.md` (Full Docker & CLI account/migration playbook)

**Run the `CommandStart` Console (PowerShell or CMD):**
```powershell
# PowerShell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ\CommandStart"
.\manage.ps1
```
```cmd
:: CMD (or double-click manage.bat)
cd /d "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ\CommandStart"
manage.bat
```

**Direct Backend CLI Account & Database Commands (from `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ`):**
```powershell
# 1. Create Superadmin (Option 1 Default or Option 2 Custom; CLI-protected in Web UI)
docker compose exec -it resqtrack-backend dotnet Backend.dll createsuperadmin

# 2. Create Responders (1 = RHU/MEDICS, 2 = BFP/FIRE, 3 = PNP/POLICE)
docker compose exec -it resqtrack-backend dotnet Backend.dll createresponders

# 3. Create Civilians
docker compose exec -it resqtrack-backend dotnet Backend.dll createcivilians

# 4. List all accounts stored in ResQTrackDb
docker compose exec resqtrack-backend dotnet Backend.dll listcliusers

# 5. Edit any Admin, Responder (1 RHU / 2 BFP / 3 PNP), or Civilian (includes search & password reset)
docker compose exec -it resqtrack-backend dotnet Backend.dll useredit

# 6. Delete a single user or ALL users in a category (with Admin password verification)
docker compose exec -it resqtrack-backend dotnet Backend.dll userdelete

# 7. Apply EF Core migrations & schema reconciliation to PostgreSQL ResQTrackDb
docker compose exec resqtrack-backend dotnet Backend.dll updatedatabase
```
*(If containers are stopped, use `docker compose run --rm resqtrack-backend <command>` after starting `resqtrack-db-primary`, or invoke shortcuts via `.\start.ps1` / `CommandStart\manage.ps1`.)*

### Menu Option `[5]`: Run Verification Tests

Option `[5]` runs the full cross-stack verification pipeline:
1. **Backend test suite (`dotnet test`):** Runs all **230** Backend tests under `ResQ`.
2. **Mobile TypeScript check:** `npm run typecheck` (`tsc --noEmit`).
3. **Expo environment diagnostics:** `npx expo-doctor`.
4. **Bundle export verification:** Verifies clean Metro JS bundle export (`npx expo export --platform android`).

### Menu Option `[7]`: Shared Database Inspector (`ResQTrackDb` inside `resqtrack-postgres-primary`)

Web (`:1996`, `:1997`, `:1998`), Mobile (`ResQTrackMobileV2`), and CLI (`CommandStart` / `Backend.dll`) all read and write to the **same shared PostgreSQL database** (`ResQTrackDb` inside container `resqtrack-postgres-primary`).

Option `[7]` in `preview-mobile.bat` / `npm run preview:menu` opens an interactive database inspector that:
- Lists all tables in `ResQTrackDb` with live row counts
- Views rows with sensitive columns masked for safe console inspection
- Lets you search and refresh live records across Web + Mobile + CLI activity

**Manual `psql` Commands in PowerShell / CMD:**
```powershell
# List all tables in ResQTrackDb
docker exec resqtrack-postgres-primary psql -U postgres -d ResQTrackDb -c "\dt"

# Show live row counts per table
docker exec resqtrack-postgres-primary psql -U postgres -d ResQTrackDb -c "SELECT relname AS table_name, n_live_tup AS approx_rows FROM pg_stat_user_tables ORDER BY relname;"

# Inspect users across Web, Mobile, and CLI
docker exec resqtrack-postgres-primary psql -U postgres -d ResQTrackDb -c "SELECT ""Id"", ""Email"", ""Role"", ""Unit"", ""Status"", ""IdentityVerificationProvider"" FROM ""Users"" ORDER BY ""Id"";"

# Inspect recent reports / incidents
docker exec resqtrack-postgres-primary psql -U postgres -d ResQTrackDb -c "SELECT ""Id"", ""Title"", ""Category"", ""Status"", ""ClientRequestId"", ""CreatedAt"" FROM ""Reports"" ORDER BY ""CreatedAt"" DESC LIMIT 20;"

# Open an interactive psql shell
docker exec -it resqtrack-postgres-primary psql -U postgres -d ResQTrackDb
```

### Menu Options `[M]` & `[H]` and `[8]`/`[9]` Pre-Flight Stack Health + Live Monitor

Before debugging or launching on a physical device or emulator, use **`[H]`** (or automatic pre-flight inside **`[8]` Wireless Debug** and **`[9]` USB Connector**) and **`[M]`** (or **`[9]`** inside `[8]`/`[9]`):

1. **Pre-Flight Stack Health (`[H]`, plus automatic first check in `[8]` & `[9]` and before physical device install/launch):**
   - Verifies Docker containers, Web Apps (`:1996` Admin, `:1997` Responders, `:1998` Civilian), C# `.NET 10` Backend (`:1999/api/health`), and PostgreSQL (`ResQTrackDb`) are running—offering to start stopped stack services (`-OfferStartIfDown`) before you waste time debugging device connections.
   - In **USB `[9]`** and **Wireless `[8]`**, also checks the device's `adb reverse tcp:1999 tcp:1999` tunnel status alongside stack readiness.
   - Option `[H]` (and `[9]` inside Wireless `[8]`) also lets you verify a login account directly in the shared PostgreSQL `"Users"` table via `Find-ResQDatabaseAccount` (filter by email or role).
2. **Live Backend / API / Login / DB Monitor Window (`[M]`, `.\preview-mobile.ps1 -LiveMonitor`, or `[9]` inside `[8]`/`[9]`):**
   - Launches `scripts\Live-BackendMonitorWindow.ps1` in a separate PowerShell console so you can watch live backend container logs, API request/response traffic, login/auth attempts, and PostgreSQL state side-by-side while Metro runs in the main terminal.
   - When launching on a real phone via `[8]`/`[9]` (`Invoke-LaunchOnSpecificPhysicalDevice`), the launcher prompts **`Open separate Live Backend / API / DB Monitor window alongside app? [Y/N, default Y]`** right before starting Expo Metro.

---

## 3. Running & Updating the App During Active Development

### Case A: Editing TypeScript / React Native UI (`src/app/**`, `src/components/**`, `src/api/**`, `src/hooks/**`)
You do **NOT** need to rebuild the APK or restart the emulator.
1. Start Metro (if not already running from `preview-mobile.bat`):
   ```powershell
   cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
   adb reverse tcp:8081 tcp:8081
   adb reverse tcp:1999 tcp:1999
   npx expo start --port 8081
   ```
2. Edit and save any `.ts` / `.tsx` file — **Fast Refresh updates the emulator automatically in < 1 second**.
3. **Keyboard shortcuts inside the Metro terminal:**
   - Press **`r`** -> Force reload the app on the emulator
   - Press **`a`** -> Re-open/focus Android app
   - Press **`m`** -> Open React Native Dev Menu on the emulator (or press `Ctrl + M` inside the emulator window)
   - Press **`j`** -> Open React Native JS DevTools debugger

### Case B: Hard Refresh (When Metro Cache Is Stale)
If new routes, assets, or refactored imports do not appear:
```powershell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
npm run preview:refresh
```
Or manually:
```powershell
adb shell am force-stop ph.gov.katipunan.resqtrack
npx expo start --clear --port 8081
```
Then press `a` (or `adb shell monkey -p ph.gov.katipunan.resqtrack -c android.intent.category.LAUNCHER 1`).

### Case C: Native Rebuild (When Changing `app.json`, Icons, Permissions, or Installing Expo Packages)
Any change to native dependencies (`npx expo install ...`) or `app.json` requires regenerating native Android config and recompiling the APK:
```powershell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
npx expo prebuild --platform android
npm run preview:rebuild
```

### Case D: Full Hard Rebuild (Nuclear Clean Reset)
If Gradle caches, Kotlin autolinking, or the emulator snapshot are corrupted:
```powershell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
npm run preview:hard-rebuild
```
Equivalent manual steps:
```powershell
npx expo prebuild --platform android --clean
cd android
.\gradlew.bat --stop
.\gradlew.bat clean assembleDebug
cd ..
adb uninstall ph.gov.katipunan.resqtrack
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
npx expo start --clear --port 8081
```

---

## 4. Building Standalone APKs (Runs Without Any Metro Terminal)

### Local Release APK (No Cloud Needed)
```powershell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
.\preview-mobile.ps1 -ReleaseApk
```
Output APK:
`C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2\android\app\build\outputs\apk\release\app-release.apk`

Install manually onto any running emulator or USB Android phone:
```powershell
adb install -r "android\app\build\outputs\apk\release\app-release.apk"
```

### EAS Cloud APK (Optional)
```powershell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
npx eas-cli@latest build -p android --profile preview
```

---

## 5. Updating the `ResQ` C# .NET 10 Backend During Mobile Development

### After Editing C# Backend Code (`ResQ\Project system ENGINE\Backend\...`)
```powershell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ"
docker compose up -d --build resqtrack-backend
```

### Full Hard Rebuild of All Docker Containers
```powershell
cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ"
docker compose down
docker compose build --no-cache
docker compose up -d
```

### Verify Backend Health & Ports
```powershell
Invoke-RestMethod http://127.0.0.1:1999/api/health
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```

---

## 6. Manual Step-by-Step Emulator Launch (No Android Studio)

1. **Open Only the Pixel 8 Emulator Window:**
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd ResQTrack_Pixel8_API37 -netdelay none -netspeed full
   ```
2. **Bridge Ports & Set Katipunan GPS (New Terminal):**
   ```powershell
   adb wait-for-device
   adb reverse tcp:8081 tcp:8081
   adb reverse tcp:1999 tcp:1999
   adb emu geo fix 123.2842 8.5147
   ```
3. **Start Metro & Launch App:**
   ```powershell
   cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
   npx expo start --port 8081
   ```
   *(Press `a` in the Metro terminal to open `ResQTrack` on the emulator.)*

---

## 7. Test Accounts & Server Configuration Inside the App

On the Login screen, expand **Server Configuration** (or rely on automatic target resolution):
- **Android Emulator (`ResQTrack_Pixel8_API37`):** Auto-resolves to **`http://10.0.2.2:1999`** (Android Emulator's special host loopback alias to PC `127.0.0.1:1999`), or `http://127.0.0.1:1999` if `adb reverse tcp:1999 tcp:1999` is bridged.
- **Real Physical Phone (USB `[9]` or Wireless `[8]` with `adb reverse`):** Auto-resolves to **`http://127.0.0.1:1999`** over the `adb reverse tcp:1999 tcp:1999` tunnel (`10.0.2.2` only works inside an emulator, never on a physical phone). For an untethered Release APK without ADB, use `http://<YOUR_PC_WIFI_IP>:1999`.

| Role | Email | Password | Expected Mobile Behavior |
| :--- | :--- | :--- | :--- |
| **Civilian** | `resident.juan@resqtrack.gov.ph` | `CivilianSafe@2026!` | Opens Civilian SOS / Live Map / Report / My Reports / Profile |
| **RHU Medic** | `rhu.medic@resqtrack.gov.ph` | `RhuResponder@2026!` | Opens Responder 4-Tab Tactical Shell (`Incidents`, `Nav/GIS`, `Triage`, `Comms`) |
| **BFP Fire** | `bfp.fire@resqtrack.gov.ph` | `BfpResponder@2026!` | Opens Responder Shell scoped to `FIRE` + Hydrants |
| **PNP Police** | `pnp.patrol@resqtrack.gov.ph` | `PnpResponder@2026!` | Opens Responder Shell scoped to `PNP` + Electronic Blotter |
| **LDRRMO Admin** | `ldrrmo.admin@resqtrack.gov.ph` | `LdrrmoCommand@2026!` | **Blocked (`403 ADMIN_MOBILE_FORBIDDEN`)** — Web Portal `:1996` only |

---

## 8. Visual Testing & Hardware Simulation Controls

Use the floating toolbar on the right edge of the emulator window:
- **Camera Icon:** Take an instant PNG screenshot.
- **Rotate Icons:** Verify portrait / responsive layout scaling.
- **More (`...`) -> Location:** Simulate moving GPS across Katipunan barangays (`8.5147, 123.2842`) to verify the **1-BPM Distress Beacon** and **Nav/GIS** ETA updates.
- **More (`...`) -> Camera (VirtualScene):** Test `AntiSpoofIncidentCamera` and 4-pose `BiometricLivenessCamera`.
- **Offline Outbox Test (Terminal):**
  ```powershell
  adb shell svc wifi disable
  adb shell svc data disable
  # Submit an incident -> verify queued offline badge in Civilian Home
  adb shell svc wifi enable
  adb shell svc data enable
  ```
- **Capture Screenshot via Terminal (Windows PowerShell-safe):**
  ```powershell
  adb shell screencap -p /sdcard/screen.png
  adb pull /sdcard/screen.png .\screen.png
  ```

---

## 9. Real Android Phone Testing (Developer Mode: Wireless & USB Debugging)

> **Important for Physical Phones:** Real phones use ARM (`arm64-v8a` / `armeabi-v7a`) CPUs, **not** `x86_64`. Always build with `npm run build:apk:debug` or `npm run build:apk:release` — **do not** use `-EmulatorOnly` / `build:apk:emulator` for a physical phone.

### Step 0: Enable Developer Mode on Your Android Phone
1. Open **Settings -> About phone** *(on Samsung/Xiaomi: **Software information** / **Detailed info and specs**)*.
2. Tap **Build number** *(or **MIUI/HyperOS version** on Xiaomi/Redmi)* **7 times** until you see `"You are now a developer!"`.
3. Return to **Settings -> System -> Developer options** *(or **Additional settings -> Developer options**)*.

---

### Option A: USB Connector Debugging (Most Reliable + Works Across Different Networks)

1. Inside **Developer options**, enable **USB debugging**.
   - *(Xiaomi / POCO / Redmi phones)*: Also enable **Install via USB** and **USB debugging (Security settings)** so `adb install` and `adb reverse` are permitted.
2. Plug the phone into your Windows PC using a data-capable USB cable, switch USB mode to **File Transfer (MTP)** if prompted, and tap **Allow** *(check **Always allow from this computer**)* on the RSA fingerprint popup.
3. Confirm the phone appears in `adb`:
   ```powershell
   adb devices
   ```
   Copy your phone's serial (first column, e.g., `R58M1234ABC` — **not** `emulator-5554`).
4. Bridge **Metro (`8081`)** and the **Docker C# Backend (`1999`)** directly over USB (bypasses Wi-Fi & firewall restrictions):
   ```powershell
   $dev = "<YOUR_PHONE_SERIAL>"
   adb -s $dev reverse tcp:8081 tcp:8081
   adb -s $dev reverse tcp:1999 tcp:1999
   ```
5. Install the full multi-ABI Debug APK and launch live development:
   ```powershell
   cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
   npm run build:apk:debug
   adb -s $dev install -r "android\app\build\outputs\apk\debug\app-debug.apk"
   adb -s $dev shell monkey -p ph.gov.katipunan.resqtrack -c android.intent.category.LAUNCHER 1
   npx expo start --port 8081
   ```
6. Inside **ResQTrack** on the phone:
   - Expand **Server Configuration** on the Login screen and select **`USB Reverse (localhost)` (`http://127.0.0.1:1999`)**.
   - Save any `.ts` / `.tsx` file in `src/` to hot-reload live over USB (or press `r` in the Metro terminal to force reload).

---

### Option B: Wireless Debugging (No USB Cable, Android 11+)

1. Connect both your **PC** and **Android phone** to the **same Wi-Fi network** *(or connect the phone to your Windows PC Mobile Hotspot)*.
2. On the phone, go to **Settings -> Developer options -> Wireless debugging** and turn it **ON**, then tap directly on the **Wireless debugging** text to open its sub-screen.
3. **First-time pairing (`adb pair`):**
   - Tap **Pair device with pairing code** on the phone. Note the `IP address & Port` (e.g., `10.0.0.145:37129`) and the **6-digit pairing code**.
   - In PowerShell on your PC:
     ```powershell
     adb pair 10.0.0.145:37129
     # Enter the 6-digit Wi-Fi pairing code when prompted
     ```
4. **Connect ADB wirelessly (`adb connect`):**
   - Look at the main **Wireless debugging** screen on the phone for its main `IP address & Port` (this port differs from the pairing port, e.g., `10.0.0.145:41285`):
     ```powershell
     adb connect 10.0.0.145:41285
     adb devices
     ```
5. **Bridge Backend + Metro wirelessly:**
   - **Method B1 (Via `adb reverse` — recommended if you don't want to change Windows Firewall):**
     ```powershell
     $dev = "10.0.0.145:41285"
     adb -s $dev reverse tcp:8081 tcp:8081
     adb -s $dev reverse tcp:1999 tcp:1999
     ```
     Then choose **`http://127.0.0.1:1999`** under **Server Configuration** in the app.
   - **Method B2 (Direct LAN Wi-Fi — required for untethered Release APK with no ADB):**
     1. Check your PC's active Wi-Fi IPv4 address:
        ```powershell
        (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -match 'Wi-Fi' }).IPAddress
        ```
     2. Allow inbound TCP ports `1999` and `8081` in Windows Firewall *(run PowerShell once as Administrator)*:
        ```powershell
        New-NetFirewallRule -DisplayName "ResQTrack Dev Ports" -Direction Inbound -Protocol TCP -LocalPort 1999,8081 -Action Allow
        ```
     3. Inside the ResQTrack Login screen -> **Server Configuration**, enter `http://<YOUR_PC_WIFI_IP>:1999` (e.g., `http://10.0.0.104:1999`).
6. **Install & Run Dev Over Wi-Fi:**
   ```powershell
   cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
   npm run build:apk:debug
   adb -s $dev install -r "android\app\build\outputs\apk\debug\app-debug.apk"
   adb -s $dev shell monkey -p ph.gov.katipunan.resqtrack -c android.intent.category.LAUNCHER 1
   npx expo start --host lan --port 8081
   ```
7. **Or Install Standalone Release APK Wirelessly (Runs With Zero PC/Metro Terminal):**
   ```powershell
   cd "C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2"
   npm run build:apk:release
   adb -s $dev install -r "android\app\build\outputs\apk\release\app-release.apk"
   ```
   *(Point the app's Server Configuration to `http://<YOUR_PC_WIFI_IP>:1999` so only your Docker backend on `:1999` needs to stay running.)*

### Quick Phone Debugging Tips
- **Both Emulator & Phone plugged in at once?** Every `adb` command **must** specify `-s <SERIAL>` (from `adb devices`), otherwise `adb` fails with `error: more than one device/emulator`.
- **Disconnect wireless ADB when done:** `adb disconnect`
- **Reset hung ADB server:** `adb kill-server; adb start-server`

---

## 10. Camera Setup (Emulator `webcam0` & Real Phone Cameras) & Metro Bundle Recovery

### 10.1 Syncing Laptop Webcam (`webcam0`) to Android Emulator Front & Back Cameras

Use **Option `[C]` (Camera & Webcam Manager)** inside `preview-mobile.bat` / `npm run preview:menu` to inspect and bind your Windows laptop camera (for example, `Acer FHD User Facing`) to the `ResQTrack_Pixel8_API37` Android Emulator:

- **Automatic sync on launch:** Launching the emulator through **Option `[0]` / `[O]`** or **Option `[1]`** automatically syncs the emulator camera settings before booting the AVD.
- **How AVD camera mapping works (`%USERPROFILE%\.android\avd\ResQTrack_Pixel8_API37.avd\config.ini`):**
  - `hw.camera.front=webcam0` routes the emulator's front-facing camera (used by `BiometricLivenessCamera` selfie / 4-pose verification) to your laptop webcam (`webcam0`).
  - `hw.camera.back=webcam0` routes the emulator's rear camera (used by `AntiSpoofIncidentCamera` and Government ID capture) to `webcam0`, so you can hold a physical ID or scene in front of your laptop camera.
  - **Optional `virtualscene` back camera:** Inside Option `[C]`, you can also switch `hw.camera.back=virtualscene` if you want the Android Emulator's 3D VirtualScene room for automated/scripted ID back-camera simulation instead of the physical laptop webcam.
- **Important emulator rule:** The Android Emulator reads `config.ini` at **boot time**. If the emulator is already running when you change `hw.camera.front` or `hw.camera.back` in Option `[C]`, close and cold-boot the emulator so the new camera binding takes effect.
- **Manual verification via SDK CLI:**
  ```powershell
  & "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd ResQTrack_Pixel8_API37 -webcam-list
  ```

---

### 10.2 Enabling & Verifying Front & Back Cameras on Real Android Devices (USB `[9]` & Wireless `[8]`)

Both **Option `[8]` (Wireless Debug Connectivity)** and **Option `[9]` (USB Connector Connectivity)** now include **Option `[7]`** to verify and enable Front and Back cameras on a connected physical phone, and the launcher also runs an automatic camera check on device launch:

1. **Hardware sensor verification (`dumpsys media.camera`):**
   - Queries Android's camera service (`adb -s <SERIAL> shell dumpsys media.camera`) to confirm both Rear (`FACING_BACK`) and Front (`FACING_FRONT`) hardware camera devices are exposed and healthy.
2. **Automatic permission & AppOps grant:**
   - Grants Android runtime camera permission without clearing app data:
     ```powershell
     adb -s <SERIAL> shell pm grant ph.gov.katipunan.resqtrack android.permission.CAMERA
     adb -s <SERIAL> shell appops set ph.gov.katipunan.resqtrack CAMERA allow
     ```
3. **Xiaomi / MIUI / HyperOS / Redmi / POCO Permissions Guidance:**
   - MIUI and HyperOS enforce secondary security gates that can block ADB permission grants or camera access in the background:
     - In **Settings -> Additional settings -> Developer options**, enable **USB debugging (Security settings)** and **Install via USB** so `adb shell pm grant` and `appops set` are allowed.
     - On the phone, open **Settings -> Apps -> Manage apps -> ResQTrack -> Permissions -> Camera** and set it to **Allow only while using the app** (also check **Other permissions** if MIUI lists a separate camera/background toggle).
4. **Honest hardware note (Emulator vs. Real Phone):**
   - Laptop `webcam0` forwarding applies **only** to the Windows Android Emulator (`ResQTrack_Pixel8_API37`). Physical Android phones always use their own built-in hardware Front and Back camera lenses natively — ADB does not stream a laptop webcam onto a physical phone.

---

### 10.3 Fixing `[runtime not ready]: Compiling JS failed: 326333:84:non-terminated string` on Real Phone USB / Wi-Fi

When testing on a real Android device over USB (`adb reverse tcp:8081 tcp:8081`), bulk HTTP transfers of the development JavaScript bundle can occasionally experience mid-stream byte corruption. When that happens, React Native Bridgeless mode saves the truncated/corrupted bundle locally (`BridgelessReactNativeDevBundle.js`), and every subsequent reload fails with a Hermes parse error such as:

```text
[runtime not ready]: Compiling JS failed: 326333:84:non-terminated string
```

You can fix this cleanly **without erasing your login session, SecureStore tokens, or local app state** (do **not** run `adb shell pm clear`):

1. **Purge only the poisoned dev bundle (`Option [7]` in `[8]` / `[9]`, or Option `[C]`):**
   - Force-stops `ph.gov.katipunan.resqtrack` and removes only the cached `BridgelessReactNativeDevBundle.js` / Metro dev bundle cache inside the app container via `run-as` (preserving login credentials and app database/storage), then re-fetches a clean bundle.
2. **Switch physical phone Metro delivery to Wi-Fi LAN (`[W]` / `--host lan`) — permanent USB corruption fix:**
   - When launching or troubleshooting a physical device, choose **Wi-Fi LAN (`[W]` / `npx expo start --host lan --port 8081`)** instead of USB `adb reverse` for Metro (`8081`).
   - Direct LAN delivery over your PC's Wi-Fi IPv4 address bypasses the `adb reverse` USB bulk-HTTP tunnel completely, preventing mid-stream `BridgelessReactNativeDevBundle.js` corruption while preserving your login session and hot reload.
   - Make sure inbound TCP ports `8081` (Metro) and `1999` (Docker `ResQ` backend, if using LAN backend URL) are allowed in Windows Firewall and both PC and phone share the same Wi-Fi/hotspot subnet.

---

### 10.4 Cross-Brand, Cross-Android-Version (Android 7–16) & Tablet Testing

ResQTrack Mobile adapts automatically across **Android 7 (API 24) through Android 16 (API 36/37)**, foldables, and tablets (`withCrossDeviceAndroid` plugin + runtime `deviceCapabilities` layout/API guards).

1. **Supported OEM Developer & Permission Steps:**
   - **Xiaomi / Redmi / POCO (MIUI / HyperOS):** Tap **OS / MIUI / HyperOS version** 7 times -> in **Additional settings -> Developer options**, enable **USB debugging**, **Install via USB**, and **USB debugging (Security settings)** so `adb install`, `pm grant`, and `appops set` succeed.
   - **Samsung (One UI & Galaxy Tab DeX):** **About phone/tablet -> Software information -> Build number** (7 taps). On Galaxy Tab / DeX, multi-window and freeform resizing are enabled (`android:resizeableActivity="true"`).
   - **OPPO / Realme / OnePlus (ColorOS / OxygenOS):** **About device -> Version -> Build number** (7 taps). Inside **Developer options**, enable **Disable permission monitoring** so ADB permission checks and `pm grant` do not fail.
   - **Vivo / iQOO (FuntouchOS / OriginOS):** **About phone -> Software information -> Build number** (7 taps). Enable **USB debugging** and **USB debugging (Security settings)** if prompted.
   - **Huawei / Honor (EMUI / MagicOS):** **About phone -> Build number** (7 taps). Enable **USB debugging**, **Allow ADB debugging in charge only mode** (if needed), and confirm RSA authorization.
   - **Lenovo / Pixel Tablets:** **About tablet -> Build number** (7 taps). Both portrait and landscape orientations are unlocked (`"orientation": "default"`, `android:screenOrientation="unspecified"`).
2. **Legacy Android 7–10 Wireless ADB (`[8]` inside Option `[8]`):**
   - Android 7–10 devices lack Android 11+ QR/6-digit Wireless Debugging pairing. Open **Option `[8]` (Wireless Debug Connectivity)** and select **`[8]` Legacy Android 7–10 Wireless ADB (`adb tcpip 5555`)** while plugged in once over USB; the launcher switches `adbd` to TCP port `5555`, reads the device Wi-Fi IP, and runs `adb connect <IP>:5555` so you can unplug the USB cable.
3. **Tablet Portrait/Landscape Rotation & Front-Only Camera Auto-Fallback:**
   - Rotating phones, foldables, or 7"–12.4" tablets switches fluid typography, grid columns (`1` / `2` / `3`), `contentMaxWidth`, and dock caps automatically without restarting the app.
   - `AndroidManifest.xml` marks camera, autofocus, flash, GPS, telephony, and fingerprint `<uses-feature>` entries `android:required="false"`, allowing front-camera-only tablets to install cleanly and automatically fall back to the available front sensor when a rear camera is absent.

---

## 11. Troubleshooting

- **App stays on old screen after edits:** Run `npm run preview:refresh` (clears Metro cache).
- **App crashes right after adding a native package:** Run `npm run preview:rebuild` (rebuilds `app-debug.apk`).
- **`[runtime not ready]: Compiling JS failed: 326333:84:non-terminated string` on physical phone:** Purge `BridgelessReactNativeDevBundle.js` via **Option `[7]`** inside `[8]`/`[9]` (or `[C]`) and switch Metro delivery to **Wi-Fi LAN (`[W]` / `--host lan`)** — see Section 10.3.
- **Emulator camera black or missing laptop webcam:** Open **Option `[C]`** in `preview-mobile.bat` to verify `webcam0` (`Acer FHD User Facing`) is bound to `hw.camera.front` / `hw.camera.back`, then cold-boot the emulator — see Section 10.1.
- **`10.0.2.2:1999` unreachable:** Check `docker ps` for `resqtrack-api-backend` on port `1999`, or run `adb reverse tcp:1999 tcp:1999` and select `http://127.0.0.1:1999` inside the app.
- **Emulator black screen / GPU glitch:** Launch with `-gpu swiftshader_indirect`:
  ```powershell
  & "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd ResQTrack_Pixel8_API37 -gpu swiftshader_indirect
  ```
- **Web Portals side-by-side:**
  - Admin Console: `http://localhost:1996/admin/login`
  - Responders Web: `http://localhost:1997/login`
  - Civilian Web: `http://localhost:1998/login`
