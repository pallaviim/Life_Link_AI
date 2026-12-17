# LifeLink: Complete Technical Architecture and Data Flow

This guide describes the implementation found in the repository, with source paths and named functions as evidence. It distinguishes source capabilities from services that need local configuration. It is an educational/demo system, not a clinical decision system. No patient, donor or provider data should be used to make medical decisions.

## 1. System overview

LifeLink is a JavaScript full-stack web application with a React/Vite client, Express/Socket.IO API, MongoDB/Mongoose persistence, and a separate Python FastAPI forecasting service. Authentication is JWT-based. Five registered agents share a central orchestrator and an allowlisted tool boundary; the agents do not directly call one another. External services (Groq, OSM/Nominatim, notification providers, OCR executable, MongoDB and FastAPI) are independently configurable.

```mermaid
flowchart LR
  U[Patient / donor / institution / admin] -->|HTTPS JSON + JWT| C[React + Vite client]
  C -->|/api| E[Express API]
  C <-->|Socket.IO authenticated events| E
  E --> A[JWT auth + role and ownership checks]
  A --> O[Agent orchestrator]
  O --> T[Allowlisted tool registry]
  T --> S[Domain services and existing workflows]
  E <--> M[(MongoDB / Mongoose)]
  S <--> M
  O --> X[(AgentExecution + AgentAuditLog)]
  S --> F[FastAPI forecast service]
  S --> G[Groq API, optional]
  S --> N[SMTP / Twilio / FCM, optional]
  C --> L[Leaflet + OpenStreetMap tiles]
  E --> Q[Nominatim geocoder, throttled and cached]
  S --> OCR[Tesseract, local executable]
```

**Primary source map:** `client/src/main.jsx`; `server/src/index.js`; `server/src/models.js`; `server/src/agents/orchestrator.js`; `server/src/agents/toolRegistry.js`; `server/src/services/`; `server/ai_service/main.py`.

## 2. Five agents and their actual output paths

| Agent | Input and work | Structured result | Persistence / API / UI / viewers |
|---|---|---|---|
| Smart Donor Matching (`donor-matching`) | Request ID, blood group, `[longitude, latitude]`, radius. Queries available, active, opted-in, location-consented donors; checks preliminary ABO/Rh compatibility, radius and 90-day app cooldown. Scores primarily by distance (response-rate bonus is unavailable when the current tool omits response-rate data). | Potential lead entries with internal donor ID, distance, blood group, availability, explanation, score and `PRELIMINARY_ONLY` screening label. This is not medical eligibility. | Request `matches` and timeline are updated; new match is claimed atomically and notifications are deduplicated. Donor `GET /api/requests` returns only verified requests whose `matches` include that donor's internal account ID. `RequestsTable` in **Emergency requests** shows request/match status and response controls. Donor sees own match only; request owner/admin/authorized hospital can see scoped coordination details. Public discovery is anonymized. |
| Emergency Coordination (`emergency-coordination`) | Task and request identifier/action. Reads and changes existing request coordination state; staged worker searches at configured radii and times, stops for terminal/accepted conditions, and may alert institutions at the final stage. | Request status, stage/timeline/coordination state or a bounded action result; failures/timeouts are execution failures, not success. | Request document stores status, escalation stage, due time, timeline, match/response activity; durable behavior requires MongoDB. Routes include verification, respond, status, institution response and admin emergency monitoring. Patient sees own request; donors see matched requests; authorized hospital/admin sees permitted operational views; `AdminMonitor` renders admin emergency activity. |
| Blood Demand Prediction (`blood-prediction`) | Admin request includes integer `periodDays` 1–180 and optional region. Node loads verified historical requests and calls FastAPI. Python aggregates month/group/region, needs at least six distinct months, fits scikit-learn linear regression and evaluates a chronological holdout. | `ok`, `insufficient_data`, or validated forecast rows with predicted units, model/source and evaluation fields. Missing inventory means no inventory-based shortage estimate; no data returns no fabricated forecast. | Successful predictions are written to `PredictionRecord`. `POST /api/admin/agents/predict`; history via `GET /api/admin/predictions`. `PredictionDashboard` renders forecasts/history to admins only. `GET /api/analytics` separately computes a 90-day moving-average baseline; it is not the ML agent output and its heuristic confidence should not be treated as calibrated model confidence. |
| LifeBot (`lifebot`) | Authenticated message, bounded recent conversation history and allowlisted context from backend tools. Deterministic intent rules run first; when unresolved and configured, Groq structured JSON classification can select only supported agent/task pairs. LifeBot response can use Groq; errors/invalid output fall back to deterministic help. | `{reply, ...}` for conversational responses; routed tasks return the selected agent's result/status through the chat response. Create/cancel requests use persisted confirmation workflows and only report success after backend action success. | Chat create/cancel drafts/actions use Mongo `Conversation`/`ChatAction` when Mongo is active; ordinary chat transcript is held in client state and is not a durable conversation history. `POST /api/chat`, reset `POST /api/chat/reset`; `LifeBot` component renders `reply`. Authenticated user sees own chat; tools apply admin, donor, ownership and document checks. Groq is not the engine for all five agents. |
| Document Intelligence (`document-verification`) | Authorized request document ID. Upload accepts PNG/JPEG/TIFF (700 KB cap), validates file signature, encrypts at rest, decrypts only for OCR, and runs local Tesseract. Regex extraction identifies a fixed set of fields, then compares available blood group/units with the request. | OCR text-derived fields, missing/unreadable or inconsistent-field issues, a simple field-completeness confidence heuristic, and `PENDING_REVIEW`. | `DocumentExtraction` stores metadata and encrypted extracted field payload; encrypted file is private local storage. `POST /api/admin/documents/:id/extract`, `GET /api/admin/documents/pending`, `POST /api/admin/documents/:id/review`. `DocumentReviews` displays extracted fields/issues/review state to admin and authorized hospital. OCR does not prove authenticity; human review remains required. |

