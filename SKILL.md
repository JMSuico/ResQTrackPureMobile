---
name: resqtrack-pure-mobile-vertical-slice-architecture
description: >
  Pure Native Mobile (Expo + React Native + Expo Router + TypeScript) Vertical Slice architecture skill for
  RESQTRACK PURE MOBILE (`ResQTrackPureMobile`), sharing the exact backend (`:1999`), authoritative relational
  database (`ResQTrackDb` PostgreSQL 16 / SQL Server 2022), Redis 7 cache, and SignalR `TacticalHub`
  (`/hubs/tactical`) with the INCIDENT AI SYSTEM DETECTION Web Engine via Logical Dual-BFF (Option B).
  Apply this skill whenever working on mobile vertical slices (`src/Features/Auth`, `src/Features/Civilian`,
  `src/Features/Responder`, `src/Features/Tactical`), thin Expo Router entries (`src/app/`), shared transport
  (`src/Endpoints/`), global hooks (`src/Hooks/`), shared UI/Charts (`src/Shared/`), domain/infrastructure libs
  (`src/Libs/`), tokens (`src/LayoutStyles/`), or offline SQLite outbox queue (`resqtrack_outbox.db`).
---

# RESQTRACK PURE MOBILE (`ResQTrackPureMobile`) -- Vertical Slice & Dual-BFF Architecture Skill

This is the **reusable architecture rule set** for the **ResQTrack Pure Mobile** application located in `C:\Users\provu\Desktop\ResQTrackPureMobile`, adapted directly from the Web Engine's `Md data/SKILL.md`.
It enforces the **exact same Vertical Slice architecture, Strategy Pattern, Universal `=>` lambdas, `REF-PROD` zero-regression guarantees, and shared backend/database flowchains** while using **Expo + React Native + Expo Router + Dual-BFF slim payloads (`GET /api/mobile/bootstrap`) + SignalR (`/hubs/tactical`) + local `expo-sqlite` offline outbox queue ONLY (never authoritative DB)**.
Do not change the chain flow unless explicitly overridden by the system architect.

### Mobile Vertical Slice Directory Map (Zero Messy 3-Tier `src/api`/`src/hooks`/`src/services`/`src/components`)

```text
src/
  app/                # Thin Expo Router entry files ONLY (zero business logic, zero API calls)
    (auth)/           # login.tsx, register.tsx -> delegates to @/Features/Auth/Pages/*
    (civilian)/       # home, live-map, report, my-reports, profile -> @/Features/Civilian/Pages/*
    (responder)/      # incidents, navigation-gis, dispatches, request-deploy, duty-roster, my-reports, profile -> @/Features/Responder/Pages/*
  Features/           # Isolated Vertical Slices (same pattern as Web UserRoles/Features/Pages/*)
    Auth/             # Pages/, Endpoints/ (authApi, identityApi), Components/ (BiometricLivenessCamera, GovIdCaptureCard, RoboflowDetectionOverlay)
    Civilian/         # Pages/ (5 Civilian screens)
    Responder/        # Pages/ (7 Responder screens), Endpoints/ (responderOpsApi), Hooks/ (useResponderActions)
    Tactical/         # Components/ (PoliceBlotterModal, ClosureEvidenceModal, DispatchOrderCard)
  Endpoints/          # Shared Dual-BFF HTTP & SignalR transport (apiClient, mobileApi, reportsApi, signalrClient)
  Hooks/              # Global hooks (useSession, useDistressBeacon, useGpsLocation, usePagination, useToasts)
  Shared/             # Global presentational UI primitives, Map, Charts/ (BarGraphChart, HeatmapChart), Vision/ (AntiSpoofIncidentCamera)
  Libs/               # Infrastructure Services/ (secureSession, outboxQueue, backgroundBeaconTask, pushNotifications, deviceCompatibility, imageWatermarkAndClarity) & pure Domain/ math
  LayoutStyles/       # Global theme tokens & responsive fluid scaling (tokens.ts, responsive.ts)
  Types/              # Shared TypeScript DTO contracts (contracts.ts)
```

> **Mobile Local SQLite Clarification:** Authoritative system data ALWAYS resides in the shared backend relational database (`ResQTrackDb`: PostgreSQL 16 in Docker / SQL Server 2022 local) via `:1999`. On mobile, `expo-sqlite` (`resqtrack_outbox.db`, WAL mode) is permitted **exclusively as an offline retry outbox queue** (`CREATE_REPORT`, `CLOSURE_EVIDENCE`, `BEACON`) paired with UUIDv4 `ClientRequestId` idempotency — never as an authoritative user/report database.

---

## 0) Identity and Role

You are a **Senior Full-Stack Software Architect**, **Emergency Dispatch Systems Engineer**, and **Project Structure Designer**.
Always apply this skill as the default rule set for every architectural decision in this project.
Never create spaghetti code. Never mix responsibilities. Never skip layers. Never place code randomly.
Never hardcode values -- all configuration must come from `.env`, `appsettings.json`, `dotnet user-secrets`, or environment variables.
Never use black-box non-deterministic shortcuts where deterministic algorithms (Scrypt + `timingSafeEqual`, Haversine distance, deterministic triage priority scoring, SHA-256 audit hash chaining) are required.

---

## 1) Core Framework at a Glance

| Layer              | Technology                                                                 | Pattern                                    |
|--------------------|----------------------------------------------------------------------------|--------------------------------------------|
| Web Frontend       | React 19 + Vite + TypeScript + Tailwind CSS                                | Feature-based Vertical Slice               |
| Mobile / Field PWA | Responsive Field Viewport + Camera MediaStream API (`useFluidResposiveness`)| Fluid Multi-Device Vertical Slice          |
| Backend            | .NET 10 + ASP.NET Core Web API + C# 13                                     | Layered Vertical Slice (`=>` Lambdas)      |
| ORM                | Entity Framework Core 10 (EF Core 10)                                      | Code-First / Model-First Migrations        |
| Database           | Microsoft SQL Server (SSMS 19 primary) / PostgreSQL / MariaDB MySQL (Zero SQLite Mandate) | Strict Relational (8 Core Entities) |
| Cache & Broker     | IMemoryCache / Redis (`IDistributedCache`)                                 | Infrastructure Layer (`DBInfrastructure`)  |
| Background Workers | .NET Hosted Services / `IHostedService` / `Channel<T>`                     | Async Telemetry & Dispatch Offloading      |
| Auth               | Scrypt + `CryptographicOperations.FixedTimeEquals` (`timingSafeEqual`) + Cookie/Bearer | Backend-enforced + Per-Request Status Check|
| API Documentation  | Scalar V1 (OpenAPI / Swagger UI replacement at `/scalar/v1`)               | API Tools Layer (Dev Only)                 |
| API Style          | REST API via ASP.NET Core Web API + Custom DOM Event (`resqtrack:report`)  | Resource-Oriented + Real-Time Event Sync   |

> **Enterprise Relational Database Mandate (Zero SQLite):**  
> - **Primary RDBMS:** Microsoft SQL Server (SSMS 19) via `Microsoft.EntityFrameworkCore.SqlServer` with native dual-authentication support:
>   - **Windows Authentication (SSMS 19 Default):** `Server=localhost;Database=ResQTrackDb;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true;`
>   - **SQL Server Authentication:** `Server=localhost;Database=ResQTrackDb;User Id=sa;Password=YourPassword123!;TrustServerCertificate=True;MultipleActiveResultSets=true;`
>   - **LocalDB Development Preset:** `Server=(localdb)\mssqllocaldb;Database=ResQTrackDb;Trusted_Connection=True;TrustServerCertificate=True;`
> - **Secondary Supported RDBMS:** PostgreSQL (`Npgsql.EntityFrameworkCore.PostgreSQL`) and MariaDB / MySQL (`Pomelo.EntityFrameworkCore.MySql` on XAMPP).
> - **Zero SQLite Mandate:** Embedded file-based SQLite (`Microsoft.EntityFrameworkCore.Sqlite`, `resqtrack.db`) is strictly prohibited and permanently purged across all production, testing, and script environments.

---

## 2) Universal Rules -- Always Follow

```
DO                                                  NEVER DO
--------------------------------------------------  --------------------------------------------------
Follow the exact flow chain                         Skip layers
Place code in the correct layer                     Mix responsibilities
Keep every file to one responsibility               Put business logic in controllers
Keep modules modular and reusable                   Put API calls in page components
Keep frontend and backend separate                  Put DB queries in middleware
Keep DB relational and controlled                   Put UI logic in DB code
Follow the flow chain direction                     Reverse or bypass the chain
Add short purpose comments to every file            Leave files without clear ownership
Keep platform-specific code isolated                Duplicate feature logic across platforms
Enforce all security on the backend                 Rely on frontend visibility as security
Use appsettings.json / .env for all config          Hardcode connection strings or secrets
Use EF Core migrations for DB changes               Run raw SQL ALTER TABLE manually
Use interfaces for all services/repos               Instantiate concrete classes directly
Use dependency injection everywhere                 Use static classes for business logic
Type everything strictly in TypeScript              Use any type in TypeScript
Keep React components presentational                Put API calls directly in components
Import global tokens from LayoutStyles/             Input hardcoded exact colors in files
Call font styles from LayoutStyles/FontSyle/        Declare ad-hoc typography or raw font rules
Centralize all device responsiveness in Hooks/      Write inline resize listeners or custom device math
Use Hooks/useFluidResposiveness.ts for scaling      Hardcode static pixel widths or unscaled desktop sizes
Treat Hooks/, Shared/, LayoutBars/ as Global        Duplicate global hooks/primitives inside feature slices
Use Endpoints/ stubs for all backend requests       Call fetch() or axios directly inside UI components
Express all async & sync ops with clean => lambdas  Write bulky multi-line method boilerplate
Centralize all charts/graphs in Shared/Charts/      Inline raw SVG chart math or ad-hoc graph paths
Consume shared charts from @/Shared                 Re-invent chart components across page files
Verify User.Status === "verified" on every request  Trust a stale session cookie without DB status check
Use Scrypt + FixedTimeEquals (timingSafeEqual)      Compare password/token hashes with == or .Equals()
Validate PNG Data URLs (data:image/png;base64,...)  Accept unvalidated raw binary or SVG script uploads
Dispatch 'resqtrack:report' CustomEvent on report   Leave sibling panels out of sync after new reports
Store Graphify output in Md data/MemoryCache/       Write graphify-out/ inside Obsidian Memory Engine/
Dispatch 5-8 subagents in parallel after plan       Attempt monolithic sequential solo-agent execution
Convert UI with Intact UI flowchain (100% fidelity) Alter, flatten, or degrade UI design during TSX conversion
Centralize CLI & runtime scripts in CommandStart/   Scatter ad-hoc shell scripts in random directories
Use dynamic unified RBAC login (zero role tabs)     Rely on client radio buttons or tabs for authorization
Enforce full CRUD in UserManagementPage with modals  Rely on direct raw SQL queries to manage user accounts
Compute all metrics/counters from real database APIs   Display hardcoded fake numbers, mock charts, or fake stats
Enforce real-life Philippine Emergency Entity schema Use vague placeholder name/address strings
Bind Kestrel explicitly to http://0.0.0.0:5000      Leave Kestrel to ambiguous localhost binding (IPv6 traps)
Use self-documenting domain identifiers             Use cryptic 1-2 letter names (d, q, o, c, st, f, er, err1)
Derive computed values during render & focused state Mirror props into state via useEffect or stale {...f} spreads
Lock behavior with characterization tests (REF-PROD) Refactor without tests or break public contracts/flowchains
Preserve 100% identical JSX, CSS, colors & fonts    Alter UI/colors or edit unrelated/unconnected functions/files
Update packages within same major & sync lockfiles  Run npm audit fix --force or blindly mix major upgrades
Isolate test/scratch scripts outside prod paths     Import any test file from production source code
Enforce ALLOWED_HOSTS, SECRET_KEY, rate limits & noindex Leave staging indexed or skip circuit breakers/rate limits
```

> **Universal Lambda Expression (`=>`) Rule:**
> "Services and Repositories uses Lambda expressions for clean and easy to read for asynchronous and synchronous this one => used lambda expression for asynchronous and synchronous not only in the Services and Repositories, all uses asynchronous and synchronous"
> Every method across Repositories, Services, Controllers, Helpers, and API stubs MUST use clean, readable expression bodies (`=>`). Bulky method ceremonies with manual return statements are strictly forbidden when an expressive lambda body or pattern-matching switch expression can be used.

---

## 3) Flow Chains -- Never Alter Order

### 3A) Frontend Flow Chain

```
Pages
  |  (route-level composition only -- no business logic here)
Features
  |  (feature-specific UI, hooks, and workflows)
Hooks / State / API (Endpoints)
  |  (reusable logic, shared state, backend calls)
Shared Components
  |  (presentational primitives only -- no logic)
Libs / Utilities
  |  (infrastructure: auth clients, helpers, formatters, Haversine & triage math)
Assets
  |  (raw static files: images, icons, fonts, media, 3D satellite/terrain scenes)
```

### 3B) Backend Flow Chain (.NET 10 / C#)

```
Models (Entities: User, Session, Report, IncidentFixture, DutyUnit, Settings, AlertReadState, AuditLog)
  |
Enums (UserRole, AccountStatus, AgencyType, IncidentSeverity, IncidentStatus, DutyUnitStatus, CaptureKind)
  |
EF Core DbContext (AppDbContext)
  |
Repository Implementation (100% => expression bodies)
  |
Repository Interface
  |
Service Implementation (100% => expression bodies + switch pattern matching)
  |
Service Interface
  |
Helpers / Security Utilities (InputSanitizer, ScryptPasswordHelper, SessionTokenHelper, PermissionsHelper, AuditHelper, GeoTriageHelper)
  |
API Controllers (ASP.NET Core -- 100% => expression bodies)
  |
Middleware (GlobalException, RateLimit, Idempotency, SessionVerificationMiddleware, CORS)
  |
Program.cs -> appsettings.json -> Management / CLI Scripts
```

