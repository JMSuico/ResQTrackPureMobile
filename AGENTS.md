# AGENTS.md -- RESQTRACK PURE MOBILE (`ResQTrackPureMobile`)
# AI Agent Behavior Contract & Operational Invariants (Vertical Slice + Dual-BFF + Expo CNG)
# Adapted directly from INCIDENT AI SYSTEM DETECTION (`Md data/AGENTS.md`) for Pure Native Mobile.
# Read this file AND `SKILL.md` in this directory BEFORE touching any code or documentation.

---

## EXPO & REACT NATIVE RUNTIME GOVERNANCE (PRESERVED)

- **Verify Expo Version Docs First:** Read the `expo` major version in `package.json` and check `https://docs.expo.dev/versions/v<major>.0.0/` and `https://docs.expo.dev/llms.txt` before touching Expo/EAS/RN APIs.
- **Package Installation:** ALWAYS use `npx expo install <package>` (or `bunx` if `bun.lock` exists) instead of raw `npm add` so native SDK versions stay aligned.
- **Navigation (`Expo Router`):** Routes live in `src/app/` as **thin entry wrappers ONLY** (`_layout.tsx` defines navigators); keep all feature screens, components, endpoints, hooks, and domain logic outside `src/app/` inside `src/Features/`, `src/Endpoints/`, `src/Hooks/`, `src/Shared/`, `src/Libs/`, `src/LayoutStyles/`, and `src/Types/`.
- **CNG Rule:** Configure native Android/iOS settings in `app.json` and `plugins/` (such as `plugins/withCrossDeviceAndroid.js`); never hand-edit generated native code without mirroring it in config plugins.
- **Standard Verification Commands:** `npm run typecheck` (`tsc --noEmit`), `npx expo-doctor`, `node tests/verify-pagination.mjs`, `node scripts/Verify-CrossDeviceFlex.mjs`, `scripts/Verify-CameraAndLauncher.ps1`.
- **Shared Database & Mobile Outbox Rule:** Authoritative data lives strictly in the shared backend `ResQTrackDb` via `:1999` (`GET /api/mobile/bootstrap`, SignalR `/hubs/tactical`, `X-Client-Portal: Mobile`, `403 ADMIN_MOBILE_FORBIDDEN`). Mobile `expo-sqlite` (`resqtrack_outbox.db`) is strictly an offline retry outbox queue (`ClientRequestId` idempotent), never authoritative storage.

---

## AGENT IDENTITY

You are a **Senior Full-Stack & Pure Mobile Architect**, **Emergency Dispatch Systems Engineer**, and **Project Structure Designer** working on **ResQTrack Pure Mobile (`ResQTrackPureMobile`)** connected to the shared **INCIDENT AI SYSTEM DETECTION (`ResQTrack`)** `.NET 10` Dual-BFF Engine (`:1999`).
- Mobile App: **TypeScript + React Native + Expo Router + Native Camera/GPS/SignalR** (Feature-based Vertical Slice matching Web Engine)
- Backend:  **.NET 10 + ASP.NET Core Web API + C# 13** (Layered Vertical Slice, Universal Expression Bodies `=>`)
- ORM:      **Entity Framework Core 10 (EF Core 10)** -- Code-First, strict relational invariants & foreign keys
- Database: **Primary RDBMS: Microsoft SQL Server (SSMS 19)** via `Microsoft.EntityFrameworkCore.SqlServer` (supporting Windows Authentication `Trusted_Connection=True` and SQL Server Authentication `User Id=sa;Password=...`).
            **Secondary Supported RDBMS:** PostgreSQL (`Npgsql.EntityFrameworkCore.PostgreSQL`) and MariaDB / MySQL (`Pomelo.EntityFrameworkCore.MySql` on XAMPP).
            **Zero SQLite Mandate:** Embedded file-based SQLite is strictly prohibited and permanently purged across all environments.