### Orchestration and execution records

`server/src/agents/orchestrator.js` registers the five agents in `AGENTS`, validates agent/task inputs and tool calls, exposes only each agent's declared tools, applies a bounded timeout, and persists running/final execution records. It retries only selected tasks (donor matching and LifeBot); a retry does not mean an external side effect is safe unless that workflow has idempotency protection. `AgentExecution` records include agent, task, reference, status, timestamps, duration, bounded result summary and error details. `AgentAuditLog` records terminal outcomes. Summary data is actual recorded activity; the summary's configured status is configuration-derived and is not a provider health probe.

`GET /api/agents/registry`, `GET /api/admin/agent-executions`, and `GET /api/admin/agents/summary` are admin-only. The React `AgentMonitoring` component shows agent cards, execution counts, success/failure counts, average recorded duration, last timestamp, and rows with task, status, result summary and errors. The summary is limited to recent records; it is not a complete lifetime ledger view.

```mermaid
sequenceDiagram
  participant UI as React component
  participant API as Express route
  participant Auth as auth + roles/ownership
  participant Router as deterministic/Groq intent router
  participant Orch as orchestrator
  participant Agent as selected agent
  participant Tool as allowlisted backend tool
  participant DB as MongoDB
  UI->>API: authenticated request or chat message
  API->>Auth: validate JWT, role, ownership
  Auth-->>API: authorized identity or rejection
  API->>Router: classify supported natural-language intent
  Router-->>API: validated agent/task/arguments
  API->>Orch: execute(agent, task, args, user context)
  Orch->>DB: persist running execution
  Orch->>Agent: invoke with declared tool wrappers
  Agent->>Tool: validated allowlisted call
  Tool->>DB: authorized domain operation
  DB-->>Tool: domain result
  Tool-->>Agent: structured data
  Agent-->>Orch: structured result
  Orch->>DB: persist final status, duration and summary
  Orch-->>API: result or explicit failure
  API-->>UI: JSON; component renders actual response
```

