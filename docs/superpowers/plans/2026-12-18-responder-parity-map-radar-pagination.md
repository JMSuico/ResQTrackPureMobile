# Implementation Plan: Responder Parity, Map Radar Cleanup, AI Parity & Global Pagination

> Follows `docs/superpowers/specs/2026-12-18-responder-parity-map-radar-pagination-design.md`.

### Task 1: Global Shared Pagination Module (`src/shared-domain/pagination.ts`, `src/hooks/usePagination.ts`, `src/components/ui/PaginationBar.tsx`)
1. Write pure pagination & descending-order sort helpers in `src/shared-domain/pagination.ts` with `PAGE_SIZE_OPTIONS = [10, 20, 30, 60, 100]`.
2. Write React hook `src/hooks/usePagination.ts` supporting `initialPageSize` and `pageSizeOptions`.
3. Write `src/components/ui/PaginationBar.tsx` with Claymorphism styling, page-size selector pills (`10, 20, 30, 60, 100`), range counter, and Prev/Next controls (`>= 44dp` touch targets).
4. Write verification script `tests/verify-pagination.mjs` asserting slice indices, clamping, descending date sorting, and all page sizes `10, 20, 30, 60, 100`.

### Task 2: Login Rename & Shared Claude Haiku / Roboflow AI Parity
1. Update `src/app/(auth)/login.tsx` header to `KATIPUNAN RESQTRACK MOBILE`.
2. Expand `AnalyzeIncidentImageResponse` & `CreateReportPayload` in `src/types/contracts.ts` to preserve full Roboflow & Claude Haiku telemetry from `/api/reports/analyze-image`.
3. Forward `roboflow*`, `claude*`, and `pointerIconType` in `src/app/(civilian)/home.tsx` and `src/app/(civilian)/report.tsx`.
4. Add `src/components/Vision/RoboflowDetectionOverlay.tsx` (`react-native-svg`) and wire `detectRoboflowId` + `detectRoboflowFace` + `getIdentityAiStatus` into `src/app/(auth)/register.tsx` and AI telemetry badge display in `src/app/(civilian)/report.tsx`.

### Task 3: Remove Triage & Comms, Reorder Responder Tabs & Clean Map Radar
1. Delete `src/app/(responder)/triage.tsx`, `src/app/(responder)/comms.tsx`, and `src/components/Tactical/TriageVitalsGrid.tsx`.
2. Update `src/app/(responder)/_layout.tsx` tab registration to `Dashboard`, `Map Radar`, `Dispatches`, `Request & Deploy`, `Responders`, `Incident Logs`/`Reports`, `Profile` (with BFP order preserved).
3. Update `src/components/ui/MapViewPanel.tsx` (`hideResponderRadarExtras?: boolean`) to strip `PINS`, `GPS LOCKED`, `UNITS`, `FIXTURES`, `SHELTERS` pills and `SAFE ZONE:` strip in Responder mode while keeping Civilian mode untouched.
4. Update `src/app/(responder)/navigation-gis.tsx`: header `MAP RADAR`, drop `dutyUnits`/`fixtures`/`shelters` fetches, drop Milestone Dock (`ARRIVED ON SCENE`, `OPEN TRIAGE`, `Responders`), drop `SAFE ZONE`/`FIXTURE` callout branches.

### Task 4: New `Dispatches` Page, Dashboard Latest One-Tap SOS + View All & Closure in `Request & Deploy`
1. Create `src/app/(responder)/dispatches.tsx` mimicking Web `UnitIncidentsFeed.tsx` across RHU, PNP, and BFP with `PaginationBar`.
2. Update `src/app/(responder)/incidents.tsx`: remove `triage` navigation, add latest One-Tap SOS card + `View All` modal paginated descending with `10, 20, 30, 60, 100`, and paginate Incident Queue via `PaginationBar`.
3. Update `src/app/(responder)/request-deploy.tsx`: remove `triage` route push, highlight Case Closure Submission for RHU, PNP, and BFP, and paginate lists via `PaginationBar`.
4. Wire `PaginationBar` into `src/app/(responder)/my-reports.tsx` where appropriate.

### Task 5: Final Verification
1. Verify zero remaining references to `/(responder)/triage`, `/(responder)/comms`, `TriageVitalsGrid`, or `KATIPUNAN LDRRMO MOBILE`.
2. Run `node tests/verify-pagination.mjs`.
3. Run `npm run typecheck` (0 TypeScript errors).
4. Run `npx expo export --platform android` (0 bundle errors).
