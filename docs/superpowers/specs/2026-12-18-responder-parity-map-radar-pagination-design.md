# ResQTrackMobileV2 Responder Parity, Map Radar Cleanup, AI Parity & Global Pagination Spec

**Date:** 2026-12-18  
**Scope:** `ResQTrackMobileV2` (with read-only verification of `ResQ` Web/Backend parity — shared `ResQ` backend endpoints remain intact for Web)  
**Covered Responder Branches:** `RHU` (Medic), `PNP` (Police), `BFP` (Fire)

---

## 1. Shared AI Parity (Claude Haiku & Roboflow Trained Models)

Mobile already calls the same `.NET 10` backend endpoints (`/api/reports/analyze-image`, `/api/identity/ocr/extract`, `/api/identity/ai-extract`, `/api/identity/roboflow/detect-id`, `/api/identity/roboflow/detect-face`, `/api/identity/biometrics/analyze-geometry`, `/api/reports/{id}/submit-closure-evidence`) backed by `Claude__IncidentVisionModel = claude-haiku-4-5-20251001` and Roboflow models (`accident-and-non-accident-label-image-dataset/14`, `person-faces/5`, `philippine-ids/1`).

However, two mobile client gaps existed:
1. `AnalyzeIncidentImageResponse` and `CreateReportPayload` in `src/types/contracts.ts` omitted `roboflowModelId`, `roboflowPrediction`, `roboflowConfidence`, `roboflowNeedsReview`, `roboflowAuthTransport`, `roboflowPredictions`, `claudeModelUsed`, `claudeRanOnline`, `claudeIncidentCategory`, `claudeSituationSummary`, `claudeVisibleHazards`, `claudeUncertaintyNotes`, `pointerIconType`, `uncertaintyNotes`, `verificationStatus`, `aiVerificationStatus`, `autoApproveEligible`, and `nonIncidentReason`, so `home.tsx` and `report.tsx` dropped AI provenance fields on report submission.
2. `detectRoboflowId` / `detectRoboflowFace` (in `src/api/identityApi.ts`) had zero UI callers and mobile had no `RoboflowDetectionOverlay` component.

**Fix:**
- Expand `AnalyzeIncidentImageResponse` and `CreateReportPayload` in `src/types/contracts.ts` cleanly.
- Forward `roboflow*`, `claude*`, and `pointerIconType` metadata in `home.tsx` and `report.tsx`.
- Add `src/components/Vision/RoboflowDetectionOverlay.tsx` (using `react-native-svg`, self-contained in Mobile) and wire `detectRoboflowId` / `detectRoboflowFace` + `getIdentityAiStatus` telemetry chips in `register.tsx`, `home.tsx`, and `report.tsx`.

---

## 2. Branding Rename (`login.tsx`)

- In `src/app/(auth)/login.tsx`, rename `"KATIPUNAN LDRRMO MOBILE"` / `"ResQTrack Tactical"` header branding to **`KATIPUNAN RESQTRACK MOBILE`**.

---

## 3. Navigation Parity & Removal of Triage / Comms Across RHU, PNP, BFP

- **Remove completely from Mobile:**
  - `src/app/(responder)/triage.tsx`
  - `src/app/(responder)/comms.tsx`
  - `src/components/Tactical/TriageVitalsGrid.tsx` (dead once `triage.tsx` is removed)
  - All `/(responder)/triage` and `/(responder)/comms` navigation/buttons in `incidents.tsx`, `navigation-gis.tsx`, `request-deploy.tsx`.
- **Keep shared Backend endpoints** (`/api/alerts`, `/api/responder-ops/*`) intact because the Web app relies on them.
- **Rename:** `navigation-gis` (`Nav / GIS`) -> **`Map Radar`** (header title **`MAP RADAR`**).
- **Add:** `src/app/(responder)/dispatches.tsx` (**`Dispatches`**), matching Web `UnitIncidentsFeed.tsx`.
- **Final Tab Order (`_layout.tsx`):**
  - `RHU` & `PNP`: `Dashboard` (`incidents`), `Map Radar` (`navigation-gis`), `Dispatches` (`dispatches`), `Request & Deploy` (`request-deploy`), `Responders` (`duty-roster`), `Incident Logs` / `Reports` (`my-reports`), `Profile` (`profile`).
  - `BFP`: `Dashboard`, `Map Radar`, `Dispatches`, `Responders`, `Request & Deploy`, `Reports`, `Profile`.