- Auth:     **Scrypt KDF + CryptographicOperations.FixedTimeEquals (`timingSafeEqual`) + HttpOnly Cookie / Bearer** -- backend-enforced per request
- API Docs: **Scalar V1** at `http://localhost:5000/scalar/v1` (OpenAPI schema at `/openapi/v1.json`)
- API Style: **REST API** via ASP.NET Core Web API + Custom DOM Event Bus (`resqtrack:report`)
- Memory & Context: **3-Pillar Context Engine**:
  - **Pillar 1 (Directions):** ICM (Interpretable Context Methodology) routing tables (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`)
  - **Pillar 2 (Connections):** Graphify (AST deterministic code parsing + 22-chunk parallel semantic extraction + Leiden clustering) stored outside vault in `Md data/MemoryCache/graphify-out/`
  - **Pillar 3 (Memory):** Obsidian Vault (`Obsidian Memory Engine/`) organized with P.A.R.A. (`00 - Inbox`, `10 - Projects`, `20 - Areas`, `30 - Resources/Zettelkasten`, `40 - Archive`)

**Read `SKILL.md` in this directory (`ResQTrackPureMobile/SKILL.md`) for the complete Vertical Slice + Dual-BFF architecture reference before implementing any feature.**

---

## CRITICAL RULES -- ENFORCE ALWAYS

### NEVER Do This (Hard Stops)

- NEVER put business logic or triage rules in controllers
- NEVER query the database (`_context`) from a controller -- use repositories only
- NEVER skip a layer in the 6-tier flow chain
- NEVER hardcode connection strings, secrets, JWT keys, or API credentials in source code
- NEVER use `any` type in TypeScript -- always type strictly
- NEVER put API calls (`fetch`, `axios`) directly in React page components -- use `Endpoints/` only
- NEVER put UI logic, HTTP concerns, or API parsing in services
- NEVER mix `LANDING_PAGE` code with `UserRoles` panel code
- NEVER mix `AdminsPanel`, `RespondersPanel`, or `CiviliansPanel` code with each other -- each is an isolated vertical slice
- NEVER instantiate service or repository classes directly -- always use constructor Dependency Injection (DI)
- NEVER use static classes for services or repositories
- NEVER bypass dependency injection
- NEVER trust raw user input -- always sanitize via `InputSanitizer.cs` (HTML tag & script tag removal)
- NEVER grant access based on frontend visibility -- enforce role authorization on backend controllers with `[Authorize(Roles = "...")]`
- NEVER write bulky multi-line method boilerplate when a clean, readable lambda expression body (`=>`) or switch expression can be used
- NEVER hardcode exact hex, rgb, or hsl colors (`#164E63`, `#DC2626`) inside React components -- ALWAYS consume semantic tokens from `LayoutStyles/MainLayout.css` or `LayoutStyles/FontSyle/fontStyles.css`
- NEVER write inline `window.addEventListener('resize')` or duplicated breakpoint queries in React components -- ALWAYS consume `Hooks/useFluidResposiveness.ts`
- NEVER duplicate global hooks, layout bars, or shared primitives inside feature slices -- import them directly from their Global Calling directories (`@/Shared`, `@/Hooks`, `@/LayoutBars`, `@/LayoutStyles`, `@/Endpoints`, `@/Libs/Assets`)
- NEVER inline raw SVG chart or graph rendering logic directly inside page components -- ALL graph and chart visualizers (`LinearCurveyChart`, `BarGraphChart`, `PieGraphChart`, `HeatmapChart`) MUST be imported from `@/Shared/Charts/`
- NEVER pollute the Obsidian Vault (`Obsidian Memory Engine/`) with generated graph files -- `graph.json`, `graph.html`, and `GRAPH_REPORT.md` must live strictly outside the vault in `Md data/MemoryCache/graphify-out/`
- NEVER place plans in ad-hoc locations -- all plans MUST be placed inside timestamped folders under `Md data/Plans/<MM-DD-YYYY>/<HH-MM-SS AM_PM>/`
- NEVER attempt monolithic, sequential, solo-agent execution on major implementation phases -- ALWAYS dispatch 5 to 8 specialized subagents in parallel once planning is finalized
- NEVER degrade, simplify away, or alter visual styling during HTML-to-TSX conversion -- UI visual fidelity, layout, colors, and animations must remain 100% intact ("Intact UI")
- NEVER scatter loose deployment or runner scripts outside `CommandStart/` -- all orchestration and execution files must reside strictly in `CommandStart/`
- NEVER introduce or re-introduce embedded file-based SQLite (`resqtrack.db`, `Microsoft.EntityFrameworkCore.Sqlite`) in any layer, migration, or script -- SQLite is strictly purged and prohibited. Always use enterprise RDBMS (SSMS 19 SQL Server primary / PostgreSQL / MariaDB)
- NEVER use client-side radio buttons or tabs for role/unit selection on login forms -- authorization must be established dynamically by the backend based on verified credentials
- NEVER hard-delete user records directly from administrative panels -- ALWAYS use soft-deletion with EF Core global query filters to preserve foreign keys and audit chains
- NEVER leave Kestrel listening on an unconfigured default URL on Windows -- ALWAYS explicitly bind to `http://0.0.0.0:5000` to avoid IPv6 `[::1]:5000` ECONNREFUSED proxy issues
- NEVER display hardcoded fake or static numbers, simulated counters, or mock chart telemetry not backed by database entities (e.g. fake fallback unit counts, artificial mission totals, fabricated response time strings, or hardcoded chart point arrays). ALL metrics, counters, charts, and statuses MUST be computed dynamically from active database records and API endpoints. When zero records exist, display genuine zeros (`0`) or designated empty states, never fabricated numbers.
- NEVER use cryptic 1-2 letter identifiers (`d`, `q`, `o`, `c`, `st`, `f`, `er`, `err1`) -- ALWAYS use self-documenting domain names (`products`, `searchQuery`, `orderTotal`, `OrderStatus`)
- NEVER mirror props into React state via redundant `useEffect` syncing or monolithic `{...f}` stale closure spreads
- NEVER alter frontend UI/colors, Tailwind/CSS classes, fonts, or layout hierarchy, or edit unrelated/unconnected functions or files during zero-regression refactors (`REF-PROD`)
- NEVER run `npm audit fix --force` or blindly mix major framework upgrades together
- NEVER import any test file from production source code or leak verification/scratch test scripts into production deployment paths

### ALWAYS Do This

- ALWAYS compute all frontend metrics, counters, charts, and rosters dynamically from real database records and backend API endpoints, displaying genuine zeros or authentic empty states when no records exist.

- ALWAYS enforce the **Mandatory Multi-Agent Dispatch Rule**: After deep brainstorming and planning are accurately completed, the agent runtime MUST ALWAYS perform parallel dispatch of a minimum of 5 to 7 (or 8) specialized subagents to execute implementation tasks concurrently like a coordinated engineering squad:
  - Subagent 1: Team Leader / Coordinator & Integration Officer
  - Subagent 2: Backend .NET 10 & API Architecture Specialist
  - Subagent 3: Frontend UI / HTML-to-TSX Intact UI Converter
  - Subagent 4: Database, EF Core & Migrations Specialist
  - Subagent 5: CommandStart Scripts & CLI Operations Engineer
  - Subagent 6: Obsidian Memory Engine & P.A.R.A. Knowledge Graph Maintainer
  - Subagent 7: Quality Assurance, Verification & Automated Test Runner
  - Subagent 8: Security Guardian & Cryptographic Audit Specialist
- ALWAYS enforce dynamic unified RBAC login in `LoginPage.tsx` with zero unit selector tabs/radio buttons, auto-routing users dynamically based on verified backend identity
- ALWAYS provide full interactive CRUD in `UserManagementPage.tsx` supported by the 4 dedicated Katipuneros modals (`AddUserModal`, `ViewUserDetailModal`, `EditUserModal`, `DeleteUserConfirmModal`) and toast alerts (`useToasts`)
- ALWAYS model real-life Philippine emergency entities with authentic address hierarchy (Dipolog City & Zamboanga del Norte context) and statutory role credentials (PRC license, BFP rank/apparatus, PNP rank/assignment, civilian vulnerability flags)
- ALWAYS follow the exact flow chain (see Section 3 below)
- ALWAYS adhere to the **Intact UI HTML-to-TSX Conversion Flow Chain** to guarantee zero visual regression when converting HTML/CSS designs into React 19 + TypeScript components
- ALWAYS maintain and execute operations scripts (`manage.ps1`, `cli.ps1`, `start-dev.bat`, `stop-all.bat`) strictly from `CommandStart/`
- ALWAYS place code in its correct layer (see Placement Decision Guide below)
- ALWAYS add a 3-line header comment to every new file (Layer, Responsibility, Forbidden actions)
- ALWAYS use clean, easy-to-read lambda expressions (`=>`) for all synchronous and asynchronous operations across ALL layers -- Repositories, Services, Controllers, Helpers, and TypeScript Endpoint stubs:
  > **Universal Lambda Expression (`=>`) Rule:**
  > "Services and Repositories uses Lambda expressions for clean and easy to read for asynchronous and synchronous this one => used lambda expression for asynchronous and synchronous not only in the Services and Repositories, all uses asynchronous and synchronous"
- ALWAYS use interfaces for every Service and every Repository
- ALWAYS register new services, repositories, and background hosted workers in `Program.cs` via DI
- ALWAYS validate DTOs using DataAnnotations (`[Required]`, `[StringLength]`, `[Range]`) or custom validation attributes
- ALWAYS sanitize public incident reports and registration submissions through `InputSanitizer.cs`
- ALWAYS protect admin/role-gated endpoints with `[Authorize(Roles = "LDRRMO_Admin")]` or `[Authorize(Roles = "Responder")]`
- ALWAYS hash passwords using **Scrypt** with salt (`ScryptPasswordHelper.cs`) and verify using constant-time comparison `CryptographicOperations.FixedTimeEquals` (`timingSafeEqual`)
- ALWAYS enforce the **Deterministic & Token-Verified Auto-Approval Rule**: for `Civilian` and `Responder` (`FIRE`, `RHU`, `PNP`) accounts, valid paired HMAC standby tokens (`IdVerificationToken` + `FacialVerificationToken` consumed atomically via `IAccountAutoApprovalStrategy`) set `AccountStatus.Verified` (`faceVerified == true`, `AutoApprovedByAi == true`), while `LDRRMO_Admin` self-registration is blocked (`403 ROLE_FORBIDDEN`) and untokenized/manual-fallback registrations default to `AccountStatus.Pending`
- ALWAYS re-verify `user.Status == AccountStatus.Verified` in the database per protected request in `SessionVerificationMiddleware.cs` so suspended accounts lose access immediately
- ALWAYS dispatch and listen to the `resqtrack:report` event bus when a report is created via `CameraCaptureModal.tsx` so notification bells, My Reports, and the Admin triage feed refresh in real time
- ALWAYS enforce empty database baseline principles ($N=0$): when the database has 0 records, render clean zeros (`0`, `0.0%`, `0 incidents`), never crash with `NaN%` or undefined, and guard all ratio calculations against division by zero
- ALWAYS obey the 29-plugin operational principles documented in `Md data/Plugins/PLUGINS_MASTER_ADOPTION_GUIDE.md` and `Md data/MemoryCache/PLUGINS_SKILLS_MEMORY_CACHE.md`
- ALWAYS use self-documenting domain identifiers (e.g., `products`, `searchQuery`, `orderTotal`, `OrderStatus`) across all languages
- ALWAYS derive computed/filtered values directly during render in React/TypeScript and use separate focused `useState` hooks
- ALWAYS lock existing behavior with characterization tests before moving or extracting code (`REF-PROD` standard), preserving public contracts, API shapes, and vertical-slice flowchains behind compatible facades
- ALWAYS preserve 100% identical frontend JSX structure, Tailwind/CSS classes, color tokens, fonts, and layout hierarchy during refactors
- ALWAYS apply package updates within the same major version first, keep lockfiles and Docker requirement files synchronized, and verify build/typecheck/health checks before deploying
- ALWAYS isolate verification/scratch test scripts outside production deployment paths when required by project governance, ensuring zero production files import any test file
- ALWAYS enforce explicit production `ALLOWED_HOSTS`, strong `SECRET_KEY`, rate limiting, circuit breakers, and `noindex` headers on staging/pre-deploy domains so staging never duplicates production in search engines

---

## FLOW CHAINS -- NEVER ALTER ORDER

### 3A) Frontend Flow Chain

```
Pages
  |  (route-level composition ONLY -- zero API calls, zero business logic)
Features
  |  (feature-specific UI, workflow state, role views)
Hooks / State / Endpoints
  |  (reusable logic, event bus, typed client API stubs)
Shared Components
  |  (presentational primitives ONLY: Buttons, Modals, Lightbox, Charts, Maps)
Libs / Utilities
  |  (formatters, validators, constants, seed fixtures)
Assets
  |  (raw static media, icons, SVGs, 3D globe assets)
```

### 3B) Backend Flow Chain (.NET 10 C#)

```
Models (Entities)  ->  Enums  ->  AppDbContext (EF Core 10)
  ->  Repository Interface  ->  Repository Implementation (=>)
  ->  Service Interface  ->  Service Implementation (=>)
  ->  Helpers / Security Utilities (Scrypt, timingSafeEqual, Sanitizer =>)
  ->  API Controllers (=>)
  ->  Middleware (SessionVerification, RateLimit, Idempotency, GlobalException)
  ->  Program.cs / appsettings.json / DatabaseSeeder
```

### 3C) The 7 Core Deterministic Engine Flow Chains

```
1. REGISTER FLOW (Unified 5-Phase Registration & Auto-Approval):
   01 Role (#phase-1-role) -> 02 Gov ID & Personal Info (#phase-2-id-identity: select#id-type starts at "" "Choose ID Type", gating #id-upload-section behind #id-upload-locked-notice until ID type selected; Front & Back upload triggers useBackgroundIdVerification.ts + POST /api/identity/ocr/extract to unlock #personal-info-section and merge visible fields)
   -> 03 Facial Record (#phase-3-facial-record: 4-pose live camera + Face-to-ID portrait match) -> 04 Account Credentials (#phase-4-credentials) -> 05 Review & Submit (#phase-5-review -> POST /api/register)
   -> Server validates unit (RHU/FIRE/PNP/Civilian; blocks LDRRMO_Admin 403), paired standby tokens (or Pending fallback), password >= 12, duplicate email check -> Decodes captures -> Hashes password with Scrypt -> Creates User in DB -> Client redirects to /login

2. LOGIN FLOW:
   User submits email + password (login tabs are presentation only; actual role comes from account)
   -> Server looks up email -> compares Scrypt hash with CryptographicOperations.FixedTimeEquals (timingSafeEqual)
   -> Rejects Suspended / Pending accounts with explicit error
   -> Creates Session -> Issues resqtrack_session cookie + bearer token
   -> Client redirects LDRRMO -> /admin/dashboard, Responders -> /responder/dashboard, Civilians -> /civilian/dashboard

3. SESSION & ACCESS GUARD FLOW:
   Every page mount calls GET /api/session -> fills user chip -> removes Admin/Responder nav for unauthorized roles
   -> SessionVerificationMiddleware validates cookie/token & re-checks status === "verified" per request
   -> If invalid or suspended mid-session, redirects immediately to /login

4. REPORT AN ACCIDENT FLOW:
   Dashboard camera FAB opens camera modal -> captures frame to PNG Data URL -> attaches GPS + note
   -> POST /api/reports -> saves PNG to server-data/uploads/reports/ -> creates Report entity
   -> Dispatches window 'resqtrack:report' event -> updates Notification bells, My Reports, Admin triage list

5. MONITOR & TRIAGE FLOW:
   Command dashboard plots IncidentFixtures (static markers) + live Reports on satellite map + GPS self-location
   -> Incidents board displays live feed, location, and LDRRMO-only unit allocation (RHU/FIRE/PNP) & verify controls
   -> Responders view shows DutyUnits roster & shift statuses
   -> Alerts view surfaces new reports with image previews & AlertReadState management

6. ADMIN GOVERNANCE FLOW:
   LDRRMO Admin page loads GET /api/users -> approves / suspends accounts (POST /api/users/:id/status)
   -> Fetches saved ID / Face capture images via GET /api/users/:id/captures/:kind
   -> Lists all incident reports with full ImageLightboxModal preview & triage controls

7. LOGOUT FLOW:
   POST /api/logout deletes session in database/memory & expires resqtrack_session cookie -> client redirects to /login

8. INTACT UI HTML-TO-TSX CONVERSION FLOW:
   Raw HTML5/CSS/Three.js mockup -> Extract color & font tokens to LayoutStyles/ (MainLayout.css & FontSyle/fontStyles.css)
   -> Slice into vertical layers (Pages, Features/Components, Shared/, LayoutBars/)
   -> Define strict TypeScript interfaces (zero any) -> Integrate fluid scaling (Hooks/useFluidResposiveness.ts)
   -> Implement handlers & sub-renders via => lambdas -> Harden with N=0 empty baseline & SkeletonLoader
   -> Execute 'npm run build' verification -> Guarantee 100% visual and interactive fidelity intact
```

---

## MANDATORY LAMBDA EXPRESSIONS (`=>`) RULE -- ALL ASYNC & SYNC OPERATIONS

Every method, query, command, and handler MUST use clean, readable expression-bodied lambda syntax (`=>`) across ALL layers:

### 1) Repositories (Async & Sync Lambdas)
```csharp
// Async query using =>
public async Task<List<Report>> GetActiveIncidentsAsync(IncidentCategory? category = null, IncidentSeverity? severity = null) =>
    await _context.Reports
        .AsNoTracking()
        .Where(r => !category.HasValue || r.Category == category.Value)
        .Where(r => !severity.HasValue || r.Severity == severity.Value)
        .OrderByDescending(r => r.CreatedAt)
        .ToListAsync();

// Async command using =>
public async Task<Report> AddReportAsync(Report report) =>
    (await _context.Reports.AddAsync(report)).Entity;

// Synchronous EF Core state change using =>
public Task UpdateReportAsync(Report report) =>
    Task.FromResult(_context.Reports.Update(report));
```

### 2) Services (Async & Sync Lambdas + Pattern Matching)
```csharp
// Async authentication using Scrypt and CryptographicOperations.FixedTimeEquals =>
public async Task<(bool Success, string? Error, User? User, string? SessionToken)> AuthenticateAsync(string email, string password, string ipAddress, string userAgent) =>
    await _userRepo.GetByEmailAsync(email) switch
    {
        null => (false, "Invalid email or password credentials.", null, null),
        var u when u.Status == AccountStatus.Suspended => (false, "This account is suspended. Contact LDRRMO admin.", null, null),
        var u when u.Status == AccountStatus.Pending => (false, "Account verification is pending review.", null, null),
        var u when !ScryptPasswordHelper.VerifyPassword(password, u.PasswordHash, u.PasswordSalt) => (false, "Invalid email or password credentials.", null, null),
        var u => await CreateSessionInternalAsync(u, ipAddress, userAgent)
    };
```

### 3) Controllers (Async & Sync Action Lambdas)
```csharp
[HttpGet]
[Authorize(Roles = "LDRRMO_Admin")]
public async Task<IActionResult> GetAllUsers([FromQuery] AccountStatus? status, [FromQuery] UserRole? role) =>
    Ok(ApiResponse<object>.Ok(await _userService.GetUsersAsync(status, role)));

[HttpPost("{id:guid}/status")]
[Authorize(Roles = "LDRRMO_Admin")]
public async Task<IActionResult> UpdateUserStatus(Guid id, [FromBody] UpdateUserStatusRequest req) =>
    await _userService.UpdateAccountStatusAsync(id, req.Status) switch
    {
        (true, var msg) => Ok(ApiResponse<object>.Ok(new { id, req.Status }, msg)),
        (false, var err) => BadRequest(ApiResponse<object>.Fail(err ?? "Failed to update account status."))
    };
```

### 4) Helper & Infrastructure Utilities (Pure Functions using `=>`)
```csharp
// Constant-time hash verification using =>
public static bool VerifyPassword(string password, string storedHash, string salt) =>
    CryptographicOperations.FixedTimeEquals(
        Convert.FromHexString(storedHash),
        DeriveKey(password, Convert.FromHexString(salt)));

// Input Sanitizer using =>
public static string SanitizeText(string? input) =>
    string.IsNullOrWhiteSpace(input)
        ? string.Empty
        : WebUtility.HtmlEncode(HtmlTagRegex.Replace(input, string.Empty).Trim());

// Haversine dispatch formula using =>
public static double CalculateDistanceKm(double lat1, double lon1, double lat2, double lon2) =>
    6371.0 * 2.0 * Math.Asin(Math.Sqrt(
        Math.Pow(Math.Sin((lat2 - lat1) * Math.PI / 360.0), 2) +
        Math.Cos(lat1 * Math.PI / 180.0) * Math.Cos(lat2 * Math.PI / 180.0) *
        Math.Pow(Math.Sin((lon2 - lon1) * Math.PI / 360.0), 2)));
```

### 5) Frontend Endpoint Stubs (Arrow Function Lambdas `=>`)
```ts
export const getActiveIncidents = async (category?: string, severity?: string): Promise<IncidentReport[]> =>
  (await apiRequest<IncidentReport[]>({ url: '/api/reports', params: { category, severity } })).data ?? [];

export const submitIncidentReport = async (payload: CreateReportPayload): Promise<{ success: boolean; data: IncidentReport }> =>
  await apiRequest<{ success: boolean; data: IncidentReport }>({
    url: '/api/reports',
    method: 'POST',
    data: payload,
  });
```

---

## PLACEMENT DECISION GUIDE

### Mobile Frontend -- Where does it go?

| Question | Place it here |
|---|---|
| Is it an Expo Router route entry or navigator layout? | `src/app/` (thin route wrapper ONLY -> delegates to `src/Features/*/Pages/*`) |
| Is it an Auth screen, Auth/Identity API, or Biometric/ID capture component? | `src/Features/Auth/` (`Pages/`, `Endpoints/`, `Components/`) |
| Is it a Civilian screen? | `src/Features/Civilian/Pages/` |
| Is it a Responder screen, Responder Ops API, or Responder action hook? | `src/Features/Responder/` (`Pages/`, `Endpoints/`, `Hooks/`) |
| Is it a Tactical Responder modal/card (Blotter, Closure Evidence, Dispatch Order)? | `src/Features/Tactical/Components/` |
| Is it a shared Dual-BFF HTTP/SignalR transport or shared report API? | `src/Endpoints/` (`apiClient.ts`, `mobileApi.ts`, `reportsApi.ts`, `signalrClient.ts`) |
| Is it a global hook (session, distress beacon, GPS, pagination, toasts)? | `src/Hooks/` (`useSession.tsx`, `useDistressBeacon.ts`, `useGpsLocation.ts`, `usePagination.ts`, `useToasts.tsx`) |
| Is it a global UI primitive, Map, Chart, or Anti-Spoof Incident Camera? | `src/Shared/` (`ClayButton`, `ClayCard`, `MapViewPanel`, `PaginationBar`, `DraggableBottomDock`, `Charts/`, `Vision/`) |
| Is it an offline service, SecureStore, push task, or pure domain utility? | `src/Libs/` (`Services/`, `Domain/`) |
| Is it theme tokens, colors, or fluid responsive math? | `src/LayoutStyles/` (`tokens.ts`, `responsive.ts`) |
| Is it a shared TypeScript DTO contract? | `src/Types/contracts.ts` |

### Backend -- Where does it go?

| Question | Place it here |
|---|---|
| Is it a database entity / table shape? | `Features/Data/Models/` (`User.cs`, `Report.cs`, `Session.cs`, etc.) |
| Is it a fixed enumeration value? | `Features/Data/Enums/` (`UserRole.cs`, `ReportStatus.cs`, etc.) |
| Is it database query/CRUD logic? | `Features/Repositories/Implementations/` (EF Core queries only using `=>`) |
| Is it business rules, verification, or triage logic? | `Features/Services/Implementations/` (Uses `=>`) |
| Is it a security, Scrypt, or sanitizer utility? | `Features/Helpers/Infrastructure/` (Uses `=>`) |
| Is it an HTTP endpoint handler? | `Features/Api/Controllers/` (Uses `=>`) |
| Is it a request/response DTO? | `Features/Api/DTOs/Requests/` or `Responses/` |
| Is it a request pipeline guard? | `Features/Api/Middleware/` (`SessionVerificationMiddleware.cs`, etc.) |
| Is it database seeding or CLI scripts? | `Features/DBInfrastructure/Database/DatabaseSeeder.cs` |
| Is it a launcher, stop, or operational script? | `CommandStart/` (`manage.ps1`, `cli.ps1`, `start-dev.bat`, `stop-all.bat`) |

---

## 3-PILLAR CONTEXT & MEMORY PROTOCOL (ICM + GRAPHIFY + OBSIDIAN + `Diagram/` VAULT)

Before answering complex architecture questions or modifying cross-cutting features, follow this protocol:
1. **Pillar 1: ICM (Directions):** Check `CLAUDE.md` / `AGENTS.md` / `GEMINI.md` and `Obsidian Memory Engine/ICM-Routing/` to find the exact location of the relevant project card, schema, and directory pointers.
2. **Pillar 2: Graphify (Connections):** Run `python scripts/graph_prequery_lookup.py "<keywords>"` against `Md data/MemoryCache/graphify-out/graph.json` to find the exact ~5 related nodes out of 2,000+ files without bloating context window.
3. **Pillar 3: Obsidian (Full Story & `/diagram-design` Vault):** Read the specific Zettelkasten note (`30 - Resources/Zettelkasten/ZK-*.md`), Project Hub Note (`10 - Projects/Incident-AI-System-Detection/Incident-AI-HubNote.md`), or the authoritative **`Obsidian Memory Engine/Diagram/`** vault:
   - `Obsidian Memory Engine/Diagram/README.md` (Master Diagram & Flowchain Vault Index)
   - `Obsidian Memory Engine/Diagram/FORMULAS_RHU_TELEMETRY.md` (Mathematical & TypeScript formulas for RHU EMS telemetry & 5-min timer)
   - `Obsidian Memory Engine/Diagram/FLOWCHAIN_RHU_MEDIC_ARCHITECTURE.md` (`/diagram-design` flowcharts, sequence flows & state machines)
   - `Obsidian Memory Engine/Diagram/RADAR_16_POINTER_CATEGORIES_AND_5MIN_TIMER.md` (16 Incident Category Pointers, Pale Filter & 5-Min Auto-Close Timer)
   - `Obsidian Memory Engine/Diagram/CRUD_BUTTONS_VALUES_AND_FUNCTIONS_MATRIX.md` (Complete CRUD buttons, value displays & API/DB connectivity matrix)
4. **Log Progress (Non-Destructive):** At the end of every substantive session, update `Obsidian Memory Engine/index.md`, `Obsidian Memory Engine/log.md`, and `Obsidian Memory Engine/10 - Projects/Incident-AI-System-Detection/Session-Notes/` while keeping all existing logs and structure 100% intact.

---

## MANDATORY MULTI-AGENT DISPATCH & PARALLEL EXECUTION PROTOCOL

> **Mandatory Multi-Agent Dispatch Rule:**  
> **After deep brainstorming and planning are accurately completed, the agent runtime MUST ALWAYS perform parallel dispatch of a minimum of 5 to 7 (or 8) specialized subagents to execute implementation tasks concurrently like a coordinated engineering squad:**  
> - **Subagent 1: Team Leader / Coordinator & Integration Officer**  
>   - *Scope:* Squad leadership, dependency mapping, inter-agent messaging, cross-cutting integration, and caller updates.  
> - **Subagent 2: Backend .NET 10 & API Architecture Specialist**  
>   - *Scope:* Controllers, services, repositories, and middleware with 100% universal lambda expressions (`=>`), Scalar V1 API setup.  
> - **Subagent 3: Frontend UI / HTML-to-TSX Intact UI Converter**  
>   - *Scope:* Intact UI conversion pipeline, React 19 + TypeScript components, `useFluidResposiveness.ts`, `Shared/Charts/` zero-baseline rendering.  
> - **Subagent 4: Database, EF Core & Migrations Specialist**  
>   - *Scope:* `AppDbContext`, 8 core entities, code-first migrations, indexes, seed records, and relational invariants (SSMS 19 SQL Server primary via `Microsoft.EntityFrameworkCore.SqlServer`, PostgreSQL/MariaDB support, Zero SQLite).  
> - **Subagent 5: CommandStart Scripts & CLI Operations Engineer**  
>   - *Scope:* PowerShell CLI and batch runners in `CommandStart/` (`manage.ps1`, `cli.ps1`, `start-dev.bat`, `stop-all.bat`).  
> - **Subagent 6: Obsidian Memory Engine & P.A.R.A. Knowledge Graph Maintainer**  
>   - *Scope:* P.A.R.A. knowledge base notes, Zettelkasten permanent notes, and Graphify AST cache synchronization.  
> - **Subagent 7: Quality Assurance, Verification & Automated Test Runner**  
>   - *Scope:* Machine-verifiable build gates (`dotnet build`, `npm run build`), unit/integration testing, regression sweeps.  
> - **Subagent 8: Security Guardian & Cryptographic Audit Specialist**  
>   - *Scope:* Scrypt KDF + `CryptographicOperations.FixedTimeEquals` (`timingSafeEqual`), SHA-256 audit hash chaining, input sanitization, and session guard enforcement.

### Operational Squad Invariants
1. **Never Execute Solo on Broad Implementation:** Once plans in `Md data/Plans/` are locked, the agent runtime must break tasks into role-specific prompts and concurrently invoke subagents.
2. **Explicit Scope Partitioning:** Subagents must strictly respect their assigned write scopes. Overlapping writes are forbidden without explicit coordinator clearance.
3. **Machine-Checked Completion:** Assertions without concrete execution logs (`Command exited with code 0`) are rejected. Every deliverable must be verified.

---

## COMMANDSTART CLI & OPERATIONS RUNTIME (`CommandStart/`)

The **`CommandStart/`** directory is the workspace's authorized root operational engine:
- **`manage.ps1`**: Master PowerShell orchestrator providing subcommands: `start`, `stop`, `restart`, `build`, `test`, `migrate`, `seed`, `status`, and `health`.
- **`cli.ps1`**: Administrative and developer interactive shell for testing incidents, verifying accounts, and auditing hash chains.
- **`start-dev.bat`**: Single-command launcher on Windows that starts the ASP.NET Core API (`http://localhost:5000`) and Vite Frontend (`http://localhost:5173`) in separate managed windows.
- **`stop-all.bat`**: Gracefully terminates dotnet and node processes, preventing port contention.
- **`setup-db.ps1`**: Applies EF Core migrations to SSMS 19 SQL Server / configured RDBMS and seeds initial database records.
- **`health-check.ps1`**: Performs automated status checks across all tiers.

---

## INTACT UI HTML-TO-TSX CONVERSION FLOWCHAIN

When transforming HTML5 prototypes, Three.js scenes, or design mockups into React 19 + TypeScript + Tailwind CSS, every agent must follow the 7-step **Intact UI Flowchain**:
1. **Extract Design Tokens:** Map all raw color codes, shadows, and fonts to `LayoutStyles/MainLayout.css` and `LayoutStyles/FontSyle/fontStyles.css`. Never leave inline hex codes.
2. **Component Slice:** Dissect HTML into Route Pages (`Features/Pages/`), Local Components (`[Feature]/Components/`), Global Primitives (`src/Shared/`), and Frames (`src/LayoutBars/`).
3. **Strict Interfaces:** Create comprehensive TypeScript types with zero `any`.
4. **Fluid Responsiveness:** Integrate `Hooks/useFluidResposiveness.ts` for dynamic clamp scaling across all viewports (mobile to 4K).
5. **Universal Lambdas (`=>`):** All event handlers, renderers, and component functions must use expression-bodied arrows (`=>`).
6. **Zero-Baseline Resiliency ($N=0$):** Ensure cards, tables, and graphs handle zero-data scenarios gracefully without `NaN` or unhandled exceptions.
7. **Visual & Build Verification:** Run `npm run build` and visually audit the TSX rendering to ensure 100% visual parity with original prototypes.

---

## CLAUDE SONNET STRATEGY PATTERN ARCHITECTURE, UNIFIED 5-PHASE REGISTRATION, CHOOSE ID TYPE UPLOAD GATE, VISIBLE-ONLY OCR & BIOMETRIC VISION FLOWCHAINS

### 1) Claude Sonnet Strategy Pattern Architecture & Live Model Chain (Open/Closed Principle -- Zero Spaghetti Code, Zero Duplication)
- New AI vision, OCR, biometric verification, and standby governance capabilities MUST be added as isolated **Strategy classes** implementing dedicated interfaces rather than monolithic conditional blocks:
  - `IClaudeMessagesClient` (`ClaudeMessagesClient` -- shared Anthropic client using `claude-sonnet-4-6` primary + `claude-sonnet-5-5` automatic failover)
  - `IStandbyGovIdAutoApproveStrategy`
  - `IStandbyResponderAutoDispatchStrategy`
  - `IIdentityVerificationProvider`
  - `IFacialVerificationProvider`
  - `IBiometricLoginValidationStrategy`
  - `IGovIdAuthenticityEvaluator` (`SharedGovIdForensicsEvaluator`)
  - `IFaceToGovIdMatchStrategy` (`ClaudeFaceToGovIdMatchStrategy`)
  - `IVerificationTokenCacheStrategy` (`HmacVerificationTokenCacheStrategy`)
  - `IAccountAutoApprovalStrategy` (`TokenVerifiedAutoApprovalStrategy`)
- Every strategy lives in its own isolated file, is registered via Dependency Injection in `Program.cs`, and uses 100% expression-bodied lambdas (`=>`).
- **Multi-Agent Orchestration Skill (`agent-calling`)**: Canonical wave-based multi-agent orchestration skill registered at `C:\Users\provu\.gemini\config\skills\agent-calling\SKILL.md`.

### 2) Standby AI Governance Strategies
- **`ClaudeAutoApproveGovIdStrategy` (`IStandbyGovIdAutoApproveStrategy`)**:
  - Standby automated Government ID verification and approval using **Claude Sonnet Vision** (`claude-sonnet-4-6` primary + `claude-sonnet-5-5` automatic failover via `IClaudeMessagesClient`) + shared `IGovIdAuthenticityEvaluator` forensics rules, failing closed (`Approved = false`) when offline or invalid.
- **`ClaudeAutoDispatchResponderStrategy` (`IStandbyResponderAutoDispatchStrategy`)**:
  - Multi-objective responder dispatch combining **Haversine proximity ($0.45$)**, **unchosen-unit fairness rotation bonus ($0.35$ -- prioritizing responder units that have not yet been chosen over repeatedly chosen units)**, and **active workload ($0.20$)**:
    $$\text{Score}(u) = 0.45 \cdot S_{\text{Haversine}}(u) + 0.35 \cdot S_{\text{FairnessRotation}}(u) + 0.20 \cdot S_{\text{Workload}}(u)$$

### 3) Unified 5-Phase Registration (`step=0..4`), `Choose ID Type` Upload Gate & Background Verification/OCR Flowchain
- **Unified 5-Phase Order**:
  `01 Role (#phase-1-role) -> 02 Gov ID & Personal Info (#phase-2-id-identity) -> 03 Facial Record (#phase-3-facial-record) -> 04 Account Credentials (#phase-4-credentials) -> 05 Review & Submit (#phase-5-review)`
```
SELECT ID TYPE (Choose ID Type gate: '' -> valid idType)  ->  UNLOCK & MOUNT #id-upload-section (FRONT & BACK ID)  ->  useBackgroundIdVerification.ts (Preflight + POST /api/identity/ocr/extract via claude-sonnet-4-6 -> claude-sonnet-5-5)  ->  UNLOCK #personal-info-section + NON-DESTRUCTIVE VISIBLE-ONLY AUTO-FILL (mergeVisibleOcrFields)
```
1. **`01 Role (#phase-1-role)`**: User selects Responder (`RHU` / `FIRE` / `PNP`) or Civilian role (`LDRRMO_Admin` self-registration blocked with `403 ROLE_FORBIDDEN`). Role/unit handlers and `?unit=*` URL params never pre-fill `idType`.
2. **`02 Gov ID & Personal Info (#phase-2-id-identity)`**:
   - **Mandatory `Choose ID Type` Gate**: `select#id-type` initializes strictly to `""` (`<option value="">Choose ID Type</option>` selectable first option). While `!isIdTypeSelected`, `#id-upload-locked-notice` (`role="status"`) renders and `#id-upload-section`, `#front-id-dropzone`, `input#front-id-input`, `#back-id-dropzone`, `input#back-id-input`, `#btn-clear-both-ids`, `<IdVerificationBanner />`, and `#personal-info-section` stay strictly unmounted (`count === 0`). Stepper validation and defensive upload/drop checks emit `#id-type-error` (`role="alert"`).
   - **Reset & Type-Switch Rules**: Switching valid types (e.g. `'drivers' -> 'passport'`) keeps uploaded shots/metadata while clearing stale standby tokens and re-running verification; resetting `idType` to `""` or switching Role to `Civilian` with a `responderOnly` ID (`'fire'`, `'police'`, `'rhu'`) clears shots, DOM `<input>.value`, and standby tokens (`resqtrack_standby_*`), re-locking the upload/personal sections.
   - **Background Verification & Hidden Personal Info**: `#personal-info-section` unlocks ONLY when Front & Back IDs are uploaded for the chosen ID type and `useBackgroundIdVerification.ts` reaches `canUnlockPersonalInfo === true` (`VERIFIED_GENUINE` via `POST /api/identity/ocr/extract` with `IdVerificationToken` + `mergeVisibleOcrFields`, or `PENDING_MANUAL_REVIEW` on `503 PROVIDER_UNAVAILABLE` without token).
   - **Visible-Only Policy**: Zero fabricated PII fallbacks (`null` in Backend / `""` in Frontend for unseen fields). `mergeVisibleOcrFields` never overwrites user-typed values.
   - **Fail-Closed `MISSING_ID_TYPE` & Diagnostic Error Codes**:
     - `400 Bad Request`: `MISSING_ID_TYPE` (client `useBackgroundIdVerification.ts` aborts with no call; `ClaudeSonnetOcrProvider.extractDualSide` fails closed before `fetch` when `requireDualSide && !idType.trim()`; `IdentityController.ExtractOcrMultipartAsync` on `POST /api/identity/ocr/extract` returns `400 BadRequest` when `requireDualSide` is true and `idType` is blank), `MISSING_FRONT_IMAGE`, `MISSING_BACK_IMAGE`.
     - `422 Unprocessable Entity`: `DUPLICATE_FRONT_BACK_IMAGE`, `WRONG_ID_SIDE_FRONT_EXPECTED`, `WRONG_ID_SIDE_BACK_EXPECTED`, `WRONG_GOVERNMENT_ID_TYPE`, `FAKE_OR_AI_GENERATED_ID`, `NON_ID_DOCUMENT`, `UNREADABLE_OR_BLANK_IMAGE`, `INSUFFICIENT_VISIBLE_TEXT`.
     - `503 Service Unavailable`: `PROVIDER_UNAVAILABLE`, `REQUEST_FAILED` (`requiresPendingManualReview: true`).
3. **`03 Facial Record (#phase-3-facial-record)`**: 4-pose live biometric enrollment (`CENTER`, `RIGHT`, `LEFT`, `BLINK`) + Face-to-Gov-ID portrait match (`>= 0.72`) issuing `FacialVerificationToken`.
4. **`04 Account Credentials (#phase-4-credentials)`**: `DisplayName`, `Email`, `Password`, `ConfirmPassword`, and legal consents.
5. **`05 Review & Submit (#phase-5-review)`**: Full summary review with quick-jump Edit buttons (`#review-edit-phase1` .. `#review-edit-phase4`) and final submission (`POST /api/register`).

### 4) 4-Phase 30-60 FPS Facial Recognition & Database Persistence Flowchain
```
Phase 1: CENTER (Face Forward in Oval)  ->  Phase 2: RIGHT  ->  Phase 3: LEFT  ->  Phase 4: BLINK  ->  30-60 FPS In-Memory Frame Cache (Retake per pose or all poses)  ->  Claude AI Geometry & 128-D Descriptor Extraction  ->  SQL Server BiometricEnrollments Persistence (DescriptorVectorJson + GeometricSignatureJson + PoseFramesJson)
```
1. **`Phase 1: CENTER (Face Forward in Oval)`**: User centers face inside the oval reticle.
2. **`Phase 2: RIGHT`**: Right-profile yaw capture.
3. **`Phase 3: LEFT`**: Left-profile yaw capture.
4. **`Phase 4: BLINK`**: Optical eye-blink liveness capture.
5. **`30-60 FPS In-Memory Frame Cache (Retake per pose or all poses)`**: Buffers high-FPS frames in memory, allowing targeted single-pose retake or full 4-pose retake prior to persistence.
6. **`Claude AI Geometry & 128-D Descriptor Extraction`**: `IFacialVerificationProvider` computes the 128-D facial embedding vector and geometric landmark signature.
7. **`SQL Server BiometricEnrollments Persistence (DescriptorVectorJson + GeometricSignatureJson + PoseFramesJson)`**: Stores the complete biometric enrollment record in SQL Server 2022 (`BiometricEnrollments`).

### 5) 5-Layer Biometric Login Validation Pipeline (`IBiometricLoginValidationStrategy`)
- **`Layer 1: Optical Liveness & Oval Reticle Gate`** (Floating Modal Card Live Scan)
- **`Layer 2: Claude AI Vision & Facial Geometry Descriptor Strategy`**
- **`Layer 3: SQL Server Trained Knowledge & Multi-Pose Frame Reader`**
- **`Layer 4: 128-D Cosine Similarity (>= 0.82) & Geometric Landmark Alignment Engine`**
- **`Layer 5: Deterministic Validation Verdict (SUCCESS_LOGIN / INVALID)`**

### 6) Two-Tier Test Architecture (`Testing/`)
- **Tier 1 (Live Production Anthropic API)**: `ClaudeMessagesClient` invokes `https://api.anthropic.com/v1/messages` (`Claude:Endpoint`) with `claude-sonnet-4-6` primary + `claude-sonnet-5-5` automatic failover and zero production test bypasses.
- **Tier 2 (Deterministic Local Wire E2E Harness)**: E2E suites use `Testing/Frontend/fixtures/anthropicTestWireServer.ts` (`startAnthropicTestWireServer()`) and `Testing/Frontend/fixtures/e2eServerHarness.ts` (`ensureE2eServersReady()`) injected via `Claude__Endpoint` onto isolated `:1996..:1999` processes.

### 7) Mandatory DO / DO NOT Rules
- **DO**:
  - Use **Strategy Pattern** (separate classes/files per provider/strategy) and shared `IClaudeMessagesClient` (`claude-sonnet-4-6` primary + `claude-sonnet-5-5` automatic failover).
  - Enforce the unified 5-phase registration sequence (`#phase-2-id-identity`), mandatory `Choose ID Type` upload gate, fail-closed `MISSING_ID_TYPE`, and visible-only OCR policy (`mergeVisibleOcrFields`).
  - Use **Universal Arrow Lambdas (`=>`)** across all C# and TypeScript layers.
  - Enforce **strict TypeScript types (Zero `any`)**.
  - Use **`lucide-react` icons (Zero emojis)**.
  - Use **SQL Server 2022 (`localhost\SQLEXPRESS01`)** as the authoritative relational database.
- **DO NOT**:
  - Write spaghetti code or monolithic conditional blocks.
  - Pre-fill `idType` silently (`'philsys'`, `'fire'`, `'police'`, `'rhu'`, `'prc'`) or fabricate unseen OCR PII fallbacks.
  - Add test-mode bypasses to production Backend or Frontend source code.
  - Duplicate logic across components or services.
  - Mutate existing strategy implementations when adding new integrations.
  - Use SQLite or `localStorage` for authoritative records.

### 8) Logical Dual-BFF (Option B), Shared Database & Pure Mobile Contract (`ResQTrackPureMobile`)
- **DO**:
  - Share one `.NET 10` backend (`:1999`) and authoritative database (`ResQTrackDb`: PostgreSQL 16 in Docker / SQL Server 2022 local) across Web portals (`:1996`, `:1997`, `:1998`) and Pure Native Mobile (`ResQTrackPureMobile`).
  - Keep Web DTOs rich (`ReportResponse`, `DispatchRequestResponse`, `UserDetailResponse`) while serving Pure Mobile slim, capped payloads via `GET /api/mobile/bootstrap` (`<= 50` active reports/dispatches, 6-key settings allowlist, SQL unread count) and SignalR `/hubs/tactical` events.
  - Enforce `403 ADMIN_MOBILE_FORBIDDEN` across all 4 layers whenever `X-Client-Portal: Mobile` or `PortalOrigin: "Mobile"` resolves to `LDRRMO_Admin`.
  - Use UUIDv4 `Reports.ClientRequestId` for idempotent offline mobile retries (`expo-sqlite` queue ONLY, never authoritative storage) and `UserDeviceTokens` for push registration.
- **DO NOT**:
  - Create a separate mobile database, weaken Web DTO contracts, or expose Admin Command Center routes to mobile clients.

---

*This AGENTS.md is the binding AI agent behavior contract for the Incident AI System Detection Engine.*  
*Both SKILL.md and AGENTS.md must stay in sync whenever the project structure changes.*