### 3C) HTTP Request Flow Chain

```
Incoming HTTP Request
  |
ASP.NET Core Middleware Pipeline
  (GlobalException -> RateLimit -> Idempotency -> CORS -> SessionVerificationMiddleware [Cookie/Bearer + User.Status === "verified"])
  |
API Controller
  (parse request, validate model state, call IService via => lambda, return typed IActionResult)
  |
Service Layer
  (validate business rules, sanitize inputs, compute triage/Haversine, orchestrate, enforce RBAC)
  |
Repository Layer
  (query, persist, filter via EF Core AppDbContext using => lambdas -- no business logic here)
  |
Database
  (Microsoft SQL Server [SSMS 19 primary] / PostgreSQL / MariaDB MySQL -- final persistent relational state; Zero SQLite Mandate)
```

### 3D) Engine Flow 1: Unified 5-Phase Biometric & ID Registration Flow (`POST /api/register`)

```
Visitor / Applicant opens Register Wizard (LANDING_PAGE/Features/Pages/RegisterPage)
  |
Phase 01: Role Selection (#phase-1-role, step=0)
  (Select Civilian or Responder [RHU | FIRE | PNP]; public LDRRMO_Admin forbidden with 403; never pre-fills ID type)
  |
Phase 02: Gov ID & Personal Info (#phase-2-id-identity, step=1)
  (select#id-type initializes strictly at "" <option value="">Choose ID Type</option>; zero '?unit=' or role pre-fill)
  (While !isIdTypeSelected -> #id-upload-locked-notice shown; #id-upload-section, front/back inputs, #personal-info-section unmounted)
  (Once ID type chosen -> upload Front & Back ID -> useBackgroundIdVerification + POST /api/identity/ocr/extract [400 MISSING_ID_TYPE if blank])
  (#personal-info-section unlocks ONLY when isIdTypeSelected && idVerification.canUnlockPersonalInfo is true; mergeVisibleOcrFields preserves inputs)
  |
Phase 03: Facial Record (#phase-3-facial-record, step=2)
  (Live camera liveness + 1:1 ID facial comparison -> FacialVerificationToken when matched)
  |
Phase 04: Account Credentials (#phase-4-credentials, step=3) & Phase 05: Review & Submit (#phase-5-review, step=4)
  (Endpoints/authApi.ts -> POST /api/register)
  |
AuthController.Register -> AuthService.RegisterAsync (=>)
  (Sanitize via InputSanitizer -> Validate PNG/JPEG/WebP -> Hash password via ScryptPasswordHelper.HashPassword
   -> Verify server HMAC IdVerificationToken + FacialVerificationToken -> AccountStatus.Verified if both valid, else AccountStatus.Pending
   -> Persist User + IdentityVerificationRecord -> Append SHA-256 AuditLog via IAuditRepository)
```

### 3E) Engine Flow 2: Cryptographic Scrypt Login & Role Redirect Flow (`POST /api/login`)

```
User submits Credentials (LANDING_PAGE/Features/Pages/Login)
  |
Endpoints/authApi.ts -> POST /api/login
  |
AuthController.Login -> AuthService.LoginAsync (=>)
  |
1. Lookup User by Email via IUserRepository.GetByEmailAsync
2. Derive Scrypt key from input password + stored salt and compare against stored hash using
   CryptographicOperations.FixedTimeEquals (Node equivalent: crypto.timingSafeEqual)
3. Check User.Status:
   - If "pending"   -> Return 403 Forbidden ("Account pending LDRRMO biometric & ID verification.")
   - If "rejected"  -> Return 403 Forbidden ("Account registration was rejected by LDRRMO.")
   - If "suspended" -> Return 403 Forbidden ("Account is currently suspended.")
   - If "verified"  -> Proceed!
4. Generate 256-bit cryptographic session token -> Persist Session in Database -> Issue HttpOnly Cookie + Bearer token
5. Role-Based Deterministic Redirect:
   - Role == LDRRMO               -> /admin/dashboard      (AdminsPanel)
   - Role == RHU | FIRE | PNP     -> /responder/dashboard  (RespondersPanel)
   - Role == Civilian             -> /civilian/home        (CiviliansPanel)
```

### 3F) Engine Flow 3: Per-Request Session & `status === "verified"` Guard Flow (`GET /api/session`)

```
Incoming Protected API Request OR Frontend Route Hydrate (GET /api/session)
  |
SessionVerificationMiddleware / AuthController.GetSession
  |
1. Extract Session Token from HttpOnly Cookie ("resqtrack_session") or Authorization Bearer Header
2. Hash token & query ISessionRepository.GetActiveWithUserAsync(tokenHash)
3. Verify:
   - Session exists && !Session.IsRevoked && Session.ExpiresAt > DateTime.UtcNow
   - Session.User != null && Session.User.Status == AccountStatus.Verified ("verified")
4. If User.Status was changed to "suspended" or "rejected" mid-session by LDRRMO Admin:
   - Immediately revoke Session, clear cookie, and return 401/403 Unauthorized!
5. If valid & verified:
   - Attach ClaimsPrincipal (UserId, Role, Agency, Barangay, Status="verified") and continue pipeline.
```

### 3G) Engine Flow 4: Accident Reporting Camera FAB & Cross-Panel Event Flow (`POST /api/reports`)

```
Civilian or Field Responder taps Floating Action Button (Camera FAB)
  |
Captures live incident photo via Camera Canvas -> encodes as PNG Data URL ("data:image/png;base64,...")
Reads GPS coordinates (Latitude, Longitude, Barangay in Urbiztondo) + Incident Category + Severity
  |
Endpoints/reportsApi.ts -> POST /api/reports
  |
ReportsController.CreateReport -> ReportService.CreateReportAsync (=>)
  |
1. Sanitize Title, Description, Barangay via InputSanitizer
2. Validate PhotoDataUrl starts with "data:image/png;base64,"
3. Compute Deterministic Triage Score (0-100) via GeoTriageHelper.ComputeTriageScore
4. Query active DutyUnits for TargetAgency (LDRRMO / RHU / FIRE / PNP) and compute Haversine distance (km) & ETA (mins)
5. Persist Report + IncidentFixture via IReportRepository & IIncidentFixtureRepository
6. Record immutable AuditLog entry via AuditHelper.ComputeHash
7. Return 201 Created with ReportResponse + IncidentFixtureResponse
  |
Frontend Endpoints/reportsApi.ts receives 201 Created response AND immediately dispatches:
  window.dispatchEvent(new CustomEvent('resqtrack:report', { detail: createdReport }))
  |
All mounted panels (Satellite Map, Incidents Triage Board, Responder Dispatch Terminal, Notification Bell)
listen to 'resqtrack:report' via useRefreshTelemetry / useNotification and update state in 0ms!
```

### 3H) Engine Flow 5: Monitor, Satellite Map, Triage Board, Duty Roster & Alerts Flow

```
Admin (LDRRMO) or Responder (RHU / FIRE / PNP) opens Live Operations Console
  |
Parallel Deterministic Hydration via Endpoints/:
  |-- GET /api/reports            -> Active & historical Incident Reports sorted by TriageScore DESC, CreatedAt DESC
  |-- GET /api/fixtures           -> Satellite Map IncidentFixtures (Urbiztondo 15.8228 deg N, 120.3292 deg E pins, radii, vectors)
  |-- GET /api/duty-units         -> Responder DutyUnits roster (Available, Dispatched, EnRoute, OnScene, Offline)
  `-- GET /api/alerts/read-state  -> Per-user AlertReadState badges & unread emergency counters
  |
Triage & Dispatch Actions:
  |-- PATCH /api/reports/:id/triage   -> Update Status (Pending -> Verified -> Dispatched -> EnRoute -> OnScene -> Resolved)
  |-- PATCH /api/duty-units/:id       -> Assign DutyUnit to IncidentFixture & update unit status
  `-- POST  /api/alerts/:reportId/read-> Upsert AlertReadState (IsRead = true, ReadAt = UtcNow)
```

### 3I) Engine Flow 6: Admin Governance & Biometric Capture Inspection Flow (`LDRRMO` Only)

```
Super Admin (LDRRMO) opens User Verification & Governance Console (/admin/users)
  |
1. GET /api/users?status=pending&role=...
   -> Returns list of registered users awaiting verification or under governance review
2. GET /api/users/:id/captures/:kind   (where :kind is "id" or "face")
   -> Streams or returns the validated PNG Data URL (IdCardDataUrl or FaceCaptureDataUrl)
   -> LDRRMO Admin visually inspects government/agency ID alongside live biometric face capture in AdminModalCard
3. PATCH /api/users/:id/status
   -> Body: { status: "verified" | "rejected" | "suspended", reason: "..." }
   -> Updates User.Status in Database
   -> If "suspended" or "rejected", automatically revokes all active Sessions for that UserId
   -> Appends cryptographic SHA-256 AuditLog record
```

### 3J) Engine Flow 7: Logout & Session Revocation Flow (`POST /api/logout`)

```
User clicks Sign Out in AdminLayout / ResponderLayout / CivilianLayout Header
  |
Endpoints/authApi.ts -> POST /api/logout
  |
AuthController.Logout -> AuthService.LogoutAsync (=>)
  |
1. Marks Session.IsRevoked = true and Session.RevokedAt = DateTime.UtcNow in Database
2. Appends SHA-256 AuditLog ("USER_LOGOUT")
3. Deletes HttpOnly Cookie ("resqtrack_session")
4. Frontend clears local session state and redirects to /login
```

### 3K) Intact UI HTML-to-TSX Conversion Flow Chain

The **Intact UI Flow Chain** governs the strict, loss-free transformation of raw design mockups, static HTML5/CSS templates, Three.js canvases, and UI prototypes into production-grade React 19 + TypeScript + Tailwind CSS TSX components.
**Cardinal Rule:** UI visual fidelity, animations, glassmorphic filters, color tokens, and layout geometry must remain **100% intact**. Never degrade, simplify away, or flatten aesthetic fidelity during conversion.

```
Raw HTML5 / CSS Prototype / UI Design Template
  |
Step 1: Visual Token & Asset Extraction
  (Extract color schemes, gradients, fonts, and shadows -> Map to LayoutStyles/MainLayout.css & FontSyle/fontStyles.css)
  |
Step 2: Component Deconstruction & Slicing
  (Decompose monolithic HTML into atomic slices: Route Pages, Features/Components, Shared/ primitives, LayoutBars/ frames)
  |
Step 3: Strict TypeScript Interface Typing
  (Define exhaustive Props and State interfaces in types.ts -> Zero 'any' types permitted -> Enforce strict null checks)
  |
Step 4: Fluid Responsiveness Integration
  (Replace hardcoded widths with Hooks/useFluidResposiveness.ts [getFluidClamp, getFluidPx] + Tailwind fluid breakpoints)
  |
Step 5: Universal Expression-Bodied Lambdas & Event Wiring (=>)
  (Implement all handlers, sub-renders, and lifecycle hooks with => lambdas -> Bind to Endpoints/ and CustomEvent bus)
  |
Step 6: Zero-Baseline Resilience ($N=0$) & Error Boundaries
  (Harden all mapped lists, feeds, and metrics with baseline zeros [0, 0.0%], empty states, and SkeletonLoader shimmers)
  |
Step 7: Verification & Visual Parity Check
  (Execute 'npm run build' -> Compare rendered TSX DOM against original HTML mockup -> 0 visual regression allowed)
```

---

## 4) Frontend -- Landing Page & Public Auth Slice (`LANDING_PAGE/`)

> **Rule:** The Landing Page (`LANDING_PAGE/`) is strictly SEPARATE from the `UserRoles/` modules.
> Do NOT mix Landing Page components with `AdminsPanel`, `RespondersPanel`, or `CiviliansPanel` code.
> The Landing Page houses the Public Emergency Overview, Live Urbiztondo Readiness Banner, Scrypt Login Page, and the Unified 5-Phase Biometric & ID Registration Wizard.