## 3. Natural language, routing and safety boundaries

Intent routing is not an unrestricted autonomous planning loop. `intentRouter.js` first applies deterministic patterns and request-field extraction (blood group, supported city, units, urgency, hospital). If no deterministic route matches and a Groq key exists, it asks the configured Groq chat-completions model for JSON constrained to supported agent/task pairs, then validates the returned structure. Invalid JSON, unsupported intents, provider errors, missing key and timeout use the LifeBot fallback. The model cannot choose arbitrary tools or database operations.

There is no embedding pipeline or vector database in this implementation. Intent and entities use deterministic patterns plus optional structured LLM classification. Backend role/ownership checks remain authoritative regardless of model output. Request creation/cancellation require explicit confirmation through the chat workflow; agent results and errors are not converted into a successful action claim unless the action actually completed.

```mermaid
flowchart TD
  M[Authenticated user message] --> D{In-progress draft?}
  D -->|yes| W[Validate next field / confirmation]
  W -->|explicit confirm| A[Claim persisted action id]
  W -->|no / cancel / incomplete| P[Update or clear draft]
  A --> X[Authorized request create/cancel tool]
  D -->|no| R[Deterministic intent and entity rules]
  R -->|supported| V[Validate agent, task and arguments]
  R -->|unresolved + Groq configured| G[Groq JSON classification]
  G --> V
  G -->|invalid / timeout / provider error| L[LifeBot deterministic fallback]
  R -->|not supported| L
  V --> O[Orchestrator + per-agent tool allowlist]
  O --> Y[Domain result or recorded failure]
  X --> Z[Persist action result]
  Y --> H[Return truthful result/status]
  Z --> H
```

## 4. End-to-end request scenario: illustrative O+ request in Bengaluru

This is a flow description, not a statement that any named/private request or donor was changed.

1. A patient submits blood group, units, city/location and urgency using the request UI (`POST /api/requests`). The server validates fields and creates a pending-verification request.
2. Admin, or a hospital authorized for that request, reviews it in Verification Center/Manage requests. Public registration creates only patient/donor roles. The authenticated verifier submits `POST /api/requests/:id/verify`.
3. Verification changes request state and triggers coordination. The emergency workflow invokes donor matching for the current stage/radius. Matching uses internal user IDs, ABO/Rh preliminary compatibility, active status, availability, notification consent, explicit location consent, geospatial distance and the preliminary donation interval.
4. The match is persisted against the request and a dedupe claim prevents duplicate match/notification effects on retries or concurrent rematch. In-app/socket and optional external provider paths dispatch notifications according to preferences.
5. The donor request API selects only verified requests matched to the authenticated donor ID. The React `RequestsTable` displays the result and lets a matched donor accept/decline via `POST /api/requests/:id/respond`.
6. Acceptance records coordination interest and updates request/timeline/escalation; it does not certify that blood was collected or medically suitable. Request owner and authorized operations roles view their scoped status; the donor sees only their own coordination result.

```mermaid
sequenceDiagram
  actor Patient
  actor Verifier as Admin / authorized hospital
  actor Donor
  participant Web as React UI
  participant API as Express
  participant Match as Matching + coordination agents
  participant DB as MongoDB
  participant Notify as In-app / optional providers
  Patient->>Web: Submit O+ request, Bengaluru, units, urgency
  Web->>API: POST /api/requests
  API->>DB: Save pending request
  Verifier->>Web: Review pending request
  Web->>API: POST /api/requests/:id/verify
  API->>API: Enforce admin or scoped hospital authorization
  API->>Match: Start coordination and stage matching
  Match->>DB: Read eligible donors; claim new match idempotently
  Match->>Notify: Dispatch deduplicated notification if permitted
  Match->>DB: Save match, stage and timeline
  Donor->>Web: Open Emergency requests
  Web->>API: GET /api/requests with donor JWT
  API->>DB: Filter verified requests by this donor's match ID
  API-->>Web: Scoped matched requests
  Donor->>Web: Accept / decline
  Web->>API: POST /api/requests/:id/respond
  API->>DB: Save response and coordination status
  API-->>Web: Updated status; socket/poll refresh
```

