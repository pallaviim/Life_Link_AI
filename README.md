# LifeLink

LifeLink is a full-stack demo for blood donation coordination. It includes role-based sign-in, emergency request submission and verification, MongoDB persistence, potential donor matching, donor responses, interactive Leaflet/OpenStreetMap discovery, inventory management, in-app notifications, an assistant, and demo demand analytics.

## Run locally

Requirements: Node.js 20+ and npm.

```sh
npm install
npm --prefix server install
npm --prefix client install
copy .env.example server/.env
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

## Emergency escalation and notifications

After an authorized verifier approves a request, LifeLink searches opted-in, available donors through 5, 10, 25 and 50 km stages. The default wait intervals are 300, 300, 600 and 900 seconds; configure `ESCALATION_RADII_KM`, `ESCALATION_INTERVALS_SECONDS`, `ESCALATION_POLL_MS`, `ESCALATION_LOCK_MS`, `ESCALATION_ACCEPTANCE_TARGET`, and `ESCALATION_RETRY_SECONDS` in `server/.env`. MongoDB stores due times, stage history, notifications and responses so the worker can resume after a restart. The JSON demo fallback also runs the stages in-process.

In-app and Socket.IO notifications work without provider credentials. Optional FCM HTTP v1 uses `FCM_SERVICE_ACCOUNT_JSON` plus a registered device token (`POST /api/notifications/device-token`); email uses the `SMTP_*` settings; SMS uses Twilio credentials in `TWILIO_*`. Users must opt into email/SMS preferences. Delivery receipts are stored when the provider returns success; SMS acceptance is not a carrier delivery receipt.

Donor acceptance pauses escalation at the configured coordination target. It is not proof of donation, collection or transfusion readiness. Stage 5 alerts verified nearby institutions and includes recorded, unconfirmed inventory for blood banks; contact the institution to confirm availability. Patients can follow stage counts and timeline updates in **My requests**; administrators can monitor active requests in **Emergency requests**.

## Try the main workflow

1. Sign in as `patient@lifelink.demo`, create a request, and note its request ID.
2. Sign in as `admin@lifelink.demo`, open **Verification center**, and verify the request. Potential matches are generated using donor opt-in, availability, a 90-day demo donation interval, blood group reference, and approximate demo distance.
3. Sign in as a compatible donor account, open **Emergency requests**, and accept or decline the request.
4. Return to the patient to review the updated status. A hospital or admin may mark it fulfilled.
5. Sign in as a blood bank to add inventory; review sample analytics as admin, hospital, or blood bank.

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

LifeLink presents donor results as potential contact leads, not as medically eligible donors or guaranteed compatible blood. The current ABO/Rh red-cell reference is a preliminary screen only; actual transfusion decisions require blood-bank testing, antibody screening and crossmatching by qualified professionals. Self-reported data and a 90-day app cooldown are not medical clearance. The demo uses synthetic names and records. Demo coordinates and inventory are illustrative; shortage heatmap deliberately shows insufficient data. OSM tiles and geocoding require internet access. Email verification, password reset, FCM push registration in the browser, OCR and trained (ML) forecasting remain incomplete; analytics forecasts are a 90-day moving-average baseline over recorded requests.

Do not use this demo for real patient care or store real medical documents or data in it.