---

## 4. `Map Radar` Cleanup (`navigation-gis.tsx` + `MapViewPanel.tsx`)

- Add `hideResponderRadarExtras?: boolean` prop on `MapViewPanelProps` (default `false` so Civilian `home.tsx` and `live-map.tsx` remain untouched).
- When `hideResponderRadarExtras={true}`:
  - Keep the map, 17 UI pointer icons, floating pin callout modal on click, agency filter chips, legend, BFP hydrants, and top target telemetry HUD.
  - Strip status pills `PINS`, `GPS LOCKED` / `SECTOR BASE`, `UNITS`, `FIXTURES`, `SHELTERS` and strip the `SAFE ZONE:` shelter quick-select buttons (`ShieldCheck` icon).
- In `navigation-gis.tsx`:
  - Remove `getDutyRoster` and `getIncidentFixtures` fetches, pass `dutyUnits={[]}`, `shelters={[]}`, `fixtures={[]}`, `hideResponderRadarExtras={true}`.
  - Remove bottom Milestone Dock (`ARRIVED ON SCENE`, `OPEN TRIAGE`, `Responders` redirect button).
  - Remove `KATIPUNAN SAFE ZONE` / `FIXTURE` callout branches and `Responders` / `Triage` redirects.

---

## 5. Global Shared Pagination + Latest One-Tap SOS + `View All`

- Create global pagination utilities inside `ResQTrackMobileV2`:
  - `src/shared-domain/pagination.ts`: `PAGE_SIZE_OPTIONS = [10, 20, 30, 60, 100]`, descending date sorting helper, pure page slice math.
  - `src/hooks/usePagination.ts`: React hook built on `src/shared-domain/pagination.ts`.
  - `src/components/ui/PaginationBar.tsx`: Mobile-first clay UI pagination control supporting page sizes `10, 20, 30, 60, 100`, prev/next, bounds-safe page index, and range label.
- Responder Dashboard (`src/app/(responder)/incidents.tsx`):
  - Display ONLY the latest One-Tap SOS Emergency alert banner/card (descending chronological order), with a **`View All`** button opening the full descending-sorted SOS & Incident feed modal paginated via global `usePagination` + `PaginationBar` (`10, 20, 30, 60, 100`).
  - Paginate the main Incident Queue card/table list via `usePagination` + `PaginationBar`.

---

## 6. New `Dispatches` Screen (`dispatches.tsx`) & Closure in `Request & Deploy`

- `src/app/(responder)/dispatches.tsx`:
  - Mirrors Web `UnitIncidentsFeed.tsx` across RHU, PNP, and BFP: agency scoping, filters (`ALL`, `CRITICAL`, `ACTIVE`, `IN_PROGRESS`, `RESOLVED`), sort selector (`CRITICAL_FIRST`, `NEWEST_FIRST`, `OLDEST_FIRST`, `STATUS_ORDER`), search, Card/Table view toggle, AI Scene summary + pointer icon badge, 40-slot Evidence gallery (`N/40`) with Live Camera upload, `Mark Responded`, `File Blotter` (PNP), `Close / Evidence` (`ClosureEvidenceModal`), and global `PaginationBar` (`10, 20, 30, 60, 100`).
- `src/app/(responder)/request-deploy.tsx`:
  - Remove `/(responder)/triage` fallback route.
  - Ensure **Submission of Closure of Reports Case** is prominently available across **RHU**, **PNP**, and **BFP** via `ClosureEvidenceModal`, and paginate dispatch lists with global `PaginationBar`.
