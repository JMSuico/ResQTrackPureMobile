# Live Docker/Server/DB Monitor, Backend API Telemetry & Real Phone Auto-Discovery Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix physical phone `10.0.2.2:1999` login unreachability via automatic backend URL probing, add Docker/API/Postgres pre-flight verification first in Option `[8]` & Option `[9]`, add structured HTTP/Login/DB telemetry in `.NET 10` Backend, and launch a dedicated colorized Live Backend/API/DB Monitor terminal window.

**Architecture:** Non-breaking telemetry middleware + `/api/health/deep` inside `ResQ` Backend, pure dynamic host-probing client inside `ResQTrackMobileV2`, and modular PowerShell 5.1 stack-inspection + live `docker logs` / `adb logcat` streaming window.

**Tech Stack:** `.NET 10` / ASP.NET Core / EF Core 10, PostgreSQL 16 / Docker Compose, React Native / Expo ~58 TypeScript, Windows PowerShell 5.1.

**Spec:** `docs/superpowers/specs/2026-12-17-live-backend-db-monitor-and-phone-api-fix-design.md`

---

### Task 1: Backend Telemetry Middleware & `/api/health/deep` (`ResQ`)

**Files:**
- Create: `ResQ/Project system ENGINE/Backend/Features/Api/Middleware/ApiTelemetryLoggingMiddleware.cs`
- Modify: `ResQ/Project system ENGINE/Backend/Features/Api/Controllers/HealthController.cs`
- Modify: `ResQ/Project system ENGINE/Backend/Program.cs:304-312`
- Test: `ResQ/Testing/Backend/BackendTelemetryAndHealthTests.cs`

- [ ] **Step 1:** Implement `ApiTelemetryLoggingMiddleware` logging `[RESQ-API]` single-line structured summary (method, path, `X-Client-Portal`, status code, elapsed ms, failure/auth reason) without logging sensitive request bodies/passwords/tokens.
- [ ] **Step 2:** Extend `HealthController` keeping `/api/health` intact and adding `[HttpGet("deep")]` injecting `AppDbContext` (`CanConnectAsync()`, `Users.CountAsync()`, `stopwatch.ElapsedMilliseconds`).
- [ ] **Step 3:** Register `app.UseMiddleware<ApiTelemetryLoggingMiddleware>();` cleanly in `Program.cs`.
- [ ] **Step 4:** Add `BackendTelemetryAndHealthTests.cs` verifying deep health + telemetry middleware `200`/`401`/`500` & zero-secret logging; run `dotnet test Backend.Tests.csproj`.

### Task 2: Mobile Auto-Discovery Client & Health Test UI (`ResQTrackMobileV2`)

**Files:**
- Modify: `src/api/apiClient.ts`
- Modify: `src/hooks/useSession.tsx`
- Modify: `src/app/(auth)/login.tsx`

- [ ] **Step 1:** Derive dynamic LAN host from `Constants.expoConfig?.hostUri`, export `getServerPresets()` & `probeServerHealth(url, timeoutMs)` & `autoResolveReachableServerUrl()`.
- [ ] **Step 2:** Update `useSession.tsx` hydration so unreachable `10.0.2.2:1999` or missing URLs auto-switch cleanly to reachable `http://127.0.0.1:1999` (USB `adb reverse`) or dynamic Wi-Fi LAN `:1999`, and retry resolution on login network error cleanly.
- [ ] **Step 3:** Update `login.tsx` `CONFIGURE` drawer to render dynamic `getServerPresets()` + `Test Backend & DB` action calling `probeServerHealth()`, displaying API + PostgreSQL status.
- [ ] **Step 4:** Run `npm run typecheck`.

### Task 3: Stack Pre-Flight Module & Live Backend/API/DB Monitor Terminal

**Files:**
- Create: `scripts/launcher/StackAndApiMonitor.ps1`
- Create: `scripts/Live-BackendMonitorWindow.ps1`

- [ ] **Step 1:** Implement `Get-ResQStackHealthSnapshot`, `Show-ResQStackPreFlightReport`, `Find-ResQDatabaseAccount`, and `Start-LiveBackendMonitorWindow` inside `StackAndApiMonitor.ps1`.
- [ ] **Step 2:** Implement `scripts/Live-BackendMonitorWindow.ps1` streaming periodic Docker/API/Postgres health ticker alongside color-coded `docker logs -f resqtrack-api-backend` (`[RESQ-API]` HTTP/Login + DB SQL commands, filtering idle background `BiometricEnrollments` polling unless `[V]` verbose mode requested) + ADB phone `[ResQAPI]` `logcat` correlation.
- [ ] **Step 3:** AST-validate both `.ps1` files (`0` parse errors).

### Task 4: Wire Pre-Flight First into Option `[8]` & `[9]` + Main Menu `[M]` + Tests & Docs

**Files:**
- Modify: `scripts/launcher/DeviceConnectivity.ps1`
- Modify: `preview-mobile.ps1`
- Modify: `scripts/Verify-CameraAndLauncher.ps1`
- Modify: `PREVIEWDEVMOBILE.md`

- [ ] **Step 1:** Wire `Show-ResQStackPreFlightReport` cleanly at entry of Option `[8]` (Wireless), Option `[9]` (USB), and before app launches; add `[9] Open Live Backend / API / Login / DB Monitor Window` in `[8]` and `[9]`, and prompt `"Open Live Backend/API/DB Monitor terminal window? [Y/N]"` after starting app.
- [ ] **Step 2:** Add Main Menu `[M] Live Backend, Docker, API & DB Monitor Terminal` & `-LiveMonitor` switch to `preview-mobile.ps1`.
- [ ] **Step 3:** Extend `Verify-CameraAndLauncher.ps1` AST & function contract checks and document monitor usage in `PREVIEWDEVMOBILE.md`.
- [ ] **Step 4:** Rebuild Docker backend (`docker compose up -d --build resqtrack-backend`), verify `/api/health/deep`, run `dotnet test`, `npm run typecheck`, `Verify-CameraAndLauncher.ps1`, `Verify-CrossDeviceFlex.mjs`, and verify live on Redmi `byfajj6t7t45uwau` (`127.0.0.1:1999` auto-resolved & real API login logged in Docker logs!).