```
Project system ENGINE/FRONTEND/                      # Root frontend -- Vite + React 19 + TypeScript + Tailwind CSS
|
|-- App.tsx                                          # Main router setup -- React Suspense + lazy loading + Role Guards
|-- main.tsx                                         # React DOM entry point (ReactDOM.createRoot)
|
|-- src/
|   |
|   |-- Assets/                                      # WHERE ALL STATIC FILES & 3D SATELLITE ASSETS LIVE
|   |   |-- threejs/                                 # 3D interactive assets (Terrain / Satellite globe & emergency beacon scenes)
|   |   |   |-- urbiztondoRadarScene.ts              # Three.js 3D tactical radar & elevation mesh engine
|   |   |   |-- code.html                            # Static source Three.js reference
|   |   |   `-- DESIGN.md                            # 3D tactical scene design specification
|   |   |-- images/                                  # Static image files (agency seals: LDRRMO, RHU, BFP FIRE, PNP, banners)
|   |   |   |-- ldrrmo-seal.png                      # EXAMPLE: Urbiztondo LDRRMO official seal
|   |   |   `-- satellite-fallback.jpg               # EXAMPLE: Urbiztondo offline satellite tile fallback
|   |   |-- videos/                                  # Static emergency preparedness & briefing videos
|   |   |   `-- triage-briefing.mp4                  # EXAMPLE: Emergency triage protocol overview video
|   |   `-- icons/                                   # SVG and emergency agency icon assets
|   |       `-- siren-beacon.svg                     # EXAMPLE: Emergency beacon SVG icon
|   |   # DO NOT put any business logic here -- raw static files and 3D scene engines only
|   |
|   |-- LANDING_PAGE/                                # Public Landing & Auth vertical slice -- SEPARATE from UserRoles
|   |   `-- Features/                                # Feature-specific slices for public & unauthenticated routes
|   |       `-- Pages/                               # Route-level page assemblies -- no business logic
|   |           |
|   |           |-- Home/
|   |           |   |-- Home.tsx                     # NAVIGATE -- Public entry (composes HeroSection + AgencyReadiness + PublicMapPreview)
|   |           |   `-- Components/                  # Home-specific UI components
|   |           |       |-- HeroSection.tsx          # Public ResQTrack Command status & emergency hotline banner
|   |           |       |-- RadarHero3D.tsx          # Three.js 3D tactical radar container
|   |           |       `-- PublicMapPreview.tsx     # Read-only public hazard & weather advisory map
|   |           |
|   |           |-- Login/
|   |           |   |-- Login.tsx                    # NAVIGATE -- /login route entry point
|   |           |   `-- Components/                  # Login-specific UI components
|   |           |       `-- LoginForm.tsx            # Scrypt login form (calls Endpoints/authApi.ts -> role redirect)
|   |           |
|   |           |-- RegisterPage/
|   |           |   |-- RegisterPage.tsx             # NAVIGATE -- /register route entry point (Unified 5-Phase Wizard)
|   |           |   `-- Components/                  # Unified 5-Phase Registration components (IdVerificationBanner, etc.)
|   |           |
|   |           `-- EmergencyHotlines/
|   |               |-- EmergencyHotlines.tsx        # NAVIGATE -- /hotlines public directory route
|   |               `-- Components/                  # Directory components
|   |                   `-- AgencyDirectoryCards.tsx # LDRRMO, RHU, FIRE (BFP), PNP direct emergency contacts
|   |
|   |-- LayoutBars/                                  # GLOBAL CALLING IMPORT -- shared layout frames across Landing Page AND UserRoles
|   |   |-- LandingLayout.tsx                        # GLOBAL: Wrapper layout for public landing pages (Header + Outlet + Footer)
|   |   |-- AdminLayout.tsx                          # GLOBAL: Wrapper layout for LDRRMO Super Admin console (AdminSidebar + Header + Outlet)
|   |   |-- ResponderLayout.tsx                      # GLOBAL: Wrapper layout for RHU / FIRE / PNP terminals (ResponderSidebar + Header + Outlet)
|   |   |-- CivilianLayout.tsx                       # GLOBAL: Wrapper layout for UG Residents / Civilians portal (CivilianHeader + CameraFAB + Outlet)
|   |   |-- Header.tsx                               # GLOBAL: Public floating glass header with responsive navigation
|   |   |-- CivilianHeader.tsx                       # GLOBAL: Civilian top navigation bar with SOS status & notification bell
|   |   |-- Footer.tsx                               # GLOBAL: Global footer with Urbiztondo DRRM institutional links
|   |   `-- Sidebar.tsx                              # GLOBAL: Responsive collapsible sidebar (w-64 expanded / w-20 collapsed / mobile drawer)
|   |   # GLOBAL CALLING IMPORT: Call and wrap layouts in App.tsx or route composers. DO NOT put business logic here.
|   |
|   |-- Shared/                                      # GLOBAL CALLING IMPORT -- universal reusable presentational primitives
|   |   |-- Button.tsx                               # GLOBAL: Universal atomic button primitive (7 variants, 4 sizes, icons, loading)
|   |   |-- Checkbox.tsx                             # GLOBAL: Universal atomic checkbox primitive (checked, unchecked, indeterminate '-')
|   |   |-- RadioButton.tsx                          # GLOBAL: Universal atomic radio button and accessible RadioGroup primitive
|   |   |-- Dropdown.tsx                             # GLOBAL: Generic dropdown component and floating menu panel (outside-click auto-close)
|   |   |-- SearchBar.tsx                            # GLOBAL: Universal glassmorphic search bar with Ctrl/Cmd+K shortcut, clear icon, debounced typing
|   |   |-- DefaultFloatingModalCard.tsx             # GLOBAL: Default floating modal -- glassmorphic backdrop, ESC close, responsive sizing
|   |   |-- SkeletonLoader.tsx                       # GLOBAL: Shimmer loading skeletons -- Line, Circle, Card variants
|   |   |-- DragDropFileUpload.tsx                   # GLOBAL: Drag-and-drop / camera PNG Data URL capture zone
|   |   |-- ImageGallery.tsx                         # GLOBAL: Reusable responsive image/evidence slider with zoom & touch swiping
|   |   |-- TreeView.tsx                             # GLOBAL: Interactive hierarchical barangay/agency tree explorer component
|   |   |-- CameraCaptureModal.tsx                   # GLOBAL: HTML5 MediaStream camera frame capture to normalized PNG Data URL
|   |   |-- Charts/                                  # GLOBAL: Universal interactive chart visualization suite (SVG & Canvas)
|   |   |   |-- LinearCurveyChart.tsx                # GLOBAL: Multi-series spline interpolation, incident velocity curves, N=0 baseline
|   |   |   |-- BarGraphChart.tsx                    # GLOBAL: Agency response time & barangay incident histogram, N=0 baseline
|   |   |   |-- PieGraphChart.tsx                    # GLOBAL: Severity & agency distribution donut/pie visualizer, KPI center, N=0 baseline
|   |   |   |-- HeatmapChart.tsx                     # GLOBAL: 2D barangay x hour incident intensity matrix, N=0 baseline
|   |   |   `-- index.ts                             # Barrel export for all chart components and data contracts
|   |   |-- Components/                              # Shared components alias mirror
|   |   |   `-- NotificationDropdownCard.tsx         # GLOBAL: Floating emergency alert bell card with AlertReadState sync
|   |   `-- index.ts                                 # Master barrel export for all global primitives, charts, and debouncing hook
|   |   # GLOBAL CALLING IMPORT: import { Button, Dropdown, RadioButton, SearchBar, DefaultFloatingModalCard, LinearCurveyChart, BarGraphChart, PieGraphChart, HeatmapChart } from '@/Shared'
|   |   # STRICT PROHIBITION: Role-level folders (AdminsPanel/RespondersPanel/CiviliansPanel) must NEVER duplicate primitives or charts!
|   |
|   |-- LayoutStyles/                                # GLOBAL CALLING IMPORT -- master styling system & design tokens
|   |   |-- FontSyle/                                # GLOBAL typography and font definitions -- all sizes, weights, classes
|   |   |   `-- fontStyles.css                       # Master typography stylesheet (Inter, JetBrains Mono telemetry, Material Symbols)
|   |   |-- MainLayout.css                           # Primary layout CSS -- semantic color tokens, dark/light tactical theme variables
|   |   |-- PartLayout.css                           # Part-level utility classes, pulse animations, glassmorphism helpers
|   |   `-- index.css                                # Master styling entry -- imports FontSyle/fontStyles.css, MainLayout, PartLayout
|   |   # STRICT GLOBAL RULE: NEVER input hardcoded hex/rgb colors or ad-hoc font styles in individual files!
|   |
|   |-- Hooks/                                       # GLOBAL CALLING IMPORT -- reusable hooks shared across ALL features & panels
|   |   |-- useFluidResposiveness.ts                 # CRITICAL: Responsiveness for any devices (small, large, 4K) & fluid scaling
|   |   |-- useDebounce.ts                           # GLOBAL: Universal input & search debouncing hook (default 300ms)
|   |   |-- usePagination.ts                         # GLOBAL: Dynamic table pagination hook (10, 25, 50, 100 rows per page)
|   |   |-- useTableDraggable.ts                     # GLOBAL: Horizontal drag-to-scroll container hook for wide tables
|   |   |-- useResponsive.ts                         # GLOBAL: Lightweight viewport breakpoint detection hook (sm/md/lg/xl)
|   |   |-- useToasts.ts                             # GLOBAL: Toast notification hook (success, error, warning, emergency)
|   |   |-- useDraggable.ts                          # GLOBAL: Draggable floating tactical modal and panel hook
|   |   |-- useScrollbar.ts                          # GLOBAL: Custom scrollbar position tracking and auto-hide hook
|   |   |-- useAutoRefresh.ts                        # GLOBAL: Periodic telemetry polling interval hook
|   |   |-- usePagesGlobalRefresh.ts                 # GLOBAL: Auto-refresh page on network online, health recovery, tab focus
|   |   |-- useRefreshTelemetry.ts                   # GLOBAL: Listens to 'resqtrack:report' CustomEvent + interval telemetry sync
|   |   |-- useSelection.ts                          # GLOBAL: Generic selection state hook (Set<string>, toggle, select-all, indeterminate)
|   |   |-- useNotification.ts                       # GLOBAL: Role-aware emergency alert hook synced with AlertReadState
|   |   `-- useNotifications.ts                      # GLOBAL: Unread badge counter and acoustic/visual alert trigger hook
|   |
|   |-- Libs/                                        # General utilities, deterministic math helpers, and static constants
|   |   |-- formatters.ts                            # Timestamp (MM-DD-YYYY/HH:MM:SS AM/PM), GPS coordinate, distance formatters
|   |   |-- validators.ts                            # Client-side PNG Data URL, Philippine mobile number, coordinate validators
|   |   |-- geoTriageUtils.ts                        # Deterministic Haversine distance & client-side triage preview math
|   |   |-- chartUtils.ts                            # Dynamic scaling and N=0 baseline utilities for Shared/Charts/
|   |   `-- Assets/                                  # GLOBAL CALLING IMPORT -- Constants, barangay coordinates, agency metadata
|   |       |-- data.ts                              # GLOBAL: Urbiztondo 21 Barangays coordinates, agency definitions, severity scales
|   |       |-- incidentSeedData.ts                  # GLOBAL: Deterministic fallback constants (only when explicitly testing offline)
|   |       `-- links.ts                             # GLOBAL: Satellite tile URLs, CDN asset paths, emergency hotlines
|   |
|   `-- Endpoints/                                   # GLOBAL CALLING IMPORT -- API endpoint stubs (Frontend -> Backend bridge)
|       |-- apiClient.ts                             # Typed HTTP client: Cookie credentials + Bearer token, ApiResponse<T> unwrapping
|       |-- authApi.ts                               # POST /api/register, POST /api/login, GET /api/session, POST /api/logout
|       |-- reportsApi.ts                            # GET/POST /api/reports + dispatches CustomEvent('resqtrack:report')
|       |-- fixturesApi.ts                           # GET/PATCH /api/fixtures -- Satellite map pin & trajectory fixtures
|       |-- dutyUnitsApi.ts                          # GET/PATCH /api/duty-units -- Agency responder unit availability & dispatch
|       |-- alertsApi.ts                             # GET/POST /api/alerts -- AlertReadState synchronization
|       |-- Admin/                                   # Super Admin (LDRRMO) API endpoint stubs
|       |   |-- userGovernanceApi.ts                 # GET /api/users, PATCH /api/users/:id/status, GET /api/users/:id/captures/:kind
|       |   |-- settingsApi.ts                       # GET/PUT /api/settings -- System-wide deterministic configuration
|       |   `-- auditApi.ts                          # GET /api/audit-logs, GET /api/audit-logs/verify-chain
|       |-- Responder/                               # Responder (RHU / FIRE / PNP) API endpoint stubs
|       |   |-- dispatchApi.ts                       # PATCH /api/responder/dispatch, unit status transitions, scene arrival
|       |   `-- agencyRosterApi.ts                   # GET/POST /api/responder/roster -- Shift check-in & unit readiness
|       `-- Civilian/                                # Civilian (UG Resident) API endpoint stubs
|           |-- sosApi.ts                            # POST /api/civilian/sos -- 1-tap emergency beacon + photo Data URL
|           `-- myReportsApi.ts                      # GET /api/civilian/my-reports -- Personal submitted incident history
```

---

## 5) Frontend -- UserRoles Modules (`UserRoles/Features/Pages/`)

> **Rule:** `UserRoles/` are strictly SEPARATE from `LANDING_PAGE/`.
> Each role portal (`AdminsPanel` for `LDRRMO`, `RespondersPanel` for `RHU` / `FIRE` / `PNP`, and `CiviliansPanel` for `UG Residents / Civilians`) is its own isolated vertical slice.
> Do NOT import internal components across role panels. Shared primitives must come from `@/Shared`, and role-specific adaptations must live in `[Panel]/Shared/`.

```
Project system ENGINE/FRONTEND/
`-- src/
    `-- UserRoles/                                   # WHERE ALL AUTHENTICATED ROLE PORTALS LIVE -- separate from LANDING_PAGE
        `-- Features/                                # UserRole feature slices
            `-- Pages/                               # Route-level page assemblies -- no business logic
                |
                |-- AdminsPanel/                     # SUPER ADMIN VERTICAL SLICE -- LDRRMO Command & Governance Console
                |   |-- Pages/                       # All LDRRMO Admin route pages
                |   |   |-- AdminDashboard.tsx       # NAVIGATE -- Executive command overview, KPIs & live triage velocity (/admin/dashboard)
                |   |   |-- SatelliteMonitorPage.tsx # NAVIGATE -- Live Urbiztondo Satellite Map, IncidentFixtures & geofences (/admin/map)
                |   |   |-- IncidentsTriagePage.tsx  # NAVIGATE -- Master Incident Triage Board, severity scoring & multi-agency dispatch (/admin/incidents)
                |   |   |-- UserVerificationPage.tsx # NAVIGATE -- Biometric Face & ID PNG Data URL inspection + Approve/Reject/Suspend (/admin/users)
                |   |   |-- DutyRosterPage.tsx       # NAVIGATE -- Cross-agency DutyUnit fleet & commander status board (/admin/duty-units)
                |   |   |-- AgencyCoordinationPage.tsx# NAVIGATE -- LDRRMO <-> RHU / FIRE / PNP inter-agency command bridge (/admin/agencies)
                |   |   |-- AnalyticsReportsPage.tsx # NAVIGATE -- Barangay heatmap, response time curves & CSV/PDF export (/admin/analytics)
                |   |   |-- AlertsBroadcastPage.tsx  # NAVIGATE -- Municipal emergency alerts & AlertReadState tracking (/admin/alerts)
                |   |   |-- AuditTrailPage.tsx       # NAVIGATE -- Immutable SHA-256 hash-chained AuditLog inspector (/admin/audit-logs)
                |   |   |-- SystemSettingsPage.tsx   # NAVIGATE -- Deterministic triage weights, geofence & Settings editor (/admin/settings)
                |   |   `-- index.ts                 # BARREL -- Clean exports for all LDRRMO admin route pages
                |   |-- Components/                  # Admin-specific presentational UI components
                |   |   |-- BiometricCaptureInspector.tsx # Side-by-side ID Card PNG + Live Face PNG viewer (/api/users/:id/captures/:kind)
                |   |   |-- TriageCommandBoard.tsx   # Deterministic priority queue table with agency dispatch triggers
                |   |   `-- SatelliteTacticalMap.tsx # Interactive satellite map canvas with IncidentFixture pins & Haversine rings
                |   `-- Shared/                      # Role-scoped adapters (calls global Shared/ defaults, applies LDRRMO admin styling)
                |       |-- AdminButton.tsx          # Delegates to Shared/Button with LDRRMO command defaults
                |       |-- RadioGroupField.tsx      # Delegates to Shared/RadioButton with tactical field grouping
                |       |-- NotificationUI.tsx       # LDRRMO command alert popup
                |       `-- AdminModalCard.tsx       # Delegates to Shared/DefaultFloatingModalCard
                |
                |-- RespondersPanel/                 # RESPONDER VERTICAL SLICE -- RHU (Medical), FIRE (BFP), PNP (Police) Terminals
                |   |-- Pages/                       # Responder route pages
                |   |   |-- ResponderDashboard.tsx   # NAVIGATE -- Agency-filtered active dispatches & unit telemetry (/responder/dashboard)
                |   |   |-- LiveDispatchMapPage.tsx  # NAVIGATE -- Turn-by-turn Haversine vector map & IncidentFixture pin (/responder/map)
                |   |   |-- AssignedIncidentsPage.tsx# NAVIGATE -- Agency triage queue (RHU / FIRE / PNP) & status updates (/responder/incidents)
                |   |   |-- FieldReportCapturePage.tsx# NAVIGATE -- On-scene Camera FAB PNG evidence & situation update (/responder/report)
                |   |   |-- UnitStatusRosterPage.tsx # NAVIGATE -- DutyUnit availability toggle (Available/Dispatched/EnRoute/OnScene) (/responder/roster)
                |   |   |-- ResponderAlertsPage.tsx  # NAVIGATE -- Agency dispatch alerts & AlertReadState ack (/responder/alerts)
                |   |   `-- index.ts                 # BARREL -- Clean exports for all responder route pages
                |   |-- Components/                  # Responder-specific UI components
                |   |   |-- UnitStatusSwitchCard.tsx # 1-click DutyUnit status transition bar
                |   |   `-- AgencyTriageCard.tsx     # Agency-badged (RHU Emerald / FIRE Crimson / PNP Cobalt) incident card
                |   `-- Shared/                      # Role-scoped adapters (calls global Shared/ defaults, applies Responder defaults)
                |       |-- ResponderButton.tsx      # Delegates to Shared/Button with agency-aware tactical defaults
                |       |-- RadioGroupField.tsx      # Delegates to Shared/RadioButton
                |       `-- ResponderModalCard.tsx   # Delegates to Shared/DefaultFloatingModalCard
                |
                `-- CiviliansPanel/                  # CIVILIAN VERTICAL SLICE -- UG Residents / Civilians Emergency Portal
                    |-- Pages/                       # Civilian route pages
                    |   |-- CivilianHomePage.tsx     # NAVIGATE -- Emergency SOS dashboard, Camera FAB & live advisories (/civilian/home)
                    |   |-- ReportAccidentPage.tsx   # NAVIGATE -- Camera capture PNG Data URL + GPS accident report wizard (/civilian/report)
                    |   |-- MyIncidentReportsPage.tsx# NAVIGATE -- Live status tracker for citizen's submitted reports (/civilian/my-reports)
                    |   |-- CommunityHazardMapPage.tsx# NAVIGATE -- Verified municipal hazard & evacuation center map (/civilian/map)
                    |   |-- CivilianAlertsPage.tsx   # NAVIGATE -- Municipal evacuation alerts & AlertReadState history (/civilian/alerts)
                    |   |-- CivilianProfilePage.tsx  # NAVIGATE -- Verified citizen biometric badge & barangay profile (/civilian/profile)
                    |   `-- index.ts                 # BARREL -- Clean exports for all civilian route pages
                    |-- Components/                  # Civilian-specific UI components
                    |   |-- EmergencyCameraFab.tsx   # Floating Action Button triggering instant camera capture & 'resqtrack:report'
                    |   `-- CitizenReportTrackerCard.tsx # Step-by-step live status bar (Reported -> Verified -> Dispatched -> OnScene -> Resolved)
                    `-- Shared/                      # Role-scoped adapters (calls global Shared/ defaults, applies Civilian defaults)
                        |-- CivilianButton.tsx       # Delegates to Shared/Button with high-contrast emergency accessibility defaults
                        |-- RadioGroupField.tsx      # Delegates to Shared/RadioButton
                        `-- CivilianModalCard.tsx    # Delegates to Shared/DefaultFloatingModalCard
```

