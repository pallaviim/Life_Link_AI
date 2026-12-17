# LifeLink

LifeLink is a full-stack demo for blood donation coordination. It includes role-based sign-in, emergency request submission and verification, MongoDB persistence, potential donor matching, donor responses, interactive Leaflet/OpenStreetMap discovery, inventory management, in-app notifications, an assistant, and demo demand analytics.

## Run locally

Requirements: Node.js 20+ and npm.

```sh
npm install
npm --prefix server install
npm --prefix client install
if not exist server/.env copy .env.example server/.env
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite forwards `/api` to the Express API at port 4000. The server starts with synthetic demo records and works without MongoDB, Firebase, map tiles, email credentials, OCR binaries, or an LLM key. Successful demo-mode writes are saved locally to the ignored `server/data/demo-state.json` file and restored at restart.

## Demo accounts

Sign in with one of the emails below and the password `demo1234` (configurable with `DEMO_PASSWORD` in `server/.env`). The account decides the role; unknown emails and wrong passwords are refused.

| Role | Email |
|---|---|
| Patient | `patient@lifelink.demo` |
| Donor | `donor1@lifelink.demo` (or `donor2@lifelink.demo` through `donor30@lifelink.demo`) |
| Hospital | `hospital1@lifelink.demo` through `hospital5@lifelink.demo` |
| Blood bank | `bank1@lifelink.demo` through `bank5@lifelink.demo` |
| Admin | `admin@lifelink.demo` |

The demo password is for local demonstration only and only works while `DEMO_MODE=true`. Registered accounts use bcrypt-hashed passwords (minimum 8 characters).

### Verifier demo login and request approval

The public registration form intentionally offers only **Patient / requester** and **Blood donor**. Admin, hospital, and blood-bank accounts are seeded demo accounts; they cannot be created by public registration. In the local demo configuration, sign in at [http://localhost:5173/login](http://localhost:5173/login) using `admin@lifelink.demo` and password `demo1234` (the effective value is controlled by `DEMO_PASSWORD` in the ignored `server/.env`). The current demo database contains an active, verified admin account and five active, verified hospital accounts, `hospital1@lifelink.demo` through `hospital5@lifelink.demo`. Hospital accounts use the same local demo password.

After admin sign-in, open **Verification center** to review and approve or reject pending requests; **Emergency requests** is the admin coordination monitor. Admin can verify any pending request. A hospital signs in with its seeded account and opens **Manage requests**; hospital verification is restricted to requests associated with that hospital. The login role selector does not grant permissions: the server loads the account's stored role from the matched account, and the verify endpoint enforces `admin` or authorized `hospital` access. A patient or donor cannot verify requests. Do not register an admin or hospital role, add a production credential, or change a request just to test login.

When a donor saves a profile with a valid consented location, LifeLink re-evaluates eligible open verified requests at each request's current escalation radius. It records only new eligible matches and uses atomic match claims plus notification deduplication so repeated or concurrent profile saves do not add duplicate matches or notifications. This also handles requests whose prior search stage ran before the donor shared a location.

## Emergency escalation and notifications

After an authorized verifier approves a request, LifeLink searches opted-in, available donors through 5, 10, 25 and 50 km stages. The default wait intervals are 300, 300, 600 and 900 seconds; configure `ESCALATION_RADII_KM`, `ESCALATION_INTERVALS_SECONDS`, `ESCALATION_POLL_MS`, `ESCALATION_LOCK_MS`, `ESCALATION_ACCEPTANCE_TARGET`, and `ESCALATION_RETRY_SECONDS` in `server/.env`. MongoDB stores due times, stage history, notifications and responses so the worker can resume after a restart. The JSON demo fallback also runs the stages in-process.

In-app and Socket.IO notifications work without provider credentials. Optional FCM HTTP v1 uses `FCM_SERVICE_ACCOUNT_JSON` plus a registered device token (`POST /api/notifications/device-token`); email uses the `SMTP_*` settings; SMS uses Twilio credentials in `TWILIO_*`. Users must opt into email/SMS preferences. Delivery receipts are stored when the provider returns success; SMS acceptance is not a carrier delivery receipt.

Donor acceptance pauses escalation at the configured coordination target. It is not proof of donation, collection or transfusion readiness. Stage 5 alerts verified nearby institutions and includes recorded, unconfirmed inventory for blood banks; contact the institution to confirm availability. Patients can follow stage counts and timeline updates in **My requests**; administrators can monitor active requests in **Emergency requests**.

## Try the main workflow

1. Sign in as `patient@lifelink.demo`, create a request, and note its request ID.
2. Sign in as `admin@lifelink.demo` or the hospital responsible for the request, open **Verification center** or **Manage requests**, and verify it. A blood-bank account cannot verify requests; blood banks receive later institution alerts.
3. Sign in as an eligible donor account and open **Emergency requests**. A request appears there only after verification and a successful match. The donor must be active, available, opted in to notifications, have a compatible blood group, pass the app's preliminary 90-day donation interval, and have a stored approximate location within the current escalation radius.
4. Seeded demo donors have synthetic demo locations. A newly registered donor must open **My availability**, enable availability and notification consent, then set a city/location and explicitly consent to location sharing in their profile before geographic matching can find them. If the donor has no location, the request remains verified but cannot match that donor. No donor location should be set on another person's behalf.
5. Accept or decline from **Emergency requests**. The requester can follow status in **My requests**; a hospital or admin may mark the request fulfilled after coordination. Acceptance records interest only, not donation or medical eligibility.
6. Sign in as a blood bank to add inventory; review sample analytics as admin, hospital, or blood bank.

### Isolated end-to-end demo test

For a browser-driven workflow check, install the root dependencies and run `npm run test:e2e`. The runner uses the dedicated `lifelink_e2e` MongoDB database, starts its own API and Vite server, and drops only that test database when it exits. It exercises request creation, authorization, verification, donor matching/feed, donor response, fulfillment, and related screens. Do not repoint its test database setting at a development or production database. The LifeBot live-provider assertion requires `GROQ_API_KEY`; without it, that assertion reports fallback behavior.

To demonstrate a real successful execution of all five agents in their existing screens, run `node e2e/agent-output-demo.run.mjs` from the repository root. It requires local MongoDB, the installed `server/ai_service/.venv`, configured Groq credentials, Tesseract at `TESSERACT_PATH`, and Microsoft Edge or Chrome. It creates a randomly named isolated MongoDB database, inserts only labelled synthetic historical forecast fixtures, generates a synthetic OCR image, uses a temporary encryption key and private temp directory, and drops the database/temp files at exit. No email, SMS or push credentials are passed to the demo. UI screenshots are retained under a unique `e2e/screenshots/agent-output-<run-id>/` folder. The live Groq request uses the local server key without printing it.

## LifeBot (Groq)

LifeBot uses the Groq chat API when `GROQ_API_KEY` is set in `server/.env`; the model is `GROQ_MODEL` (default `openai/gpt-oss-120b`). Replies are limited to platform help and general donation information, with medical-safety rules in the system prompt. If the key is missing or Groq fails, LifeBot falls back to built-in answers and the chat header shows "Basic answers".

## Configuration and architecture

- `client/`: React, Vite, React Router, Axios, Recharts, Lucide and responsive CSS.
- `server/`: Express API, JWT middleware, bcrypt password hashing for newly registered users, Socket.IO notifications and demo dataset.
- `server/src/models.js`: MongoDB/Mongoose collections, including geospatial `2dsphere` indexes for user and request locations. API startup loads MongoDB; successful writes upsert to the existing collections. The demo JSON file is only a fallback if MongoDB is unavailable in demo mode.
- `server/src/services/geo.js`: coordinate validation, distance calculation, display offset for donor markers and configurable radiuses.
- `server/src/services/matching.js`: versioned ABO/Rh red-cell screening reference used only for potential contact filtering; it is not medical clearance.
- `.env.example`: server configuration. Change `JWT_SECRET` before non-demo use. Set `MONGODB_URI`, `GEO_RADIUS_OPTIONS_KM=5,10,25,50`, and a descriptive `LIFELINK_GEOCODER_USER_AGENT` for the geocoder. `DEMO_MODE=false` disables seeded demo records and the JSON fallback.

## API overview

All endpoints use `/api`. Geo workflows: `GET /geo/options`, `GET /geo/resolve?q=<city-or-PIN>`, and `GET /geo/search?lat=<lat>&lng=<lng>&radiusKm=<configured>&include=donors,bloodbanks,hospitals` (optional `bloodGroup` and `availability` filters). Donor profile coordinates are set with `PATCH /me` using `location.coordinates=[longitude,latitude]` and explicit `shareLocation: true`; donors can revoke consent with `shareLocation: false`. New requests may include consented hospital `latitude`/`longitude`; demo requests without coordinates use the labelled city demo center.

The interactive map uses OSM tiles and visible OpenStreetMap attribution. City/PIN lookup uses user-triggered OpenStreetMap Nominatim lookup with an in-process cache and a one-request-per-second throttle. The public Nominatim service is a limited community resource, so configure an identifying user agent and use an appropriate geocoding provider/self-hosted service for production. Browser geolocation needs user permission; use city/PIN search when permission is denied. Donor coordinates are stored only after consent and are offset before API map display; exact donor coordinates are never returned by discovery. Demo map points are synthetic, explicitly tagged `source: demo`, and are not real donor locations.

Run geo/matching unit checks with `npm --prefix server test`. The current tests cover coordinate validation, Haversine distance, sample coordinate tagging, donor marker offset, red-cell reference filtering and the preliminary cooldown. API smoke checks should be run against a configured MongoDB for geospatial index/query behavior.

## Safety and demo limits

LifeLink presents donor results as potential contact leads, not as medically eligible donors or guaranteed compatible blood. The current ABO/Rh red-cell reference is a preliminary screen only; actual transfusion decisions require blood-bank testing, antibody screening and crossmatching by qualified professionals. Self-reported data and a 90-day app cooldown are not medical clearance. The demo uses synthetic names and records. Demo coordinates and inventory are illustrative; shortage heatmap deliberately shows insufficient data. OSM tiles and geocoding require internet access. Email verification and password reset are not implemented. OCR extraction requires local Tesseract and a configured encryption key; it does not establish authenticity. The admin ML forecast is a separate FastAPI service requiring sufficient verified history. The Analytics page's 90-day moving-average baseline is separate from that model.

Do not use this demo for real patient care or store real medical documents or data in it.

## Multi-agent architecture

For the full source-linked architecture, data-flow diagrams, agent-by-agent input/output and presentation paths, API map, security boundaries, and demo/viva guide, see [LIFELINK_COMPLETE_TECHNICAL_DOCUMENTATION.md](LIFELINK_COMPLETE_TECHNICAL_DOCUMENTATION.md).

LifeLink now routes supported tasks through `server/src/agents/orchestrator.js`. Its registry exposes five typed agents, tool allowlists, task output checks, a bounded timeout, and execution records. The agents use deterministic code for emergency workflows; no language model changes urgency, compatibility, request verification or fulfillment.

- **Smart Donor Matching** reuses `services/matching.js` and the existing geospatial donor search. It returns potential contact leads with preliminary screening explanations only.
- **Emergency Coordination** advances the existing persisted five-stage escalation worker. It retains duplicate suppression, retries, cancellation/expiry stops, notifications and Socket.IO updates.
- **Blood Demand Prediction** calls a separate FastAPI service using scikit-learn linear regression over monthly, verified request data. It evaluates with a chronological holdout and returns insufficient data until six months exist per group and region. It does not fabricate inventory or shortages.
- **LifeBot** uses Groq when configured and deterministic safe replies otherwise. Its allowlisted context tools expose verified bank directory entries, nearby banks for a user's known location, published camps, general guidelines, and that authenticated user's own request status.
- **Document Intelligence** accepts PNG/JPEG/TIFF images up to 700 KB, encrypts files and extracted field payloads with AES-256-GCM, runs local Tesseract when installed, compares extracted fields with request details, and leaves every upload pending human review. OCR extraction does not establish authenticity.

### Natural-language routing and tool execution

Authenticated LifeBot chat first uses deterministic rules for supported intents, then asks the configured Groq model for structured JSON classification when the rules cannot classify the request. The router accepts only an allowlisted agent/task pair and validates parameters before orchestration. Missing credentials, invalid JSON, unsupported intent and provider errors fall back to LifeBot; the model cannot select arbitrary code or database operations.

Chat can route potential donor searches, the signed-in user's request status, admin demand forecasts, and an uploaded document when its ID is supplied and the caller has access. It also collects blood group, city, units and hospital for request creation, summarizes the draft, and waits for an explicit “yes” before creating it. Request cancellation likewise requires confirmation and owner or authorized hospital/admin access. With MongoDB, drafts expire after 15 minutes and survive server restarts; demo JSON fallback keeps drafts only in process memory. Blood bank discovery, published camps, donation guidelines and the signed-in donor's history use LifeBot's authorized context tools. Donor searches return aggregate counts and approximate distances, not donor identities or exact coordinates. Forecast requests for supported cities filter the recorded history by region.

`server/src/agents/toolRegistry.js` declares the allowlisted backend tools and validates their arguments before invocation. The orchestrator records running and final states, status, duration, bounded output summaries and failure text. Existing API routes and backend functions continue to own role, request and document authorization. Arbitrary notifications and donor availability changes are not chat actions. Chat reports a request as created only after the authorized tool completes.

### Optional service setup

Run the Python service from `server/ai_service` after installing `requirements.txt` into a Python 3.10+ environment:

```sh
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Set `BLOOD_PREDICTION_URL=http://127.0.0.1:8000` in `server/.env`. Python, FastAPI and scikit-learn are not bundled with Node. If this service is absent, the admin prediction page reports that it is unconfigured.