## 5. API and frontend route map

All paths below are mounted under `/api` in `server/src/index.js`; the Vite development proxy forwards `/api` to Express. JWT authentication and role checks apply as shown in route middleware; internal service/tool paths additionally validate resource ownership.

| Workflow | Backend route(s) | Frontend display |
|---|---|---|
| Login/register/profile | `POST /auth/login`, `POST /auth/register`, `GET/PATCH /me`, `GET /dashboard` | Auth forms, Profile, Shell |
| Requests/verification/response | `GET/POST /requests`, `POST /requests/:id/verify`, `/respond`, `/status`, `/institution-response`, `GET /verification/pending` | Request form, VerificationCenter, RequestsTable |
| Matching/map | `GET /geo/options`, `/geo/resolve`, `/geo/search`; profile coordinates through `PATCH /me` | DiscoveryMap, GeoMap, Profile |
| Agent monitoring | `GET /agents/registry`, `/admin/agent-executions`, `/admin/agents/summary` | AgentMonitoring (admin) |
| Prediction | `POST /admin/agents/predict`, `GET /admin/predictions` | PredictionDashboard (admin) |
| Documents | `POST /requests/:id/documents`, `GET /admin/documents/pending`, `POST /admin/documents/:id/extract`, `/review` | DocumentReviews (admin/scoped hospital) |
| Chat | `POST /chat`, `POST /chat/reset` | LifeBot |
| Notifications | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/device-token` | Notifications/profile app shell |
| Analytics baseline | `GET /analytics` | Analytics; separate from forecast agent |

The app shell also refreshes data after socket events and periodically. UI visibility is not authorization: every protected API enforces server-side role/ownership checks.

## 6. Persistence and data model

`server/src/models.js` defines Mongoose models for users, requests, inventory, notifications, audit/execution records, prediction and document extraction data, conversation drafts and action replay state. MongoDB is the durable backend when connected. Demo startup can fall back to `server/data/demo-state.json`; that fallback is demonstration convenience, not production durability. The API loads a memory mirror of domain entities and writes changes to Mongo; durable workflows use Mongo-specific atomic operations/unique constraints where implemented. Treat Mongo availability and schema/index initialization as deployment prerequisites.

| Data | Persistence/use | Privacy boundary |
|---|---|---|
| User | Profile, role, consent, availability, internal coordinates | Public geo results use approximate/offset locations and anonymized identifiers; internal matching requires server-side identity. |
| BloodRequest | Request, verifier state, matches, responses, timeline/escalation | Owner, matched donor and authorized institution/admin receive different scoped shapes. |
| Notification | In-app/provider state and stable dedupe key | Query is restricted to authenticated recipient. Provider acceptance is not delivery confirmation. |
| AgentExecution / AgentAuditLog | Actual task lifecycle and bounded summaries | Admin-only monitoring. Avoid putting raw chat/document content into execution summaries. |
| PredictionRecord | Successful validated forecasts and source/model metadata | Admin API/UI. Insufficient data does not create fabricated forecasts. |
| DocumentExtraction | Document metadata, hash, encrypted fields, review status | Private encrypted image file; OCR fields decrypted only for authorized reviewers. |
| Conversation / ChatAction | Minimal draft and idempotent create/cancel state with expiration | Bound to user; Mongo-backed continuity/replay protection; avoid storing unnecessary message history. |

```mermaid
erDiagram
  USER ||--o{ BLOOD_REQUEST : submits
  BLOOD_REQUEST ||--o{ MATCH : contains
  USER ||--o{ MATCH : receives
  BLOOD_REQUEST ||--o{ NOTIFICATION : triggers
  USER ||--o{ NOTIFICATION : owns
  AGENT_EXECUTION ||--o| AGENT_AUDIT_LOG : records
  BLOOD_REQUEST ||--o{ DOCUMENT_EXTRACTION : supports
  USER ||--o{ CONVERSATION : owns
  CONVERSATION ||--o{ CHAT_ACTION : deduplicates
  PREDICTION_RECORD }o--|| USER : requested_by_admin
```

This is a conceptual relation diagram; matches and timelines are embedded in BloodRequest rather than standalone Mongo collections.

## 7. Maps, prediction, OCR and notification integrations

### Leaflet / OpenStreetMap

The client uses Leaflet and React-Leaflet with OpenStreetMap tiles, visible attribution, markers and radius overlay. Browser geolocation is permission-gated; denial should leave city/PIN search available. `GET /api/geo/resolve` first checks demo centers, registered institutions and a 24-hour cache, then calls Nominatim through a one-request-per-second queue. Production must supply a descriptive `LIFELINK_GEOCODER_USER_AGENT` with contact details, identify the app, cache sensibly and follow Nominatim and OSM tile policies; public services are not a production SLA. No claim of live geocoder verification is made by this source description.

### Prediction

Node-to-FastAPI connection is controlled by `BLOOD_PREDICTION_URL` (local example `http://127.0.0.1:8000`). Start with `python -m uvicorn main:app --host 127.0.0.1 --port 8000` in `server/ai_service` after Python dependencies are installed. Only verified request history is sent. Six distinct monthly observations per region/group are required. Python tests or synthetic fixtures prove code paths, not a production forecast on real history.

```mermaid
flowchart LR
  Admin[Admin requests forecast] --> Node[Express validates period and region]
  Node --> Hist[Select verified recorded request history]
  Hist --> Py[FastAPI aggregates monthly group and region]
  Py --> Enough{At least six months?}
  Enough -->|no| Insufficient[Return insufficient_data; no forecast]
  Enough -->|yes| Fit[Linear regression + chronological holdout MAE]
  Fit --> Validate[Node validates response schema]
  Validate --> Save[Persist successful PredictionRecord]
  Save --> UI[Admin PredictionDashboard]
```

### OCR and document review

Install a supported Tesseract binary and set `TESSERACT_PATH` if it is not on PATH. Set `DOCUMENT_ENCRYPTION_KEY` to 32 random bytes represented as 64 hex characters; keep it in a secret manager and back it up securely. Losing the key prevents decrypting stored documents and extracted fields. Set `LIFELINK_PRIVATE_DOCUMENTS_DIR` to a private persistent volume in deployments. OCR extraction is not authenticity verification; reviewers must inspect source documents through approved workflows.

```mermaid
flowchart TD
  Owner[Request owner uploads image] --> Validate[Role, request scope, size, MIME and signature]
  Validate --> Encrypt[Encrypt AES-256-GCM and store privately]
  Encrypt --> Record[Save metadata and PENDING_REVIEW]
  Reviewer[Admin or scoped hospital] --> Extract[Authorized extraction request]
  Record --> Extract
  Extract --> Decrypt[Decrypt to protected temporary file]
  Decrypt --> Tesseract[Local Tesseract OCR]
  Tesseract --> Fields[Regex fields and request consistency checks]
  Fields --> EncryptFields[Encrypt extracted fields]
  EncryptFields --> ReviewUI[Document review UI]
  ReviewUI --> Decision[Human marks reviewed or rejected]
```

### Notifications

In-app notifications and authenticated Socket.IO updates are internal app features. Optional email requires `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`; SMS requires `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`; push requires `FCM_SERVICE_ACCOUNT_JSON` and client device registration. Configure opt-in/preferences and verify provider status handling. A provider API acceptance is not proof of receipt by inbox, carrier or device. Test with provider sandbox/test destinations; do not send real messages without authorization.

## 8. Security and reliability review

- **Authentication:** JWT bearer authentication with expiry and account lookup; newly registered passwords use bcrypt. Demo login is gated by demo configuration. Public registration is limited to patient/donor. Production configuration rejects default/short JWT secret and constrains CORS origins. Use HTTPS, rotate old or exposed credentials, keep secrets backend-only.
- **Authorization:** route role middleware plus request ownership and institution scoping. Donor feed is selected by the JWT user’s internal ID. Chat tools are allowlisted and do not supersede domain authorization. Review future routes for equivalent checks.
- **Replay/concurrency:** Mongo Conversation CAS and ChatAction ledger support confirmation claims, expiry and restart-safe action idempotency. Matching uses conditional match claims and notification dedupe so retries/concurrent profile rematches do not create a second logical match. These guarantees require MongoDB and its indexes; JSON fallback is not an equivalent cross-process guarantee.
- **Privacy:** donor exact coordinates are not exposed by discovery APIs; map output is offset/anonymized. Only consented donor coordinates participate in matching. Document bytes and extracted fields use AES-256-GCM; key management is an operator responsibility. Execution summaries are bounded and should remain free of sensitive content.
- **Rate limits/timeouts:** API and chat rate limiters, provider request timeouts and orchestrator timeouts are configured in source/environment. Public geocoding is throttled and cached. Tune limits for production traffic and use a service-level geocoder if necessary.
- **CORS/database:** production `CORS_ORIGINS` must enumerate deployed UI origins. Mongo production must use authenticated TLS connection and least-privilege DB credentials; no local/insecure URI should be used in production.
- **Operational reporting:** monitoring records execution results, but configured/available is not an external health probe. Alert on persisted failures/timeouts and independently probe provider health. Do not count a rejected, timed-out or invalid output as successful.
- **Sensitive limitations:** request and donor data are sensitive even in a demo. Use synthetic records, encrypted disks/backups and retention controls. Never commit `.env`, private documents or production secrets.

## 9. Runtime stack and responsibilities

| Technology | Use in this implementation |
|---|---|
| React 18, Vite, React Router | Role-oriented single-page UI and development/build tooling |
| Axios, Socket.IO client | API requests and event-driven refresh |
| Leaflet, React-Leaflet | Interactive OSM map presentation |
| Recharts, Lucide | Dashboards/charts and iconography |
| Node.js, Express | API, request validation, authentication boundaries and service orchestration |
| Mongoose, MongoDB | Persistence, geospatial queries, unique/atomic claims and indexes |
| JWT, bcryptjs, express-rate-limit, CORS | Authentication, password hashing, request throttling and cross-origin policy |
| Socket.IO, Nodemailer | Real-time notifications and optional SMTP email |
| Python, FastAPI, pandas, scikit-learn | Monthly historical demand forecasting service |
| Tesseract OCR | Local image text extraction, followed by validation and human review |
| Groq chat-completions API | Optional structured intent classification and LifeBot text response; not the deterministic domain agents |
| Playwright E2E harness | Browser/system workflow checks when explicitly run with isolated resources |

This table states observed use, not historical procurement rationale. Choices fit the implemented boundary: React handles interactive role views; Express owns API and authorization; Mongo supplies geospatial/persistent operations; Python hosts the separate forecasting pipeline; provider/executable dependencies are optional and configured independently.

## 10. Local development and deployment

Local requirements: Node.js 20+, npm, and optional MongoDB, Python 3.10+, Groq key, Tesseract and notification provider credentials for those integrations. Copy `.env.example` to ignored `server/.env` and set only the values needed. Root `npm run dev` starts Express and Vite, but does not start FastAPI. Start FastAPI separately for forecasts. Use demo accounts only in `DEMO_MODE=true` local demos. Do not use real health records.

Production deployment requires `DEMO_MODE=false`, unique strong `JWT_SECRET`, exact `CORS_ORIGINS`, authenticated TLS Mongo URI, durable Mongo backups/indexes, persistent encrypted document volume and stable encryption key, HTTPS reverse proxy, provider credentials only for enabled integrations, production-appropriate geocoding/tiles, monitoring and backup/restore drills. Set provider/model/timeouts and run smoke tests against isolated non-production resources before traffic. Do not describe deployment as production-ready until these external prerequisites and operational controls are verified.

## 11. Demonstration and viva preparation

### Two-minute explanation

“LifeLink is a role-based blood donation coordination demo. A patient submits a request, an admin or authorized hospital verifies it, and a central orchestrator runs matching and coordination workflows using allowlisted backend tools. Eligible potential donors see only requests matched to their own authenticated account and can respond. Five agents cover matching, emergency coordination, historical demand forecasting, LifeBot and OCR assistance. MongoDB stores operational records and execution history; FastAPI runs the separate forecast model; Groq optionally classifies unresolved chat intents and drafts LifeBot answers. Leaflet displays approximate map data. Verification, authorization, matching and prediction remain deterministic or server-controlled. OCR is not document authentication, and donor matching is not medical clearance.”

### Five-minute walkthrough

1. Sign in as a patient and create a clearly synthetic request. Show pending status and explain why it is not yet donor-visible.
2. Sign in as the seeded admin or authorized hospital. Approve from Verification Center/Manage requests; explain route-level authorization.
3. Sign in as a synthetic donor with availability, notification consent, location consent and compatible group. Show only the matched request in Emergency requests; respond and show coordination status.
4. Open Agent monitoring to show actual persisted executions, status, duration, result summary and errors. A card status alone is configuration/summary information, not proof of a successful run.
5. Open AI predictions and explain the difference between the FastAPI forecast and Analytics' moving-average baseline. Show insufficient-data state if history is insufficient.
6. Upload a synthetic image, run OCR, inspect mismatches and mark a human review status. State explicitly that text extraction does not validate authenticity.
7. Show LifeBot with a supported request; explain deterministic routing, optional Groq classification, confirmation before side effects and safe fallback. Avoid showing real personal data.

### 30 likely review questions

1. What problem is LifeLink designed to demonstrate? — Request verification, donor coordination, operational visibility and supporting services.
2. Why are there separate patient/donor/institution/admin roles? — They have distinct actions and data scopes enforced by server routes.
3. How does request verification work? — Authenticated admin or request-scoped hospital invokes the verify endpoint.
4. Why does a pending request not appear in donor feed? — Feed query is restricted to verified requests with a match for that donor ID.
5. How are potential donors selected? — Compatibility reference, availability, consent, location, radius and preliminary cooldown.
6. Is a match a medical clearance? — No; blood-bank testing/crossmatching is required.
7. What does the orchestrator do? — Chooses the registered agent task, validates boundaries, enforces timeout, records execution.
8. Can an agent call any API? — No; only injected tools on its allowlist, validated by registry.
9. Does each agent call Groq? — No; LifeBot and unresolved structured intent classification may use Groq.
10. What happens if Groq returns malformed JSON? — Validation rejects it and routing falls back safely.
11. What does Groq produce? — Bounded structured intent or conversational text, not authority to mutate arbitrary data.
12. How are request creation and cancellation confirmed in chat? — Persisted draft gathers fields and requires explicit confirmation.
13. How is replay prevented? — Mongo action ledger, CAS claim and recovery keys for create/cancel workflows.
14. What happens when MongoDB is absent? — Demo JSON/in-memory fallback may work, but it is not production durability.
15. How is forecast generated? — Verified monthly history to FastAPI, minimum six months per group/region, linear regression.
16. How is forecast performance evaluated? — Chronological holdout MAE over recent monthly bins.
17. Why might forecast be unavailable? — Service missing, invalid response or insufficient history.
18. Is dashboard analytics the same as ML forecast? — No, analytics uses a separate 90-day average baseline.
19. What does OCR validate? — It extracts selected text fields and compares a few request fields; a person reviews it.
20. How are documents protected? — Image and extracted values encrypted with AES-256-GCM and private storage.
21. What if the encryption key is lost? — Stored content may be irrecoverable; backups/key recovery are required.
22. Who can review documents? — Admin or hospital scoped to the related request.
23. How are donor coordinates protected? — Explicit location consent gates use; public map returns anonymized/offset data.
24. How do city and PIN search work? — Demo/registered lookup, cache, then throttled Nominatim request.
25. Why not rely on public Nominatim for production traffic? — Community service policy, capacity and no production SLA.
26. What does notification “accepted” mean? — Provider accepted the request; it does not confirm inbox/carrier/device delivery.
27. How are duplicate notifications prevented? — Stable event dedupe keys and notification persistence.
28. What does agent monitoring prove? — It shows persisted execution records; configured status is not provider health.
29. What are the top deployment requirements? — Strong secrets, scoped CORS, TLS/authenticated Mongo, backups, durable encryption key and configured services.
30. Is this suitable for real clinical use? — No; it is a demo and requires clinical, security, privacy and operational validation.

### 15 challenging judge questions

1. What if verification succeeds but matching fails? — Request remains verified; route reports/schedules retry where supported; inspect execution and coordination history, then retry idempotently.
2. How do you prove donor feed ownership? — The API filters by authenticated `req.user.id`; the request response shaping is user-scoped.
3. How do you prevent a model prompt injection from approving a request? — Model output is restricted to validated intent; approval route still requires authorized role and explicit UI/backend action.
4. Can an LLM invent a forecast? — Forecast route calls the Python service and validates its schema; insufficient history is an explicit no-forecast outcome.
5. Does a high match score imply blood suitability? — No; score ranks potential contacts only, and compatibility is preliminary reference filtering.
6. What if a donor revokes location consent after being matched? — New matching is gated on current consent; existing match/notification retention policy should be explicitly assessed before production.
7. Can parallel confirmation create two requests? — Mongo CAS/action idempotency is intended to permit only one action claim; test with replica/deployment topology and unique indexes.
8. What happens if provider notification times out after acceptance? — Ambiguous POST is not blindly retried; delivery state must remain distinct and require reconciliation.
9. Are Mongo writes transactional? — The implementation uses atomic conditional updates and unique constraints for selected claims; it should not be described as a global multi-document transaction.
10. What if Mongo is unavailable during production? — Production should fail deployment/readiness rather than silently rely on demo fallback; verify startup policy and monitoring.
11. Why is the reported OCR confidence not a calibrated confidence? — It is a completeness ratio for extracted fields, not a Tesseract probability or authenticity score.
12. How is forecast leakage avoided? — A chronological recent-bin holdout is used, but dataset volume/seasonality and external evaluation remain limitations.
13. Does the current monitor establish Groq availability? — No; card status is configuration/execution-derived, not a live health probe.
14. How do you handle donor privacy in operational analytics? — Match and public map APIs are scoped/anonymized, but logs, admin paths, exports and retention need continued review.
15. What would block production approval? — Unverified provider/service configuration, clinical safety validation, privacy/legal review, load/security testing, backup recovery, observability and incident processes.

## 12. Source index and evidence boundaries

- API routes, auth middleware, data loaders, matching/notification wiring: `server/src/index.js`.
- Schema and indexes: `server/src/models.js`.
- Agent allowlists/execution lifecycle: `server/src/agents/orchestrator.js`, `toolRegistry.js`.
- Intent classification and validation: `intentRouter.js`, `groqClient.js`.
- Domain agents: `donorMatchingAgent.js`, `emergencyCoordinationAgent.js`, `bloodPredictionAgent.js`, `lifeBotAgent.js`, `documentVerificationAgent.js`.
- Donor rematching, escalation, geo and document encryption: `server/src/services/donorRematch.js`, `escalation.js`, `geo.js`, `docCrypto.js`.
- Forecast implementation and tests: `server/ai_service/main.py`, `test_main.py`.
- Frontend roles and components: `client/src/main.jsx`; maps: `GeoMap.jsx`, `DiscoveryMap.jsx`.
- Scripts and declared dependencies: root, `server` and `client` `package.json`; tests under `server/src`, `server/ai_service` and `e2e`.

This document is an implementation walkthrough, not a fresh live-provider test report. Configuration, credentials and external availability must be verified in the deployment environment without disclosing secrets.