### Frontend Layer Rules

| Layer          | Purpose                    | Calling Scope | What Belongs                                           | What is Forbidden                              |
|----------------|----------------------------|---------------|--------------------------------------------------------|------------------------------------------------|
| Pages/         | Route-level composition    | Route only    | Layout assembly, route entry points                    | Business logic, API calls, feature duplication |
| Features/      | Vertical slice ownership   | Feature only  | Workflow logic, feature hooks, feature UI              | Global state, shared UI, infrastructure        |
| Endpoints/     | Backend bridge             | **GLOBAL**    | API call functions, request/response TS types, CustomEvent dispatch | Business rules, UI rendering      |
| Shared/        | Shared UI primitives       | **GLOBAL**    | Modals, buttons, camera capture modal, `Charts/`       | Feature-specific logic, API calls              |
| LayoutBars/    | Global layout frames       | **GLOBAL**    | Layout shells, headers, footers, collapsible sidebars  | Business logic, API calls                      |
| LayoutStyles/  | Global design tokens & CSS | **GLOBAL**    | CSS variables, color tokens, `FontSyle/` typography    | Component-specific ad-hoc styles/hex colors    |
| Hooks/         | Global reactive behavior   | **GLOBAL**    | `useFluidResposiveness`, `useRefreshTelemetry`, toasts | Feature-specific state machines                |
| Libs/Assets/   | Constants & static data    | **GLOBAL**    | Urbiztondo barangay coords, agency metadata, links     | UI components, business logic                  |
| Assets/        | Raw static assets & 3D     | **GLOBAL**    | Images, agency seals, SVGs, Three.js radar engines     | Any application logic or direct API calls      |

---

## 5B) Global Calling Imports & Responsiveness Architecture (Universal Guide)

> **Core Principle:** Global Calling Imports are shared across ALL vertical slices (`LANDING_PAGE`, `AdminsPanel`, `RespondersPanel`, `CiviliansPanel`) without boundary violations.
> Every developer and AI agent MUST recognize these 7 directories as universally callable imports.
> NEVER duplicate global logic, styling tokens, charts, or device calculations inside individual feature slices.

```
GLOBAL CALLING IMPORT ROSTER:
1. src/Hooks/                 --> Global hooks (useFluidResposiveness.ts, useResponsive.ts, useDebounce.ts, usePagination.ts, useTableDraggable.ts, useToasts.ts, usePagesGlobalRefresh.ts, useRefreshTelemetry.ts, useNotification.ts)
2. src/Shared/                --> Global UI primitives (Button, Checkbox, RadioButton, Dropdown, SearchBar, DefaultFloatingModalCard, CameraCaptureModal, SkeletonLoader, Charts/*)
3. src/LayoutBars/            --> Global layout frames (LandingLayout, AdminLayout, ResponderLayout, CivilianLayout, Header, Sidebar, Footer)
4. src/LayoutStyles/          --> Global styling tokens & CSS variables (MainLayout.css, PartLayout.css, index.css)
   `-- FontSyle/              --> Global typography system & font classes (fontStyles.css)
5. src/Libs/Assets/           --> Global static constants & barangay/agency catalogs (data.ts, incidentSeedData.ts, links.ts)
6. src/Endpoints/             --> Global API client stubs bridging to .NET 10 backend (apiClient.ts, authApi.ts, reportsApi.ts, Admin/, Responder/, Civilian/)
7. src/Assets/                --> Global raw media (images/, videos/, icons/) and 3D tactical scenes (threejs/)
```

### 1) `Hooks/` as a Global Calling Import (`useFluidResposiveness.ts`)
- **Location:** `src/Hooks/useFluidResposiveness.ts`
- **CRITICAL RULE:** Responsiveness for any device (small handheld field phones used by responders/civilians up to 4K multi-monitor LDRRMO command walls) MUST be placed in `Hooks/useFluidResposiveness.ts`.
- **Forbidden:** NEVER write ad-hoc `window.addEventListener('resize')` or duplicated breakpoint queries directly inside React page components!
- **Capabilities of `useFluidResposiveness.ts`:**
  - **Breakpoint Flags:** `isMobileSmall` (< 480px), `isMobile` (< 768px), `isTablet` (768px-1023px), `isLaptop` (1024px-1279px), `isDesktop` (1280px-1919px), `isLargeDesktop` (>= 1536px), `isUltraWide` (>= 1920px).
  - **Fluid Scaling Functions:**
    - `getFluidClamp(minPx, maxPx, minVw?, maxVw?) => string`
    - `getFluidPx(minPx, maxPx, minVw?, maxVw?) => number`
  - **Real-Time Report Sync (`useRefreshTelemetry.ts`):**
    - Subscribes to `window.addEventListener('resqtrack:report', handler)` and periodic polling intervals so any newly submitted accident report immediately updates the Satellite Map, Triage Board, and Duty Roster without page reload.

### 2) `Shared/` as Global Primary Calling & Role-Scoped `Shared/` Adapters
- **Primary Global Root:** `Project system ENGINE/FRONTEND/src/Shared`
  - Houses `Button.tsx`, `Checkbox.tsx`, `RadioButton.tsx`, `Dropdown.tsx`, `SearchBar.tsx`, `DefaultFloatingModalCard.tsx`, `CameraCaptureModal.tsx`, `SkeletonLoader.tsx`, `DragDropFileUpload.tsx`, `ImageGallery.tsx`, `TreeView.tsx`, and `Charts/` (`LinearCurveyChart.tsx`, `BarGraphChart.tsx`, `PieGraphChart.tsx`, `HeatmapChart.tsx`).
  - Every chart component in `Shared/Charts/` enforces graceful **$N=0$ empty database baseline rendering** (`0`, `0.0%`, flat zero-line / empty ring state) and never renders `NaN` or fake placeholder statistics.
- **Role-Scoped Shared Adapters (`[UserRole]/Shared/`):**
  - `UserRoles/Features/Pages/AdminsPanel/Shared` (`AdminButton.tsx`, `AdminModalCard.tsx`, `RadioGroupField.tsx`, `NotificationUI.tsx`)
  - `UserRoles/Features/Pages/RespondersPanel/Shared` (`ResponderButton.tsx`, `ResponderModalCard.tsx`, `RadioGroupField.tsx`)
  - `UserRoles/Features/Pages/CiviliansPanel/Shared` (`CivilianButton.tsx`, `CivilianModalCard.tsx`, `RadioGroupField.tsx`)
  - **Delegation Rule:** Role-scoped `Shared/` components MUST import and delegate to the global `src/Shared` primitives, applying only role-specific prop defaults and semantic token presets. Never create standalone disconnected primitive forks.

---

## 5C) Dynamic RBAC Login & Elimination of Unit Selector Buttons

> **Core Invariant:** Authentication forms MUST NOT require the user to manually select their role or unit via client-side tabs, radio buttons, or dropdowns.
> The backend alone deterministically establishes identity and authorization through Scrypt hash verification.

```
+----------------------------------------------------------------------------------+
|                     UNIFIED DYNAMIC RBAC AUTHENTICATION FLOW                     |
+----------------------------------------------------------------------------------+
| 1. User inputs Email & Password into single unified card (NO Role/Unit Buttons) |
| 2. Frontend posts payload: { email, password, portalOrigin } -> POST /api/login   |
| 3. Backend verifies Scrypt hash with CryptographicOperations.FixedTimeEquals     |
| 4. Backend extracts verified User.Role (LDRRMO_Admin / Responder / Civilian)     |
|    and User.Unit (RHU / FIRE / PNP / None)                                       |
| 5. Backend responds with JWT/session cookie and TargetDashboardUrl:              |
|    - Civilian -> /civilian/dashboard                                             |
|    - Responder (RHU, FIRE, PNP) -> /responder/dashboard                          |
|    - LDRRMO_Admin -> http://127.0.0.1:5174/admin/dashboard (cross-port redirect) |
+----------------------------------------------------------------------------------+
```

### Visual Specifications (`LoginPage.tsx` & `AdminLoginPage.tsx`):
- **Background & Hero Geometry:** Deep crimson radial gradient backdrop (`#1a0209` to `#340313`) featuring the giant stylized platinum/silver 'R' structural mark (`.bg__strip`, `.bg__disc`, `.bg__wedge`).
- **Responders Team Cutout Asset:** Verified authentic cutout image (`/img/responders.png`) displaying the 4 tactical cadres: RHU Medic with red trauma kit, BFP Firefighter in turnout gear with hose, PNP Police Officer in tactical plate carrier, and Emergency Commander in safety helmet.
- **Brand Typography:** High-contrast bold mark "RESQTRACK", lead "Smart Emergency Response", sub "System with Image Processing and Real-Time Tracking", and glowing crimson accent bar (`.brand__bar`).
- **Port 5174 Dedicated Admin Portal (`AdminLoginPage.tsx`):** Tactical command center styling (deep slate/navy `#050d15`, glowing clearance beacon `PORT 5174 EXCLUSIVE EXECUTIVE GATEWAY`), strictly reserved for LDRRMO Administrators.

