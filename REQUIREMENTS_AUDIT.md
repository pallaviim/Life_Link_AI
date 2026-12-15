# LifeLink requirements audit

Status reflects code present in this repository on 2026-12-15. “Partial” means a UI/demo stub exists but is not an end-to-end production feature.

## Platform and access

| Requirement | Status | Evidence / gap |
|---|---|---|
| React/Vite frontend, Express REST API | Partial | Present; React is concentrated in `client/src/main.jsx`. |
| MongoDB persistence and structured models | Partial | Users, requests, inventory, notifications and audits load/upsert through Mongoose; local JSON remains an explicit demo fallback. Some reads/aggregations still use the in-process cache. |
| JWT, password hashing, role authorization | Partial | JWT and bcrypt exist; role checks are on selected mutations only, demo accounts bypass passwords, authorization scope is too broad in places. |
| Registration, profile, consent, availability | Partial | Basic patient/donor registration and availability plus opt-in donor coordinates in Profile; password reset, email verification and full screening profile are absent. |
| Audit logs and account lifecycle | Partial | Successful authenticated mutations create Mongo audit entries; audit browsing, suspension and account lifecycle workflows are incomplete. |

## Emergency coordination

| Requirement | Status | Evidence / gap |
|---|---|---|
| Request submission, validation, verification, tracking | Partial | Create/verify/status flow persists to MongoDB; new requests can store a consented hospital point and verified searches are geospatial. Document review, duplicate checks and tighter ownership remain. |
| Compatibility-based potential matching | Partial | A referenced ABO/Rh red-cell screen, opt-in/availability and preliminary cooldown are applied with Mongo geospatial search and distance ranking. No medical clearance is inferred; screening is not clinical eligibility. |
| Donor accept/reject and privacy | Partial | Accept/reject works; contact channel is absent; response history and precise request ownership need hardening. |
| Automatic escalation and duplicate-safe notifications | Missing | No scheduler, expanding radius, bank/hospital escalation or escalation history. |
| Realtime and provider notifications | Partial | Socket.IO emits in-app events; no FCM/email integration or preference handling. |

## Discovery and institutions

| Requirement | Status | Evidence / gap |
|---|---|---|
| Leaflet/OpenStreetMap interactive map | Partial (Phase 2) | Leaflet + OSM tiles, marker popups, radius circle, city/PIN geocoding, location permission flow and responsive map views are connected. External tile/geocoder access is required. |
| Coordinate-based donor/bank/hospital discovery | Partial (Phase 2) | Mongo `2dsphere` queries use stored GeoJSON locations; donor markers are offset before response. Seeded points are explicitly tagged demo coordinates. Production institution/donor verification still needs completion. |
| Hospital/blood bank onboarding and verification | Missing | Seeded institutions are marked verified; no verification request workflow/document review. |
| Blood inventory lifecycle | Partial | Add/list and units update exist; no per-bank access fully enforced in list, expiry cleanup/alerts, component-safe issuance or inventory ledger. |

## Intelligence and safety

| Requirement | Status | Evidence / gap |
|---|---|---|
| LifeBot backed by configurable LLM | Missing | Deterministic FAQ fallback only; no provider integration. |
| Scikit-learn forecasting service | Missing | Analytics API returns hardcoded synthetic values; no Python service/model. |
| Shortage analytics/heatmap | Missing | Page correctly shows insufficient data; no region aggregation or interactive heatmap. |
| Secure uploads and Tesseract OCR | Missing | No upload route, storage/access policy, OCR or human review flow. |
| QR request verification / donor card | Partial | Donor card is printable UI with decorative QR; no signed QR token or verification route. |
| Medical safety guardrails | Partial | UI says potential matches and no medical clearance; compatibility code is an internal static table and donor screening is incomplete. |

## Community, reports and resilience

| Requirement | Status | Evidence / gap |
|---|---|---|
| Donation camps and volunteer registration | Partial | Static seeded camps; interest button is client-only, no organization verification/volunteer records. |
| Analytics from persisted records | Missing | Some charts are hardcoded/synthetic; charts are not database aggregates. |
| Offline request drafts and multilingual UX | Missing | Neither draft sync nor language switching is implemented. |
| Responsive accessible design | Partial | Responsive CSS and labels exist; keyboard/screen-reader review and accessibility audit not done. |
| Setup, seed, API docs | Partial | README and simple seed assertion script exist; no formal API spec or integration test suite. |

## Priority order

1. Harden request ownership, institution verification, inventory permissions and server-side eligibility records.
2. Complete staged emergency escalation and duplicate-safe bank/hospital notifications.
3. Complete inventory lifecycle and institution verification.
4. Add LLM and forecasting services with explicit fallback states.
5. Add secure document/OCR, QR verification, and camp/volunteer workflows.
6. Add push/email providers, reporting, offline support and deployment guidance.

Phase 2 geo APIs and maps are implemented and verified against MongoDB; seeded coordinates remain demo data. Forecasting, OCR, LLM and external notification providers are not considered live until configured and end-to-end tested.
