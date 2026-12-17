# ResQTrack Live Docker/Server/DB Monitor, API Telemetry & Real Phone Auto-Discovery Design

**Date:** 2026-12-17  
**Target Repos:**
- `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQ` (Docker Compose + `.NET 10` Backend)
- `C:\Users\Mervin\OneDrive\Desktop\PROJECT SYSTEM\ResQTrackMobileV2` (React Native Mobile + PowerShell Launcher)

---

## 1. Root Cause Summary

1. **Physical Phone Defaulted to Emulator-Only `http://10.0.2.2:1999`:**
   - `src/api/apiClient.ts` returns `http://10.0.2.2:1999` for any Android device with no saved preset, and hardcodes `lan: http://192.168.254.131:1999`.
   - `10.0.2.2` only routes on Android Emulators. Real USB phones (`adb reverse tcp:1999 tcp:1999`) must reach `http://127.0.0.1:1999`, and Wi-Fi phones must reach `http://<PC_LAN_IP>:1999`.
2. **Launcher Missing Docker/Server/DB Pre-Flight Check & Live Backend/API/DB Monitor Terminal:**
   - Option `[8]` (Wireless) and Option `[9]` (USB) do not verify all Docker containers (`resqtrack-api-backend`, `resqtrack-postgres-primary`, `resqtrack-redis-cache`, Web UIs `:1996/:1997/:1998`), backend API health, PostgreSQL `ResQTrackDb` connectivity, or open a dedicated real-time terminal showing login success/failure, API requests/responses, and DB operations.
3. **Backend Container Logs Only Showed Background EF Core Polling:**
   - `Program.cs` had no clean HTTP request/response + login outcome logger middleware, and `HealthController` did not expose database readiness (`CanConnectAsync` + latency).

---

## 2. Architecture (Approach A)

### 2.1 Backend Telemetry & Deep Health (`ResQ\Project system ENGINE\Backend`)
- **`ApiTelemetryLoggingMiddleware.cs`**:
  - Middleware registered immediately after `GlobalExceptionMiddleware` in `Program.cs`.
  - Records `Stopwatch` elapsed time per HTTP request, reads `X-Client-Portal` (`Mobile` / `Web`), HTTP method, path, response status code, and masked failure outcome cleanly (`[RESQ-API] {Method} {Path} | Portal={Portal} | Status={StatusCode} | Elapsed={ElapsedMs}ms | Remote={RemoteIp}`).
  - Skips noise (`/api/health` / `/health` unless non-200) and never logs request bodies, passwords, tokens, or base64 biometric strings.
- **`HealthController.cs` (`GET /api/health/deep`)**:
  - Preserves existing `GET /api/health` untouched.
  - Adds `[HttpGet("deep")]` (`AllowAnonymous`) resolving `AppDbContext`, measuring `await db.Database.CanConnectAsync()`, counting `await db.Users.CountAsync()`, and returning `{ status, databaseConnected, databaseProvider, databaseLatencyMs, userCount, timestamp }`.
- **Unit Tests (`ResQ\Testing\Backend\BackendTelemetryAndHealthTests.cs`)**:
  - Tests `HealthController.CheckDeepHealth` against in-memory EF `AppDbContext` (`databaseConnected = true`, accurate `userCount`) and `ApiTelemetryLoggingMiddleware` across `200`, `401`, and unhandled error cases verifying zero password/token leakage.

### 2.2 Mobile Auto-Probe & Server Check UI (`ResQTrackMobileV2`)
- **`src/api/apiClient.ts`**:
  - Dynamically derives Metro host IP from `Constants.expoConfig?.hostUri` (e.g., `10.0.0.104:1999`), replacing stale `192.168.254.131:1999` cleanly (`getServerPresets()`).
  - Adds `probeServerHealth(baseUrl, timeoutMs = 1500)` returning `{ ok, status, databaseConnected, databaseLatencyMs, url }`.
  - Adds `autoResolveReachableServerUrl()`: reads stored URL first; if stored URL is unset OR fails health probe, tests `[storedUrl, 'http://127.0.0.1:1999', dynamicLanUrl, 'http://10.0.2.2:1999']` and persists + returns the first healthy backend URL automatically.
  - Emits concise `[ResQAPI]` console logs (`-> METHOD PATH`, `<- STATUS (ms)`) visible in `adb logcat`.
- **`src/hooks/useSession.tsx` & `src/app/(auth)/login.tsx`**:
  - `hydrate()` invokes `autoResolveReachableServerUrl()` when no valid working backend is confirmed, automatically switching real USB phones from `10.0.2.2:1999` to `127.0.0.1:1999` without user manual setup.
  - `CONFIGURE` modal renders dynamic presets + **`Test Backend & DB`** button showing live API + PostgreSQL status.

### 2.3 Launcher Stack Pre-Flight & Live Monitor Terminal (`scripts/launcher/`)
- **`scripts/launcher/StackAndApiMonitor.ps1`** (dot-sourced by `preview-mobile.ps1`) + **`scripts/Live-BackendMonitorWindow.ps1`** (standalone external console window runner):
  - `Get-ResQStackHealthSnapshot`: inspects Docker daemon, all 6 containers (`resqtrack-api-backend`, `resqtrack-postgres-primary`, `resqtrack-redis-cache`, `resqtrack-admin-ui`, `resqtrack-responders-ui`, `resqtrack-civilian-ui`), `http://127.0.0.1:1999/api/health/deep` (fallback `/api/health`), `pg_isready` + `"Users"` count, `redis-cli ping`, and attached ADB `tcp:1999`/`tcp:8081` reverse list.
  - `Show-ResQStackPreFlightReport [-Serial <string>] [-OfferStartIfDown]`: displays colorized Pre-Flight checklist **first** inside Option `[8]` (Wireless), Option `[9]` (USB), and before app launches. Offers 1-key `docker compose up -d` start if stopped, plus optional Account Email check (`SELECT "Email","Role","Unit","IsActive","IsApproved" FROM "Users"`).
  - `Start-LiveBackendMonitorWindow [-Serial <string>]`: opens a separate PowerShell window running `scripts\Live-BackendMonitorWindow.ps1`, streaming colorized **Docker/Backend/Postgres health banner** + live **`[RESQ-API]` HTTP/Login requests & DB commands** (suppressing idle `BiometricEnrollments` background SQL noise by default, toggleable) + optional phone **`adb logcat` `[ResQAPI]`** lines!
- **`DeviceConnectivity.ps1` & `preview-mobile.ps1` Integration**:
  - Run `Show-ResQStackPreFlightReport` when entering Option `[8]` & Option `[9]` and before `[5]` Launch.
  - Add `[9] Open Live Backend / API / Login / DB Monitor Window` in both Option `[8]` and `[9]`, plus Main Menu `[M]` (`Live Backend, Docker, API & DB Monitor`).

---

## 3. Global Constraints
- PowerShell 5.1 compatible syntax only (`;`, `$LASTEXITCODE`, zero `&&`/`||` or emojis).
- C# Backend uses expression-bodied helpers (`=>`) where concise, preserves all RBAC/session/validation middleware (`GlobalExceptionMiddleware`, `SessionVerificationMiddleware`).
- Never log raw passwords, Bearer tokens, or biometric Base64 strings in either backend middleware or launcher monitor.
- Mobile TypeScript: zero `any`, 100% arrow lambdas (`=>`), zero emojis.