---

## 5D) Admin User Governance Full CRUD & Real-Life Philippine Emergency Entities

> **Core Invariant:** LDRRMO Administrators have complete, safe, and audited lifecycle control over all system accounts directly from `UserManagementPage.tsx`, backed by EF Core soft-deletion and chained cryptographic audit logs.

### 1) The 4 Dedicated User Governance Modals:
1. **`AddUserModal.tsx`**: 5-step registration wizard supporting all 5 operational roles:
   - *Step 1: Personal Details* (FirstName, MiddleName, Surname, Suffix, DOB, Sex, BloodType, Phone, Emergency Contacts).
   - *Step 2: Philippine Address* (Province: Zamboanga del Norte, City/Municipality: Dipolog City, Barangay, Street/Purok).
   - *Step 3: Role & Station Assignment* (Role: Civilian, Responder, LDRRMO_Admin; Unit: RHU, FIRE, PNP; Station/Barangay).
   - *Step 4: Statutory Role Credentials* (PRC License, BFP Rank, Badge #, etc., dynamically shown).
   - *Step 5: Account Setup* (Email, min 12-char password).
2. **`ViewUserDetailModal.tsx`**: Comprehensive dossier card with emergency contact information, blood type, address hierarchy, role credentials, live biometric capture streaming (`/api/users/{id}/captures/id` and `/api/users/{id}/captures/face`), and audit timestamps.
3. **`EditUserModal.tsx`**: Profile editor for updating contact info, address, status (`Verified`, `Suspended`, `Pending`), station, and rank without exposing raw credentials.
4. **`DeleteUserConfirmModal.tsx`**: Danger-tier soft-delete dialog with session revocation and chained SHA-256 cryptographic audit trail.

### 2) Real-Life Philippine Emergency Entity Schema:
- **Shared Personal:** `FirstName`, `MiddleName`, `Surname`, `Suffix` (Jr., Sr., III), `DateOfBirth`, `Sex`, `BloodType` (O+, O-, A+, A-, B+, B-, AB+, AB-).
- **Address Breakdown:** `Province` (Zamboanga del Norte), `CityOrMunicipality` (Dipolog City), `Barangay`, `StreetOrPurok`, computed `FullAddress`.
- **Emergency Contact:** `EmergencyContactName`, `EmergencyContactPhone`, `EmergencyContactRelationship`.
- **Civilian Residents:** `GovernmentIdType` (PhilSys, Driver's, Passport, PRC, Postal, Voter's), `GovernmentIdNumber`, `ResidencyCategory`, `VulnerabilityFlags` (Senior, PWD, Pregnant, Chronic Conditions).
- **RHU Medics:** `MedicalLicenseNumber` (PRC), `MedicalCadre` (MD, RN, EMT-B, EMT-A, BHW), `StationHealthCenter`, `MedicalCertifications` (BLS, ACLS, PHTLS), `AmbulanceCallSign`.
- **BFP Firefighters:** `FirefighterRank` (FO1 to FCINSP), `BfpBadgeNumber`, `FireStation`, `FireSpecialization` (Structural, Hazmat, SRU, EMS, Arson), `ApparatusCallSign`.
- **PNP Police Officers:** `PoliceRank` (Patrolman to PMAJ), `PnpBadgeNumber`, `PrecinctOrStation`, `PoliceAssignment` (Patrol, Traffic Investigation, SOCO, SWAT), `SidearmSerial`.
- **LDRRMO Admin:** `PlantillaNumber`, `ExecutiveDesignation`, `ClearanceLevel`.
- **Soft-Delete Governance:** `IsDeleted` (bool), `DeletedAt` (DateTime?), `DeletedBy` (string), automatically filtered by EF Core `entity.HasQueryFilter(u => !u.IsDeleted)`.

---

## 6) Backend Vertical Slice Structure (.NET 10 / ASP.NET Core / C#)

> **Rule:** Every layer has one responsibility.
> Controllers call Services. Services call Repositories. Repositories call `AppDbContext`.
> Helpers and Infrastructure are utilities -- they never own business workflows.
> **ALL layers (Repositories, Services, Controllers, Helpers) MUST use clean, readable expression-bodied lambda expressions (`=>`) for all synchronous and asynchronous operations.**

```
Project system ENGINE/Backend/                       # Root .NET 10 ASP.NET Core Web API solution
|
|-- Program.cs                                       # App entry point -- SecretConfiguration gate, DI, middleware pipeline, Scalar V1
|-- appsettings.json                                 # Non-secret configuration defaults
|-- appsettings.Development.json                     # Development overrides
|-- appsettings.Production.json                      # Production overrides (never commit secrets here)
|-- .env                                             # Environment variable overrides (untracked)
|-- Backend.csproj                                   # .NET 10 project file
|-- Backend.sln                                      # Solution file
|
`-- Features/                                        # Domain vertical slices -- main application logic
    |
    |-- Data/                                        # MODEL-FIRST FOUNDATION -- database shape only
    |   |-- AppDbContext.cs                          # EF Core 10 DB context -- registers 8 DbSets, configures relations (uses =>)
    |   |-- Migrations/                              # EF Core Code-First migration history
    |   |-- Models/                                  # 8 Core Entity models -- database table shape only (NO business logic)
    |   |   |-- User.cs                              # 1. Multi-role user (LDRRMO, RHU, FIRE, PNP, Civilian) + Scrypt hash + ID/Face PNG Data URLs
    |   |   |-- Session.cs                           # 2. Active auth session (TokenHash, UserId FK, ExpiresAt, IsRevoked)
    |   |   |-- Report.cs                            # 3. Incident report (ReporterId FK, Category, Severity, Agency, Lat/Lng, PhotoDataUrl, TriageScore)
    |   |   |-- IncidentFixture.cs                   # 4. Satellite map fixture (ReportId FK, DutyUnitId FK, RadiusMeters, HaversineKm, EtaMinutes)
    |   |   |-- DutyUnit.cs                          # 5. Responder unit (UnitCode, Agency, CommanderName, BaseLat/Lng, CurrentStatus)
    |   |   |-- Settings.cs                          # 6. System configuration (Key, Value, Category, UpdatedByUserId)
    |   |   |-- AlertReadState.cs                    # 7. Per-user alert read state (UserId FK, ReportId FK, IsRead, ReadAt)
    |   |   `-- AuditLog.cs                          # 8. Tamper-evident SHA-256 hash-chained audit trail (PreviousHash, CurrentHash)
    |   `-- Enums/                                   # Fixed-value enumerations -- never compute logic here
    |       |-- UserRole.cs                          # LDRRMO, RHU, FIRE, PNP, Civilian
    |       |-- AccountStatus.cs                     # Pending, Verified, Rejected, Suspended
    |       |-- AgencyType.cs                        # LDRRMO, RHU, FIRE, PNP
    |       |-- IncidentSeverity.cs                  # Low, Moderate, High, Critical
    |       |-- IncidentStatus.cs                    # Pending, Verified, Dispatched, EnRoute, OnScene, Resolved, Cancelled
    |       |-- DutyUnitStatus.cs                    # Available, Dispatched, EnRoute, OnScene, Offline
    |       `-- CaptureKind.cs                       # Id, Face
    |
    |-- Repositories/                                # DATA ACCESS LAYER -- EF Core queries only (ALL USE =>)
    |   |-- Interfaces/
    |   |   |-- IUserRepository.cs  ISessionRepository.cs  IReportRepository.cs  IIncidentFixtureRepository.cs
    |   |   `-- IDutyUnitRepository.cs  ISettingsRepository.cs  IAlertReadStateRepository.cs  IAuditRepository.cs
    |   `-- Implementations/                         # Concrete classes using expression bodies (=>)
    |       |-- UserRepository.cs  SessionRepository.cs  ReportRepository.cs  IncidentFixtureRepository.cs
    |       `-- DutyUnitRepository.cs  SettingsRepository.cs  AlertReadStateRepository.cs  AuditRepository.cs
    |
    |-- Services/                                    # BUSINESS LOGIC LAYER -- no _context, no HTTP (ALL USE =>)
    |   |-- Interfaces/
    |   |   |-- IAuthService.cs  IUserService.cs  IReportService.cs  IIncidentFixtureService.cs
    |   |   `-- IDutyUnitService.cs  ISettingsService.cs  IAlertService.cs  IAuditService.cs  ISystemHealthService.cs
    |   `-- Implementations/                         # Concrete classes using expression bodies (=>)
    |       |-- AuthService.cs  UserService.cs  ReportService.cs  IncidentFixtureService.cs
    |       `-- DutyUnitService.cs  SettingsService.cs  AlertService.cs  AuditService.cs  SystemHealthService.cs
    |
    |-- Helpers/                                     # REUSABLE DETERMINISTIC & SECURITY UTILITIES -- ALL USE =>
    |   `-- Infrastructure/
    |       |-- InputSanitizer.cs                    # Strips HTML/XSS, validates PNG Data URLs (uses =>)
    |       |-- ScryptPasswordHelper.cs              # Scrypt key derivation + CryptographicOperations.FixedTimeEquals (uses =>)
    |       |-- SessionTokenHelper.cs                # 256-bit token generation, SHA-256 hashing & constant-time compare (uses =>)
    |       |-- PermissionsHelper.cs                 # RBAC role & agency evaluation for LDRRMO / RHU / FIRE / PNP / Civilian (uses =>)
    |       |-- GeoTriageHelper.cs                   # Deterministic Haversine distance, ETA, and Triage Priority Score math (uses =>)
    |       `-- AuditHelper.cs                       # SHA-256 cryptographic hash chaining & Merkle root computation (uses =>)
    |
    |-- DBInfrastructure/                            # EXTERNAL SYSTEM INFRASTRUCTURE
    |   |-- Database/                                # DbConnectionFactory, DbHealthCheck, DatabaseSeeder (seeds root LDRRMO & Urbiztondo units)
    |   |-- Cache/                                   # CacheService, CacheKeys, TtlRules, CacheInvalidation
    |   `-- ApiTools/                                # ScalarV1Setup, SecretConfiguration
    |
    `-- Api/                                         # REST API LAYER -- ALL USE =>
        |-- Controllers/
        |   |-- AuthController.cs                    # POST /api/register, POST /api/login, GET /api/session, POST /api/logout (uses =>)
        |   |-- UsersController.cs                   # GET /api/users, PATCH /api/users/{id}/status, GET /api/users/{id}/captures/{kind} (uses =>)
        |   |-- ReportsController.cs                 # GET /api/reports, POST /api/reports, PATCH /api/reports/{id}/triage (uses =>)
        |   |-- FixturesController.cs                # GET /api/fixtures, PATCH /api/fixtures/{id} (uses =>)
        |   |-- DutyUnitsController.cs               # GET /api/duty-units, PATCH /api/duty-units/{id} (uses =>)
        |   |-- SettingsController.cs                # GET /api/settings, PUT /api/settings (uses =>)
        |   |-- AlertsController.cs                  # GET /api/alerts, POST /api/alerts/{reportId}/read (uses =>)
        |   |-- AuditController.cs                   # GET /api/audit-logs, GET /api/audit-logs/verify (uses =>)
        |   `-- HealthController.cs                  # GET /api/health (uses =>)
        |-- DTOs/
        |   |-- Requests/                            # RegisterRequest, LoginRequest, CreateReportRequest, UpdateUserStatusRequest...
        |   `-- Responses/                           # ApiResponse<T>, SessionResponse, ReportResponse, UserGovernanceResponse...
        `-- Middleware/
            |-- GlobalExceptionMiddleware.cs
            |-- RateLimitMiddleware.cs
            |-- IdempotencyMiddleware.cs
            `-- SessionVerificationMiddleware.cs     # Enforces active Session + User.Status === "verified" on every request
```

---

## 6B) Universal Lambda Expressions (`=>`) for Asynchronous and Synchronous Operations

### The Core Binding Rule
> **"Services and Repositories uses Lambda expressions for clean and easy to read for asynchronous and synchronous this one => used lambda expression for asynchronous and synchronous not only in the Services and Repositories, all uses asynchronous and synchronous"**

Every asynchronous and synchronous method across Repositories, Services, Controllers, Helpers, and Frontend Endpoint stubs MUST be written using clean, expressive **lambda expressions (`=>`)**.

### Clean Readability Standards (ResQTrack Engine Examples):

1. **Asynchronous & Synchronous Repositories (`=> await` / `=> Task.FromResult`)**:
```csharp
// [Layer: Repositories/Implementations]
public async Task<List<Report>> GetActiveReportsAsync(AgencyType? agency = null, IncidentStatus? status = null) =>
    await _context.Reports
        .AsNoTracking()
        .Include(r => r.Reporter)
        .Include(r => r.Fixture)
        .Where(r => !agency.HasValue || r.TargetAgency == agency.Value)
        .Where(r => !status.HasValue || r.Status == status.Value)
        .OrderByDescending(r => r.TriageScore)
        .ThenByDescending(r => r.CreatedAt)
        .ToListAsync();

public async Task<Report> AddAsync(Report report) =>
    (await _context.Reports.AddAsync(report)).Entity;

public Task UpdateAsync(Report report) =>
    Task.FromResult(_context.Reports.Update(report));
```

2. **Asynchronous Services with Pattern-Matching Switch Expressions (`=> await ... switch`)**:
```csharp
// [Layer: Services/Implementations]
public async Task<(bool Success, string? Error, User? User)> UpdateUserStatusAsync(Guid adminId, Guid targetUserId, AccountStatus newStatus, string? reason) =>
    await _userRepo.GetByIdAsync(targetUserId) switch
    {
        null => (false, "Target user account not found.", null),
        var user => await ExecuteStatusTransitionAsync(adminId, user, newStatus, InputSanitizer.SanitizeText(reason))
    };

public async Task<string?> GetUserBiometricCaptureAsync(Guid userId, CaptureKind kind) =>
    await _userRepo.GetByIdAsync(userId) is { } user
        ? kind switch
        {
            CaptureKind.Id => user.IdCardDataUrl,
            CaptureKind.Face => user.FaceCaptureDataUrl,
            _ => null
        }
        : null;
```

3. **Asynchronous Controllers (`=> Ok(...)` / `=> switch`)**:
```csharp
// [Layer: Api/Controllers]
[HttpGet("{id:guid}/captures/{kind}")]
[Authorize(Roles = "LDRRMO")]
public async Task<IActionResult> GetCapture(Guid id, string kind) =>
    !Enum.TryParse<CaptureKind>(kind, true, out var captureKind)
        ? BadRequest(ApiResponse<object>.Fail("Capture kind must be 'id' or 'face'."))
        : await _userService.GetUserBiometricCaptureAsync(id, captureKind) is { Length: > 0 } dataUrl
            ? Ok(ApiResponse<object>.Ok(new { userId = id, kind = captureKind.ToString().ToLowerInvariant(), dataUrl }))
            : NotFound(ApiResponse<object>.Fail("Biometric capture not found for this user."));

[HttpPatch("{id:guid}/status")]
[Authorize(Roles = "LDRRMO")]
public async Task<IActionResult> UpdateStatus(Guid id, [FromBody] UpdateUserStatusRequest request) =>
    await _userService.UpdateUserStatusAsync(CurrentUserId, id, request.Status, request.Reason) switch
    {
        (true, _, var updated) => Ok(ApiResponse<object>.Ok(updated, $"User status updated to {request.Status}.")),
        (false, var error, _) => BadRequest(ApiResponse<object>.Fail(error ?? "Unable to update status."))
    };
```

4. **Pure Synchronous Security & Geospatial Helper Utilities (`=>`)**:
```csharp
// [Layer: Helpers/Infrastructure]
// Scrypt verification using constant-time CryptographicOperations.FixedTimeEquals (timingSafeEqual)
public static bool VerifyPassword(string plainPassword, string storedDescriptor) =>
    TryParseScryptDescriptor(storedDescriptor, out var salt, out var expectedHash, out var n, out var r, out var p) &&
    CryptographicOperations.FixedTimeEquals(DeriveScryptKey(plainPassword, salt, n, r, p, expectedHash.Length), expectedHash);

// PNG Data URL Sanitization & Validation using =>
public static bool IsValidPngDataUrl(string? dataUrl) =>
    !string.IsNullOrWhiteSpace(dataUrl) &&
    dataUrl.StartsWith("data:image/png;base64,", StringComparison.Ordinal) &&
    dataUrl.Length <= MaxCaptureDataUrlBytes;

// SHA-256 Cryptographic Audit Hash Chaining using =>
public static string ComputeHash(string previousHash, string action, string targetEntity, string payload, DateTime timestamp) =>
    Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"{previousHash}|{action}|{targetEntity}|{payload}|{timestamp:O}")));
```

5. **Frontend Endpoint Stubs with CustomEvent Dispatch (`=>`)**:
```ts
// [Layer: Endpoints/reportsApi.ts]
export const submitAccidentReport = async (payload: CreateReportPayload): Promise<ReportItem> =>
  (await apiRequest<ReportItem>({ url: '/api/reports', method: 'POST', data: payload })).data is infer R
    ? (() => {
        const created = R as ReportItem;
        window.dispatchEvent(new CustomEvent('resqtrack:report', { detail: created }));
        return created;
      })()
    : Promise.reject(new Error('Failed to submit report'));
```

---

## 7) Database Vertical Slice Schema & Enterprise RDBMS Architecture (SSMS 19 SQL Server Primary)

> **Enterprise Relational Mandate & Zero SQLite Policy:**
> - **Primary RDBMS:** Microsoft SQL Server (SSMS 19) via `Microsoft.EntityFrameworkCore.SqlServer`.
> - **Dual Authentication Support:**
>   1. **Windows Authentication (Default & Recommended for SSMS 19):** `Server=localhost;Database=ResQTrackDb;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true;`
>   2. **SQL Server Authentication:** `Server=localhost;Database=ResQTrackDb;User Id=sa;Password=YourPassword123!;TrustServerCertificate=True;MultipleActiveResultSets=true;`
>   3. **LocalDB Development Preset:** `Server=(localdb)\mssqllocaldb;Database=ResQTrackDb;Trusted_Connection=True;TrustServerCertificate=True;`
> - **Secondary Supported RDBMS:** PostgreSQL (`Npgsql.EntityFrameworkCore.PostgreSQL`) and MariaDB / MySQL (`Pomelo.EntityFrameworkCore.MySql` on XAMPP).
> - **Zero SQLite Mandate:** Embedded file-based SQLite (`Microsoft.EntityFrameworkCore.Sqlite`, `resqtrack.db`) is strictly prohibited and permanently purged across all production, testing, and script environments.

### 7.1 Relational Provider Configuration (`appsettings.json`)

The backend dynamically binds to the configured database provider at startup through the `"DatabaseProvider"` setting in `Project system ENGINE/Backend/appsettings.json`:

```json
{
  "DatabaseProvider": "SqlServer",
  "ConnectionStrings": {
    "DefaultConnection": "Server=localhost;Database=ResQTrackDb;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true;",
    "SqlServer_LocalDB": "Server=(localdb)\\mssqllocaldb;Database=ResQTrackDb;Trusted_Connection=True;TrustServerCertificate=True;",
    "SqlServer_SqlAuth": "Server=localhost;Database=ResQTrackDb;User Id=sa;Password=YourPassword123!;TrustServerCertificate=True;MultipleActiveResultSets=true;",
    "PostgreSqlConnection": "Host=localhost;Port=5432;Database=ResQTrackDb;Username=postgres;Password=YourPassword123!;",
    "MySqlConnection": "Server=localhost;Port=3306;Database=ResQTrackDb;User=root;Password=;"
  }
}
```

### 7.2 Database Schema Hierarchy & 8 Core Relational Tables

```
RESQTRACKDATABASE (SSMS 19 SQL Server / PostgreSQL / MariaDB)
|
|-- Security & Identity/
|   |-- Users                    # Multi-role identity (Id, FullName, Email, Phone, Barangay, PasswordHash, Role, Status, IdCardDataUrl, FaceCaptureDataUrl, FaceVerified, CreatedAt, UpdatedAt)
|   `-- Sessions                 # Active cryptographic sessions (Id, UserId FK, TokenHash, CreatedAt, ExpiresAt, IsRevoked, RevokedAt, IpAddress, UserAgent)
|
|-- Incident Management & Triage/
|   |-- Reports                  # Public & responder reports (Id, ReporterId FK, Title, Category, Severity, TargetAgency, Latitude, Longitude, Barangay, PhotoDataUrl, TriageScore, Status, CreatedAt, UpdatedAt)
|   `-- IncidentFixtures         # Tactical satellite map fixtures (Id, ReportId FK, DutyUnitId FK, Latitude, Longitude, RadiusMeters, HaversineKm, EtaMinutes, AssignedAt, CreatedAt)
|
|-- Emergency Fleets & Roster/
|   `-- DutyUnits                # Agency responder units (Id, UnitCode, Agency, CommanderName, ContactNumber, BaseLatitude, BaseLongitude, CurrentStatus, CreatedAt, UpdatedAt)
|
|-- System Configuration & Alerts/
|   |-- Settings                 # System-wide deterministic parameters (Id, Key, Value, Category, UpdatedByUserId, UpdatedAt)
|   `-- AlertReadStates          # Per-user alert badges (Id, UserId FK, ReportId FK, IsRead, ReadAt)
|
`-- Immutable Audit Ledger/
    `-- AuditLogs                # Tamper-evident SHA-256 hash-chained trail (Id, ActorUserId, Action, TargetEntity, EntityId, PayloadJson, PreviousHash, CurrentHash, CreatedAt)
```

### 7.3 Foreign Key Invariants & Indexing Standards
- `Sessions.UserId` $\rightarrow$ `Users.Id` (`ON DELETE CASCADE`)
- `Reports.ReporterId` $\rightarrow$ `Users.Id` (`ON DELETE RESTRICT`)
- `IncidentFixtures.ReportId` $\rightarrow$ `Reports.Id` (`ON DELETE CASCADE`)
- `IncidentFixtures.DutyUnitId` $\rightarrow$ `DutyUnits.Id` (`ON DELETE SET NULL`)
- `AlertReadStates.UserId` $\rightarrow$ `Users.Id` (`ON DELETE CASCADE`)
- `AlertReadStates.ReportId` $\rightarrow$ `Reports.Id` (`ON DELETE CASCADE`)
- **Indexes:**
  - `Users(Email)` UNIQUE, `Users(Status)`, `Users(Role)`
  - `Sessions(TokenHash)` UNIQUE, `Sessions(ExpiresAt, IsRevoked)`
  - `Reports(Status, TargetAgency)`, `Reports(TriageScore DESC, CreatedAt DESC)`
  - `DutyUnits(Agency, CurrentStatus)`
  - `AlertReadStates(UserId, ReportId)` UNIQUE composite
  - `AuditLogs(PreviousHash, CurrentHash)`

---

## 8) CommandStart Operations & CLI Execution Engine (`CommandStart/`)

The **`CommandStart/`** directory is the centralized operational command center and developer runtime harness for the entire workspace. It sits at the root alongside `Md data/`, `Obsidian Memory Engine/`, and `Project system ENGINE/`.

### 8.1 Architecture & Core Execution Files

```
CommandStart/
|-- manage.ps1              # Unified PowerShell CLI lifecycle orchestrator (start, stop, build, test, migrate, seed, status)
|-- cli.ps1                 # Interactive management utility (incident injection, user verification, database diagnostics)
|-- start-dev.bat           # 1-click Windows batch launcher: spawns Backend (.NET 10 :5000) & Frontend (Vite :5173)
|-- stop-all.bat            # Graceful process terminator: kills dotnet and vite/node listeners, freeing reserved ports
|-- setup-db.ps1            # Automated EF Core migration application and database seed executor
|-- health-check.ps1        # Real-time health probe querying /api/health, database connection, and frontend responsiveness
`-- README_COMMANDS.md      # CLI reference manual and troubleshooting playbook
```

### 8.2 Execution Contracts & Operational Specifications

1. **`manage.ps1` -- Master System Lifecycle Orchestrator**:
   - Syntax: `.\CommandStart\manage.ps1 <command> [options]`
   - Supported Commands:
     - `start`: Launches backend and frontend in concurrent managed sessions.
     - `stop`: Gracefully terminates all active processes and releases ports 5000 and 5173.
     - `restart`: Executes `stop` followed by clean `start`.
     - `build`: Runs full-solution compilation (`dotnet build` + `npm run build`).
     - `test`: Executes backend and frontend automated test suites.
     - `migrate`: Runs EF Core database migrations via `dotnet ef database update`.
     - `seed`: Executes `DatabaseSeeder` to bootstrap root LDRRMO admin and initial Urbiztondo duty units.
     - `status`: Inspects process status, CPU/memory utilization, and port bindings.
     - `health`: Performs end-to-end HTTP health checks against backend and frontend endpoints.

2. **`cli.ps1` -- Interactive Operational Console**:
   - Interactive diagnostic utility for administrators and developers.
   - Allows live generation of mock emergency reports, instant verification/suspension of user accounts, inspection of SHA-256 audit log chains, and triggering of custom event telemetry.

3. **`start-dev.bat` -- 1-Click Development Environment Runner**:
   - Launches two dedicated console sessions simultaneously:
     - Session A: ASP.NET Core Web API on `http://localhost:5000` via `dotnet run --project "Project system ENGINE\Backend\Backend.csproj"`.
     - Session B: Vite Development Server on `http://localhost:5173` via `npm run dev --prefix "Project system ENGINE\Frontend"`.

4. **`stop-all.bat` -- Fast Graceful Shutdown**:
   - Identifies and terminates processes bound to ports 5000, 5001, and 5173.
   - Prevents stale port locking and orphaned background processes on Windows.

5. **`setup-db.ps1` & `health-check.ps1`**:
   - `setup-db.ps1`: Ensures Microsoft SQL Server (SSMS 19) / configured enterprise RDBMS schema is up-to-date via EF Core migrations and populated with seed entities.
   - `health-check.ps1`: Polls `http://localhost:5000/api/health` and `http://localhost:5173` with retry loops and latency logging.

---

## 9) Mandatory Multi-Agent Dispatch Rule & Coordinated Engineering Squad Architecture

### 9.1 The Binding Multi-Agent Dispatch Rule

> **Mandatory Multi-Agent Dispatch Rule:**  
> **After deep brainstorming and planning are accurately completed, the agent runtime MUST ALWAYS perform parallel dispatch of a minimum of 5 to 7 (or 8) specialized subagents to execute implementation tasks concurrently like a coordinated engineering squad:**  
> - **Subagent 1: Team Leader / Coordinator & Integration Officer**  
> - **Subagent 2: Backend .NET 10 & API Architecture Specialist**  
> - **Subagent 3: Frontend UI / HTML-to-TSX Intact UI Converter**  
> - **Subagent 4: Database, EF Core & Migrations Specialist**  
> - **Subagent 5: CommandStart Scripts & CLI Operations Engineer**  
> - **Subagent 6: Obsidian Memory Engine & P.A.R.A. Knowledge Graph Maintainer**  
> - **Subagent 7: Quality Assurance, Verification & Automated Test Runner**  
> - **Subagent 8: Security Guardian & Cryptographic Audit Specialist**  

### 9.2 Subagent Roles, Boundaries & Execution Matrix

| Subagent | Role Title | Primary Responsibilities | Dedicated Write Scope |
|---|---|---|---|
| **Subagent 1** | **Team Leader / Coordinator & Integration Officer** | Orchestrates squad workflow, monitors agent deliverables, validates cross-cutting flowchains, manages inter-agent messaging, handles merge conflicts, and reports final status to the root caller. | Root governance, integration matrices, executive summaries |
| **Subagent 2** | **Backend .NET 10 & API Architecture Specialist** | Implements ASP.NET Core Web API controllers, services, repositories, and middleware with 100% universal lambda (`=>`) syntax; configures Scalar V1 OpenAPI documentation. | `Project system ENGINE/Backend/Features/` (Api, Services, Repositories, Helpers) |
| **Subagent 3** | **Frontend UI / HTML-to-TSX Intact UI Converter** | Executes the Intact UI conversion flowchain; builds React 19 + TypeScript + Tailwind CSS pages and slices; integrates `useFluidResposiveness.ts` and `Shared/Charts/` with 100% visual fidelity. | `Project system ENGINE/Frontend/src/` (`LANDING_PAGE/`, `UserRoles/`, `Shared/`, `LayoutBars/`) |
| **Subagent 4** | **Database, EF Core & Migrations Specialist** | Maintains EF Core 10 `AppDbContext`, 8 core relational entities, migrations, indexes, seed data, and SQL Server (SSMS 19 primary) / PostgreSQL / MariaDB relational integrity under the Zero SQLite Mandate. | `Project system ENGINE/Backend/Features/Data/` (Models, Enums, Migrations, AppDbContext.cs) |
| **Subagent 5** | **CommandStart Scripts & CLI Operations Engineer** | Authors, tests, and maintains all operational launcher scripts (`manage.ps1`, `cli.ps1`, `start-dev.bat`, `stop-all.bat`, `setup-db.ps1`, `health-check.ps1`) in `CommandStart/`. | `CommandStart/` |
| **Subagent 6** | **Obsidian Memory Engine & P.A.R.A. Knowledge Graph Maintainer** | Organizes and synchronizes persistent knowledge in `Obsidian Memory Engine/` across P.A.R.A. folders (`00_Inbox` through `04_Archive`), Zettelkasten notes, and Graphify AST cache in `Md data/MemoryCache/graphify-out/`. | `Obsidian Memory Engine/`, `Md data/MemoryCache/` |
| **Subagent 7** | **Quality Assurance, Verification & Automated Test Runner** | Executes end-to-end compilation checks (`dotnet build`, `npm run build`), unit/integration test suites, $N=0$ empty database baseline checks, and automated verification loops. | Test suites, verification logs, QA checklists |
| **Subagent 8** | **Security Guardian & Cryptographic Audit Specialist** | Enforces Scrypt KDF + `CryptographicOperations.FixedTimeEquals` (`timingSafeEqual`), SHA-256 tamper-evident audit chaining, input sanitization, RBAC role guard validation, and secret leak prevention. | Security helpers, audit verification endpoints, middleware guards |

### 9.3 Parallel Execution Lifecycle & Synchronization Rules

```
Brainstorming & Planning (Complete & Approved)
                    |
                    v
[Mandatory Parallel Dispatch: 5 to 8 Specialized Subagents]
  |-- Subagent 1: Squad Coordination & Milestone Tracking
  |-- Subagent 2: Backend .NET 10 API & Universal Lambdas (=>)
  |-- Subagent 3: Frontend Intact UI TSX & Fluid Responsiveness
  |-- Subagent 4: Database EF Core Models & Relational Migrations
  |-- Subagent 5: CommandStart Scripts & CLI Management
  |-- Subagent 6: Obsidian Knowledge Graph & P.A.R.A. Vault
  |-- Subagent 7: QA Verification, Build Checks & Test Sweeps
  `-- Subagent 8: Cryptographic Audits & Security Hardening
                    |
                    v
Inter-Agent Synchronization & Peer Messaging (send_message)
                    |
                    v
Verification Gate: 'dotnet build' (0 errors) + 'npm run build' (0 errors)
                    |
                    v
Final Integration & Consolidated Delivery Report
```

1. **Non-Overlapping File Ownership**: Each subagent writes strictly within its designated directory scope. Cross-scope modifications require explicit peer message handoffs to prevent race conditions.
2. **Deterministic Completion Evidence**: No task is marked complete without concrete machine verification (e.g., successful build outputs, passing tests, zero TypeScript errors).
3. **Continuous Memory Logging**: Subagents log architectural decisions and lessons learned back to `Obsidian Memory Engine/` and `Md data/MemoryCache/` for durable cross-session memory.

---

## 10) Cache Architecture

```
Cache Layers:
1. In-Memory Cache (IMemoryCache)           # Level 1 -- low-latency local lookup (settings, active duty unit locations, geofence definitions)
2. Distributed Cache (IDistributedCache)     # Level 2 -- Redis provider for multi-node deployments
```

### Cache Key Standards & Invalidation Triggers
- `settings:all` $\rightarrow$ Invalidated on `PUT /api/settings`
- `reports:active:{agency}` $\rightarrow$ Invalidated on `POST /api/reports` and `PATCH /api/reports/{id}/triage`
- `duty_units:roster` $\rightarrow$ Invalidated on `PATCH /api/duty-units/{id}`
- `user:session:{tokenHash}` $\rightarrow$ Evicted on `POST /api/logout` or user suspension

---

## 11) Security Rules & Cryptographic Governance

1. **Scrypt Key Derivation & Constant-Time Verification**:
   - Passwords hashed via Scrypt ($N=16384, r=8, p=1, \text{dkLen}=64$).
   - Verification MUST use `CryptographicOperations.FixedTimeEquals` to prevent side-channel timing attacks.
2. **Per-Request User Status Check**:
   - `SessionVerificationMiddleware.cs` intercepts every authenticated request, looks up the session, and re-checks `user.Status == AccountStatus.Verified` in the database. Suspended or rejected users lose access immediately.
3. **SHA-256 Tamper-Evident Audit Chaining**:
   - Every administrative, triage, and status change appends an immutable `AuditLog` entry.
   - $\text{Hash}_i = \text{SHA256}(\text{Hash}_{i-1} \parallel \text{Timestamp}_i \parallel \text{UserId}_i \parallel \text{Action}_i \parallel \text{Payload}_i)$.
4. **Input Sanitization**:
   - All string inputs (titles, descriptions, notes, names) must pass through `InputSanitizer.SanitizeText()` to strip HTML and script tags.
   - PNG Data URLs must be validated with `InputSanitizer.IsValidPngDataUrl()`.

---

## 12) File Comment Rules

Every source file in both backend and frontend MUST start with the standard 3-line metadata comment:

```csharp
// [Layer: Backend/Services/Implementations]
// Responsibility: Implements deterministic user authentication, Scrypt verification, and session token lifecycle.
// DO NOT import controller-specific HTTP context or bypass input sanitization.
```

---

## 13) Adding a New Feature -- Checklist

Follow this checklist whenever adding a new feature:
1. [ ] Define/Update Entity in `Features/Data/Models/` (if schema changes).
2. [ ] Add EF Core migration via `dotnet ef migrations add <Name>` and update database via `manage.ps1 migrate`.
3. [ ] Create/Update Repository Interface in `Features/Repositories/Interfaces/`.
4. [ ] Implement Repository in `Features/Repositories/Implementations/` using 100% `=>` lambdas.
5. [ ] Create/Update Service Interface in `Features/Services/Interfaces/`.
6. [ ] Implement Service in `Features/Services/Implementations/` using 100% `=>` lambdas and pattern-matching switches.
7. [ ] Define Request/Response DTOs in `Features/Api/DTOs/`.
8. [ ] Implement API Controller in `Features/Api/Controllers/` using 100% `=>` lambdas.
9. [ ] Register DI services and repositories in `Program.cs`.
10. [ ] Create TypeScript API stub in `src/Endpoints/` using arrow functions (`=>`).
11. [ ] Build/Update React 19 UI in `src/LANDING_PAGE/` or `src/UserRoles/[Role]Panel/` using Intact UI standards.
12. [ ] Verify compilation: `dotnet build` (0 errors) and `npm run build` (0 errors).

---

## 14) Placement Decision Guide

| Requirement | Correct Location |
|---|---|
| Public Landing / Register / Login page | `src/LANDING_PAGE/Features/Pages/` |
| LDRRMO Admin feature page | `src/UserRoles/Features/Pages/AdminsPanel/Pages/` |
| Responder terminal feature page | `src/UserRoles/Features/Pages/RespondersPanel/Pages/` |
| Civilian portal feature page | `src/UserRoles/Features/Pages/CiviliansPanel/Pages/` |
| Global UI primitive (Button, Modal, Dropdown) | `src/Shared/` |
| Global chart visualizer | `src/Shared/Charts/` |
| Global layout wrapper / header / sidebar | `src/LayoutBars/` |
| Viewport responsiveness & fluid clamp | `src/Hooks/useFluidResposiveness.ts` |
| Design tokens, CSS variables, typography | `src/LayoutStyles/MainLayout.css` / `FontSyle/fontStyles.css` |
| Frontend API client bridge | `src/Endpoints/` |
| Database Entity model | `Features/Data/Models/` |
| Database query / persistence logic | `Features/Repositories/Implementations/` (Uses `=>`) |
| Business rules, triage, validation | `Features/Services/Implementations/` (Uses `=>`) |
| Security / Cryptography helper | `Features/Helpers/Infrastructure/` (Uses `=>`) |
| API Controller | `Features/Api/Controllers/` (Uses `=>`) |
| Operational CLI runner / Batch launcher | `CommandStart/` |

---

## 15) Final Strict Rules -- Repeat and Follow Always

```
NEVER introduce or use embedded file-based SQLite (resqtrack.db, Microsoft.EntityFrameworkCore.Sqlite) in any environment.
ALWAYS use Microsoft SQL Server (SSMS 19) as primary RDBMS (Windows Auth or SQL Auth), with PostgreSQL and MariaDB as supported options.
NEVER violate the flow chain.
NEVER create spaghetti code.
NEVER mix responsibilities across layers.
NEVER bypass the architecture.
NEVER place code in the wrong layer.
NEVER skip layers in the chain.
NEVER put business logic in controllers.
NEVER put database queries (_context) in controllers.
NEVER put API calls in React page components -- use Endpoints/ files.
NEVER store secrets in frontend TypeScript/React code.
NEVER hardcode connection strings in C# files.
NEVER use any type in TypeScript -- always type strictly.
NEVER use static classes for services or repositories in .NET.
NEVER bypass dependency injection -- always use constructor injection.
NEVER run raw SQL ALTER TABLE manually -- use EF Core migrations only.
NEVER mix Landing Page code with UserRoles panel code.
NEVER mix AdminsPanel, RespondersPanel, or CiviliansPanel code with each other.
ALWAYS express all methods with clean, readable lambda expressions (=>) across all layers.
ALWAYS keep header comments on every file (layer, responsibility, forbidden).
ALWAYS keep the structure visible, predictable, and organized.
ALWAYS follow the exact flow chain in section 3.
ALWAYS place new code using section 14 placement decision guide.
ALWAYS use interfaces for every Service and Repository in .NET.
ALWAYS register new services and repositories in Program.cs via DI.
ALWAYS validate DTOs using DataAnnotations or FluentValidation.
ALWAYS sanitize public form input through InputSanitizer.cs.
ALWAYS protect admin and role-gated endpoints with [Authorize(Roles = "...")].
ALWAYS type all API request and response objects in TypeScript (no implicit any).
ALWAYS keep each UserRole panel as its own isolated vertical slice.
NEVER hardcode exact colors or raw font declarations in component/page files.
ALWAYS call and import global CSS color tokens, variables, and font classes from LayoutStyles/.
ALWAYS treat Hooks/, Shared/, LayoutBars/, LayoutStyles/, Libs/Assets/, and Endpoints/ as GLOBAL CALLING IMPORTS.
ALWAYS centralize device responsiveness (mobile, tablet, desktop, ultrawide) and fluid calculations in Hooks/useFluidResposiveness.ts.
NEVER write inline window resize event listeners or custom responsive math inside React page components.
ALWAYS preserve 100% visual fidelity during HTML-to-TSX conversion (Intact UI flowchain).
ALWAYS dispatch 5 to 8 specialized subagents in parallel once planning is locked.
NEVER display hardcoded fake or static numbers, simulated counters, or mock chart telemetry not backed by database entities. ALL metrics, counters, charts, and statuses MUST be computed dynamically from active database records and API endpoints. When zero records exist, show genuine zeros or designated empty states.
```

---

## 16) Verified Implementation State

The INCIDENT AI SYSTEM DETECTION (`ResQTrack`) workspace is fully verified:
- **Backend:** .NET 10 ASP.NET Core Web API compiles with 0 errors via `dotnet build`.
- **Frontend:** React 19 + TypeScript + Vite builds with 0 errors via `npm run build`.
- **Database:** Enterprise RDBMS schema configured for Microsoft SQL Server (SSMS 19 primary) via `Microsoft.EntityFrameworkCore.SqlServer` with Windows Authentication and SQL Authentication presets; Zero SQLite files or dependencies.
- **Operations:** Unified CLI management via `CommandStart/manage.ps1`, `CommandStart/cli.ps1`, and batch runners.

---

## 17) Master Plugins-Derived Architectural System & Operational Rules

All 29 plugins in `Md data/Plugins/` and cached in `Md data/MemoryCache/` govern system behavior:
- **Design & UI/UX:** `ui-ux-pro-max-skill`, `frontend-design`, `diagram-design` govern the Intact UI flowchain, CSS tokens, and the authoritative `/diagram-design` Markdown diagram vault in `Obsidian Memory Engine/Diagram/` (`README.md`, `FORMULAS_RHU_TELEMETRY.md`, `FLOWCHAIN_RHU_MEDIC_ARCHITECTURE.md`, `RADAR_16_POINTER_CATEGORIES_AND_5MIN_TIMER.md`, `CRUD_BUTTONS_VALUES_AND_FUNCTIONS_MATRIX.md`).
- **Security & Cryptography:** `security-guardian`, `penetrations plugins`, `wazuh` govern Scrypt + `timingSafeEqual`, SHA-256 audit chaining, and per-request status guards.
- **Reverse Engineering & Quality:** `ghidra`, `ImHex`, `radare2`, `REVERSE ENGINEER ANYTHING` inspire deterministic deep inspection.
- **Memory & Orchestration:** `agentmemory`, `OpenViking`, `graphify`, `ralph` inspire the 3-Pillar Context Architecture (ICM + Graphify + Obsidian Vault `index.md`, `log.md`, `10 - Projects/`, `20 - Areas/`, `30 - Resources/Zettelkasten/`, and `Diagram/`).

---

## 18) Claude Sonnet Strategy Pattern Architecture, Unified 5-Phase Registration, Choose-ID-Type Gate & Biometric Vision Flowchains

### 18.1 Claude Sonnet Strategy Pattern Architecture & Shared Failover Client (Open/Closed Principle -- Zero Spaghetti Code, Zero Duplication)
- Every AI vision, OCR, biometric verification, and standby governance capability MUST follow the **Strategy Pattern** and **Open/Closed Principle** (open for extension, closed for modification).
- **Shared Anthropic Messaging Client (`IClaudeMessagesClient` -> `ClaudeMessagesClient`)**:
  - Executes live Anthropic `/v1/messages` calls with **`claude-sonnet-4-6` primary** and **automatic failover to `claude-sonnet-5-5`** on HTTP `404`/`429`/`500`/`502`/`503`/`529` or transport errors.
  - No strategy or service may hardcode retired legacy Sonnet model names or return dummy standby responses.
- **Orchestration & Multi-Agent Execution Skill (`agent-calling`)**:
  - Registered at `C:\Users\provu\.gemini\config\skills\agent-calling\SKILL.md` for wave-planned, non-colliding parallel subagent execution and binary verification gates.
- New capabilities MUST be added as isolated Strategy classes implementing dedicated interfaces rather than monolithic conditional blocks (`if/else` or giant `switch` trees inside controllers/services):
  - `IStandbyGovIdAutoApproveStrategy` -- Pluggable strategy contract for standby automated Government ID verification and account approval.
  - `IStandbyResponderAutoDispatchStrategy` -- Pluggable strategy contract for multi-objective standby responder unit dispatch.
  - `IIdentityVerificationProvider` -- Strategy contract for Government ID front/back authenticity and visible-only Claude Vision OCR field extraction.
  - `IFacialVerificationProvider` -- Strategy contract for 4-phase facial geometry landmarking and 128-D descriptor extraction.
  - `IBiometricLoginValidationStrategy` -- Strategy contract for 5-layer biometric login validation against enrolled SQL Server templates.

### 18.2 Standby AI Governance Strategies
- **`ClaudeAutoApproveGovIdStrategy` (`IStandbyGovIdAutoApproveStrategy`)**:
  - Executes standby automated Government ID verification and account approval when Standby AI Mode is enabled.
  - Combines **Claude Sonnet Vision** (`claude-sonnet-4-6` primary + `claude-sonnet-5-5` automatic failover via `IClaudeMessagesClient`) multimodal inspection (document border integrity, holographic/typographic consistency, Front/Back cross-check, and extracted identity fields) with a **deterministic structural fallback** (PNG Data URL header validation, minimum resolution/byte-entropy threshold, and Philippine statutory ID regex verification) to guarantee resilient zero-downtime governance.
- **`ClaudeAutoDispatchResponderStrategy` (`IStandbyResponderAutoDispatchStrategy`)**:
  - Executes multi-objective standby responder dispatch using a deterministic weighted scoring formula:
    $$\text{Score}(u) = 0.45 \cdot S_{\text{Haversine}}(u) + 0.35 \cdot S_{\text{FairnessRotation}}(u) + 0.20 \cdot S_{\text{Workload}}(u)$$
  - **Haversine Proximity ($0.45$)**: Prioritizes units closest in geospatial distance (km) and estimated travel time to the incident coordinates.
  - **Unchosen-Unit Fairness Rotation Bonus ($0.35$)**: Prioritizes responder units that have **not yet been chosen** (or have the lowest historical dispatch selection count / longest idle interval) over repeatedly chosen units, preventing responder fatigue and starvation.
  - **Active Workload ($0.20$)**: Balances active concurrent assignments and unit readiness status (`Available` vs. loaded units).

### 18.3 Unified 5-Phase Registration Order, Choose-ID-Type Gate & Visible-Only Claude Vision OCR Flowchain
- **Unified 5-Phase Registration Sequence (`step=0..4`)**:
  `01 Role (#phase-1-role) -> 02 Gov ID & Personal Info (#phase-2-id-identity) -> 03 Facial Record (#phase-3-facial-record) -> 04 Account Credentials (#phase-4-credentials) -> 05 Review & Submit (#phase-5-review)`
```
Phase 01: Role Selection (#phase-1-role, step=0)
  |  (Responder [RHU/FIRE/PNP] or Civilian; zero silent ID type pre-fill)
  v
Phase 02: Gov ID & Personal Info (#phase-2-id-identity, step=1)
  |  (select#id-type initializes strictly at "" <option value="">Choose ID Type</option>; zero ?unit= pre-fill)
  |  (While !isIdTypeSelected -> #id-upload-locked-notice shown; #id-upload-section, front/back inputs, <IdVerificationBanner />, #personal-info-section unmounted)
  |  (Once ID type selected -> Front & Back upload -> useBackgroundIdVerification runs preflight + POST /api/identity/ocr/extract)
  |  (Backend IdentityController.ExtractOcrMultipartAsync enforces 400 MISSING_ID_TYPE if requireDualSide && blank idType; client fails closed)
  |  (IClaudeMessagesClient runs claude-sonnet-4-6 primary + claude-sonnet-5-5 failover; Two-Tier E2E injects anthropicTestWireServer.ts via Claude__Endpoint)
  |  (Distinct diagnostic error codes: MISSING_ID_TYPE, MISSING_FRONT_IMAGE, MISSING_BACK_IMAGE, PROVIDER_UNAVAILABLE, forensics 422 codes, UNREADABLE_OR_BLANK_IMAGE, INSUFFICIENT_VISIBLE_TEXT, REQUEST_FAILED)
  |  (#personal-info-section unlocks ONLY when isIdTypeSelected && idVerification.canUnlockPersonalInfo is true; mergeVisibleOcrFields preserves inputs)
  v
Phase 03: Facial Record (#phase-3-facial-record, step=2) -> Phase 04: Account Credentials (#phase-4-credentials, step=3) -> Phase 05: Review & Submit (#phase-5-review, step=4)
```

### 18.4 4-Phase 30-60 FPS Facial Recognition & Database Persistence Flowchain
```
Phase 1: CENTER (Face Forward in Oval)
  |  (User aligns face centered inside the tactical oval reticle gate)
  v
Phase 2: RIGHT
  |  (User rotates head right to capture right-profile yaw geometry)
  v
Phase 3: LEFT
  |  (User rotates head left to capture left-profile yaw geometry)
  v
Phase 4: BLINK
  |  (User performs natural eye-blink liveness challenge)
  v
30-60 FPS In-Memory Frame Cache (Retake per pose or all poses)
  |  (High-frequency 30-60 FPS frame buffer caches sharpest frame per phase in memory; user can retake an individual pose or reset all poses before finalizing)
  v
Claude AI Geometry & 128-D Descriptor Extraction
  |  (IFacialVerificationProvider extracts 128-dimensional L2-normalized embedding vector + anthropometric geometric landmark signature across the 4 pose frames)
  v
SQL Server BiometricEnrollments Persistence (DescriptorVectorJson + GeometricSignatureJson + PoseFramesJson)
     (Persists authoritative enrollment record into SQL Server 2022 `BiometricEnrollments` table containing `DescriptorVectorJson`, `GeometricSignatureJson`, and `PoseFramesJson`)
```

### 18.5 5-Layer Biometric Login Validation Pipeline (`IBiometricLoginValidationStrategy`)
```
Layer 1: Optical Liveness & Oval Reticle Gate (Floating Modal Card Live Scan)
  |  (Captures live camera stream inside a Floating Modal Card with oval reticle alignment and optical anti-spoofing liveness check)
  v
Layer 2: Claude AI Vision & Facial Geometry Descriptor Strategy
  |  (Extracts live probe 128-D facial descriptor vector and geometric landmark ratios via IFacialVerificationProvider)
  v
Layer 3: SQL Server Trained Knowledge & Multi-Pose Frame Reader
  |  (Queries SQL Server 2022 `BiometricEnrollments` for the user's enrolled `DescriptorVectorJson`, `GeometricSignatureJson`, and `PoseFramesJson`)
  v
Layer 4: 128-D Cosine Similarity (>= 0.82) & Geometric Landmark Alignment Engine
  |  (Computes deterministic 128-D Cosine Similarity score requiring >= 0.82 threshold + multi-pose geometric landmark alignment verification)
  v
Layer 5: Deterministic Validation Verdict (SUCCESS_LOGIN / INVALID)
     (Emits cryptographic audit log and returns deterministic `SUCCESS_LOGIN` with session token or `INVALID` rejection verdict)
```

### 18.6 Mandatory DO / DO NOT Rules (Strategy, Biometrics & Enterprise SQL Server)
- **DO**:
  - Use the **Strategy Pattern** (separate, single-responsibility classes and files per provider/strategy: `IClaudeMessagesClient`, `IStandbyGovIdAutoApproveStrategy`, `IStandbyResponderAutoDispatchStrategy`, `IIdentityVerificationProvider`, `IFacialVerificationProvider`, `IBiometricLoginValidationStrategy`).
  - Route all Anthropic API calls through `IClaudeMessagesClient` (`claude-sonnet-4-6` primary + `claude-sonnet-5-5` automatic failover).
  - Enforce the Unified 5-Phase registration order (`01 Role -> 02 Gov ID & Personal Info (#phase-2-id-identity)`) with the mandatory `Choose ID Type` upload gate (`#id-upload-locked-notice` before selection; `#personal-info-section` unlocked only on `isIdTypeSelected && idVerification.canUnlockPersonalInfo`), visible-only OCR (`mergeVisibleOcrFields`), and `MISSING_ID_TYPE` (`400`) fail-closed validation.
  - Use **Universal Arrow Lambdas (`=>`)** across all C# Repositories, Services, Controllers, Strategies, Helpers, and TypeScript Endpoints/Hooks/Components.
  - Enforce **strict TypeScript types (Zero `any`)** across all OCR payloads, 4-phase frame buffers, 128-D vectors, and API contracts.
  - Use **`lucide-react` icons exclusively (Zero emojis)** across all UI modals, reticles, and status badges.
  - Persist all authoritative records in **SQL Server 2022 (`localhost\SQLEXPRESS01`)**.
- **DO NOT**:
  - Write spaghetti code or deeply nested conditional blocks inside controllers or components.
  - Fabricate unseen OCR PII defaults or overwrite manual Phase 3 inputs with blank strings.
  - Duplicate OCR, biometric math, or dispatch scoring logic across components.

---

## 19) Logical Dual-BFF (Option B), Shared Database & Pure Mobile Sibling Contract (`ResQTrackPureMobile`)

- **Single Shared Backend & Database (`:1999` -> `ResQTrackDb`):** Web portals (`:1996` Admin, `:1997` Responders, `:1998` Civilian) and the Pure Native Mobile client (`ResQTrackPureMobile`) share the same `.NET 10` API, `AppDbContext`, `ResQTrackDb` (PostgreSQL 16 in Docker / SQL Server 2022 local), Redis 7 (`IDistributedCache`), and SignalR `TacticalHub` (`/hubs/tactical`).
- **Slim Mobile Responses (`GET /api/mobile/bootstrap`):** Web keeps all rich DTOs (`ReportResponse` 56 props, `DispatchRequestResponse` 22 props, `UserDetailResponse` 69 props). Mobile fetches one slim bootstrap response (`MobileSessionDto` 14 props, `MobileIncidentSummaryDto` 19 props capped `<= 50`, `MobileDispatchSummaryDto` 19 props active-only capped `<= 50`, SQL `UnreadAlertCount`, `ActiveDutyUnit`, 6-key `Settings` allowlist) to minimize payload size and request count.
- **4-Layer Admin Mobile Block (`403 ADMIN_MOBILE_FORBIDDEN`):** Any request carrying `X-Client-Portal: Mobile` or `PortalOrigin: "Mobile"` resolving to `UserRole.LDRRMO_Admin` is rejected across `SessionVerificationMiddleware`, `AuthController`, `AuthService`, and `MobileController`/`MobileService`.
- **Idempotency & Push Tokens:** `Reports.ClientRequestId` (unique filtered UUID index) deduplicates offline mobile retries (`expo-sqlite` outbox queue ONLY — never authoritative storage). `UserDeviceTokens` stores Expo push tokens via `POST /api/mobile/devices/register` and `DELETE /api/mobile/devices`.
- **Realtime Push (`TacticalHub` `/hubs/tactical`):** Pushes `ReportUpdated`, `BeaconMoved`, `DispatchOrderChanged`, `AlertBroadcast`, and `DutyUnitStatusChanged` to `user:{id}`, `role:{role}`, `admin:command`, and `unit:{RHU|FIRE|PNP}` groups.
  - Mutate existing strategy implementations when adding new integrations (add a new Strategy class instead).
  - Use SQLite or `localStorage` for authoritative user, biometric enrollment, incident, or governance records.

---

*This skill is the single authoritative source of truth for all architectural decisions in the INCIDENT AI SYSTEM DETECTION (ResQTrack) project.*