`npm run dev` does not start the Python service. If **AI Predictions** returns 503 locally, start FastAPI in a separate terminal from `server/ai_service` (activate the project's `.venv` first if present), then verify `http://127.0.0.1:8000/health`. Keep `BLOOD_PREDICTION_URL` pointed at that reachable address. Forecast generation also requires enough valid historical observations; the API reports insufficient history instead of inventing a forecast.

For document uploads, set `DOCUMENT_ENCRYPTION_KEY` to a randomly generated 32-byte key represented by 64 hex characters, and install Tesseract OCR. Keep the key outside source control and back it up securely; losing it makes encrypted uploads and extracted field records unreadable. The review screen is available to admins and the request's authorized hospital. Image files are not served publicly; extracted fields are decrypted only for authorized review.

Admins can open **Agent monitoring** for recorded execution counts, running status and recent history, and **Document review** for pending extraction reports. **AI predictions** calls the Python model on demand. The MongoDB models include agent executions/configuration/audit, prediction records and document extraction records. The JSON demo fallback can demonstrate orchestration and tasks but does not provide MongoDB durability across process restarts for all new records.

The backend loads `server/.env` by its source-relative path, whether started from the repository root or `server/`. Set `CORS_ORIGINS` to comma-separated deployed frontend origins. Outside demo mode, startup requires a non-default JWT secret of at least 32 characters. The checked-in `.env.example` contains placeholders only; the local `server/.env` is ignored by Git. Rotate any previously exposed Groq key and JWT secret before deployment.

Agent tests and the frontend build run with `npm test` and `npm run build`. Run Python forecast tests from `server/ai_service` after installing its requirements with `python -m pip install -r requirements.txt` and `python -m unittest test_main.py`. The AI service has separate Python dependencies. Configure actual credentials/services before treating integrations as live.

### Local request matching troubleshooting

The donor feed contains requests that have been verified and matched to that donor. Matching also requires an eligible approximate location explicitly shared by the donor, in addition to blood-group compatibility, availability, consent, distance and existing cooldown rules. A donor with no consented coordinates will not appear in an otherwise verified request's match list. Set an approximate public-place location through the donor's profile and grant the location consent there; do not enter another person's exact/private address. This is an explicit user action and must not be inferred from the donor's city.

### Phase 2 verification snapshot

On 2026-12-16, the Node suite passed (31/31), Python forecast tests passed (3/3), and the production client build passed (2,137 Vite modules transformed). An isolated MongoDB-backed API check verified confirmed chat request creation/cancellation, replay protection within the running process, donor aggregate search, role rejection, geo endpoints, and monitoring records; its dedicated database was dropped afterward. Node-to-FastAPI behavior was checked for missing historical data, which correctly returned `insufficient_data`. A test image was encrypted on upload, but OCR was unavailable because Tesseract was not installed.

This is a historical Phase 2 snapshot. Later verification and fixes are recorded in the Phase 3 and Phase 4 sections below and in [REQUIREMENTS_AUDIT.md](REQUIREMENTS_AUDIT.md).

### Phase 3 verification snapshot

Mongo-backed per-user request drafts and action results now survive restarts when MongoDB is connected. TTL expiry and compare-and-set confirmation prevent stale or concurrent confirmations from creating duplicate requests. This was exercised against isolated disposable MongoDB test databases, which were dropped afterward.

Live Groq requests succeeded with the locally configured model for structured classification, LifeBot answers and a multi-turn follow-up. Mocked checks covered invalid structured output, provider errors, rate limits, timeouts and missing-key fallback; they did not force a real provider rate limit or timeout. The Groq key remains backend-only and is never logged by the test path.

Browser verification rendered Leaflet and loaded 9/9 visible OSM tiles with attribution. Donor group/radius filters and institution markers were exercised with synthetic demo data. Browser location returned the unavailable-location fallback; the specific permission-denied case and PIN/Nominatim lookup were not verified. The Nominatim User-Agent still needs a real contact before using its public service.

The Node-to-FastAPI route produced a forecast from seven months of synthetic test history, returned `insufficient_data` for an empty region, rejected invalid periods, denied a non-admin, and reported service unavailability when FastAPI was stopped. This does not validate model quality on production records. Tesseract 5.4.0 is installed locally and a generated image passed encrypted upload, OCR extraction, mismatch detection and human review. Configure a durable `DOCUMENT_ENCRYPTION_KEY` before storing documents; the integration test key was ephemeral.

Notification events now have a stable Mongo deduplication key, and provider POSTs are not automatically retried after ambiguous failures to reduce duplicate sends. SMTP/Twilio/FCM remain unconfigured; provider `accepted` is not proof of recipient delivery. At-most-once application dispatch can leave a channel unsent if the process crashes after recording the event, so delivery monitoring and operator follow-up remain necessary.

Final suites: Node **38/38**, Python **3/3**; production build passed. A disposable Mongo test confirmed CAS confirmation, unique action IDs and unique notification dedupe keys. SMTP, Twilio and FCM credentials are absent, so no real notifications were sent and external delivery is unverified. See [REQUIREMENTS_AUDIT.md](REQUIREMENTS_AUDIT.md) for deployment blockers and the complete Phase 3 evidence.

## Final architecture and execution flow

```mermaid
flowchart LR
  U[Authenticated user] --> API[Express API and JWT / role checks]
  API --> IR[Deterministic intent rules]
  IR -->|Unclassified request| G[Groq structured intent]
  G --> IV[Intent allowlist and validation]
  IR --> IV
  IV --> O[Agent orchestrator]
  O --> TR[Typed tool registry / per-agent permissions]
  TR --> DM[Smart Donor Matching]
  TR --> EC[Emergency Coordination]
  TR --> BP[Blood Demand Prediction]
  TR --> LB[LifeBot Assistant]
  TR --> DI[Document Intelligence]
  DM --> DB[(MongoDB: users / requests)]
  EC --> DB
  BP --> PY[FastAPI + scikit-learn]
  BP --> DB
  LB --> GROQ[Groq chat completion]
  LB --> DB
  DI --> ENC[Encrypted private document volume]
  DI --> OCR[Tesseract OCR]
  O --> LOG[Mongo execution and audit records]
  EC --> N[In-app / optional email, SMS, FCM]
  U --> MAP[Leaflet + OSM tiles]
  MAP --> NOM[Nominatim city / PIN lookup]
```

The orchestrator accepts only registered agent/task pairs, validates inputs and tool arguments, bounds execution time, checks output shape, and records success or failure. Existing route authorization remains authoritative. Groq is used for structured classification when deterministic rules cannot classify a message and for LifeBot answers; it does not decide request verification, matching eligibility, urgency, or document authenticity. Tool data access receives the verified user's identity and is scoped by role and ownership. MongoDB holds conversations, action replay identifiers, business records and agent execution history when connected. The five agents and their limits are:

| Agent | Backend connection | Permission boundary / result |
|---|---|---|
| Smart Donor Matching | Existing geospatial donor service and matching reference | Searches opted-in, available, active donors; potential leads only, with approximate distance; no clinical clearance. |
| Emergency Coordination | Existing verified-request escalation worker, request tools, and notification service | Create/cancel require confirmation and owner or authorized role; only verified requests escalate. |
| Blood Demand Prediction | Node agent → FastAPI → scikit-learn, with verified historical requests from MongoDB | Admin-only route; insufficient history yields no forecast; output is validated before persistence. |
| LifeBot AI Assistant | Groq completion plus allowlisted directory, camps, guidelines, own status/history context | Context is restricted to the authenticated user; deterministic safe fallback is used on provider errors. |
| Document Intelligence and Verification | Authorization-scoped encrypted file lookup → AES-256-GCM decrypt → local Tesseract → extraction record | Only permitted patient/admin/request hospital access; every OCR result remains pending human review. OCR does not authenticate a document. |

### Agent outputs, persistence and screens

| Agent | Output and persistence | API and existing screen | Who can see it |
|---|---|---|---|
| Smart Donor Matching | Request stores each potential match's private donor ID, response state, approximate distance and escalation stage. `AgentExecution` stores a bounded count/nearest-distance summary without donor identity. | Verification triggers matching; `GET /api/requests` feeds **My requests**, **Manage requests**, and the donor **Emergency requests** feed. Admin **Emergency requests** shows anonymized match and response counts. | Request owner, responsible hospital and admin see aggregate match details. A matched donor sees only their own request and response controls. |
| Emergency Coordination | Current status, stage, stage history, notifications and donor responses are stored with the request; the execution record stores status and stage summary or failure. | Verification and the escalation worker run this agent. `GET /api/requests` powers patient tracking; `GET /api/admin/emergencies` powers admin **Emergency requests**. | Request owner and responsible hospital see their request's coordination history; donors see only their matched request and own response; admins see the operations view. |
| Blood Demand Prediction | Successful forecasts are stored as `PredictionRecord` rows; execution records include model/status and row count. The API returns evaluation information for the current run. | `POST /api/admin/agents/predict` runs the agent; `GET /api/admin/predictions` returns saved forecasts. Both appear in admin **AI predictions**. | Admin only. The API returns `insufficient_data` without making a forecast when history is inadequate. |
| LifeBot | Chat reply is returned to the signed-in browser and shown in the conversation. Execution history retains only the reply source/model and length, not the prompt or response text. | `POST /api/chat` powers the existing **LifeBot** chat. | Any authenticated user can see their own conversation response; admin monitoring exposes only sanitized run metadata. |
| Document Intelligence | Extracted fields are encrypted at rest in `DocumentExtraction`; issue list, confidence, and human review status are persisted. Execution summary includes counts only; errors are recorded separately. | `POST /api/admin/documents/:id/extract` runs OCR; `GET /api/admin/documents/pending` returns recent scoped records to **Document review**. | Admins and the hospital authorized for the request. The screen displays OCR fields, inconsistencies, pending/reviewed/rejected status and reviewer time. OCR is not proof of authenticity. |

The admin **Agent monitoring** page reads `GET /api/admin/agents/summary` and `GET /api/admin/agent-executions`. Its table shows agent, task, start time, execution status, duration, a bounded output summary, and error details. Failed or timed-out records have no success summary; raw chat text, user IDs, donor identifiers and OCR fields are excluded. The dashboard is admin-only. The summary cards and chart are computed from the latest 1,000 execution records overall; the period selector filters the detailed table.

### Local development: Windows PowerShell

Install Node.js 20+, Python 3.10+, and (for durable workflows) MongoDB or an authenticated development cluster. From the repository root:

```powershell
npm install
npm --prefix server install
npm --prefix client install
if (-not (Test-Path server/.env)) { Copy-Item .env.example server/.env }
```

Edit `server/.env` for local use. Keep `DEMO_MODE=true` for the seeded accounts. `MONGODB_URI` can point to local development MongoDB; if MongoDB is not running, the server uses its local demo JSON fallback, which is not durable for all agent/conversation data. Start the API and Vite client in separate terminals:

```powershell
npm run dev:server
npm run dev:client
```

Open [http://localhost:5173](http://localhost:5173). Run tests/build with `npm test` and `npm run build`. For forecasting, in a separate terminal:

```powershell
Set-Location server/ai_service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Set `BLOOD_PREDICTION_URL=http://127.0.0.1:8000` in `server/.env`. For OCR, install Tesseract for the operating system and set `TESSERACT_PATH`. Before accepting documents, generate a fresh random 32-byte `DOCUMENT_ENCRYPTION_KEY` encoded as 64 hex characters; keep it in a secret manager or ignored local `.env`, back it up securely, and keep the private documents directory on private storage. Never commit `.env`, credentials, private documents, or generated keys.

### Environment variable reference

All server environment variable names used by source are present in `.env.example`. In deployment, supply secrets using the host's secret manager and non-secret settings using deployment configuration; do not bake secrets into the client bundle or container image.

| Variables | Purpose / production requirement |
|---|---|
| `PORT` | Express listen port (default 4000). |
| `DEMO_MODE`, `DEMO_PASSWORD` | Keep demo mode false in production; demo accounts are disabled there. |
| `JWT_SECRET` | Unique high-entropy secret, 32+ characters; never use template or previously exposed values. |
| `MONGODB_URI` | Authenticated MongoDB URI with TLS (`mongodb+srv` or explicit `tls=true`); not loopback in production. |
| `CORS_ORIGINS` | Comma-separated exact HTTPS frontend origins; required in production. |
| `API_RATE_LIMIT_PER_MIN` | Global per-process API request limit; login and chat also have route-specific limits. Use a shared rate-limit store before multi-instance scaling. |
| `GROQ_API_KEY`, `GROQ_MODEL` | Backend-only Groq credentials and model name. Rotate keys through Groq if exposed. |
| `GEO_RADIUS_OPTIONS_KM`, `LIFELINK_GEOCODER_USER_AGENT` | Allowed discovery radiuses and identifying Nominatim app/contact; public service use is subject to its current policy. |
| `ESCALATION_RADII_KM`, `ESCALATION_INTERVALS_SECONDS`, `ESCALATION_POLL_MS`, `ESCALATION_LOCK_MS`, `ESCALATION_ACCEPTANCE_TARGET`, `ESCALATION_RETRY_SECONDS` | Persistent emergency escalation schedule and lease/acceptance behavior. |
| `FCM_SERVICE_ACCOUNT_JSON` | Firebase service-account JSON for FCM HTTP v1; store as a secret and register device tokens. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Authenticated SMTP sender. Use a provider sandbox/test recipient until delivery verification is authorized. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Twilio account credentials and verified sender/number. |
| `AGENT_TIMEOUT_MS` | Maximum orchestrator execution duration. |
| `BLOOD_PREDICTION_URL` | Private/restricted FastAPI service URL reachable from the Node service. |
| `DOCUMENT_ENCRYPTION_KEY`, `TESSERACT_PATH`, `TESSERACT_LANG`, `LIFELINK_PRIVATE_DOCUMENTS_DIR` | Stable backed-up 32-byte AES key, Tesseract binary/language, and private encrypted-document volume. |

### Notification setup and status

In-app notifications require no provider credentials. To enable optional channels, configure SMTP's six `SMTP_*` variables and verified sender, Twilio's three `TWILIO_*` variables and sender, or a Firebase service account in `FCM_SERVICE_ACCOUNT_JSON`; users also need their own email/phone preferences or a device token registered through the authenticated endpoint. Test only with provider sandboxes and explicitly approved test recipients. A channel status of `accepted` means the provider accepted the API request, not confirmed delivery. The application suppresses duplicate event dispatch and does not automatically retry ambiguous external POSTs. Configure provider callbacks/delivery monitoring and an operator retry process before relying on external delivery. The documented test commands do not send real notifications.

### Production deployment checklist

1. Provision MongoDB with authentication, TLS, restricted network access, backups and restore testing. Use a dedicated database user with least-privilege access.
2. Provision Node.js 20+, Python 3.10+, FastAPI dependencies, Tesseract, and private persistent document storage. Place Node and Python services on a private network; expose the frontend and API through an HTTPS reverse proxy.
3. Set `DEMO_MODE=false`, `JWT_SECRET`, authenticated TLS `MONGODB_URI`, and exact HTTPS `CORS_ORIGINS`. Startup rejects missing/weak JWT, invalid production CORS, loopback/unauthenticated MongoDB, or MongoDB without TLS.
4. Store Groq, notification-provider and document-encryption secrets in the deployment secret manager. Keep a recoverable, access-controlled backup of the document encryption key; losing it makes stored documents unreadable. Rotate credentials without reusing any exposed values.
5. Configure rate limiting with a shared store before running multiple API replicas. Add monitoring for MongoDB, FastAPI, Groq and notification-provider health, and test rollback and restore procedures.
6. Set a valid descriptive geocoder user agent with a real project contact before enabling public Nominatim; use a compliant paid or self-hosted geocoder for production scale. Keep OSM attribution visible and follow current tile/geocoder terms.
7. Verify provider delivery using sandbox/test recipients, review OCR manually, and validate forecasting quality on reviewed historical records before enabling operational decisions.

The current local configuration is development/demo only. Phase 4 findings, tested configuration posture, test counts and outstanding external checks are recorded in [REQUIREMENTS_AUDIT.md](REQUIREMENTS_AUDIT.md). Do not treat this project as production-ready while required credentials, provider delivery, geocoder identity, deployment topology, and operational controls remain unverified.
