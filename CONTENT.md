# CONTENT.md — EnergiaHub Build Specification

> **Community Renewable Energy Awareness and Management Portal** (SDG 7, 11, 13)
> This file is the single source of truth. Read it fully, then build **step by step, in the exact order written**.

---

## 0. HOW YOU (THE AI IDE) MUST WORK — READ FIRST

1. **Build order is fixed:** `Phase 0 (Foundation)` → `Phase 1: MODULE 2 (Solar Calculator)` → `Phase 2: MODULE 1 (Energy Dashboard)`. The former community map module has been retired and must not be recreated.
2. **Modules 4, 5, 6, 7 are OUT OF SCOPE right now.** Do not create their pages, tables, routes or stubs beyond what Phase 0 explicitly says (disabled nav links only).
3. **Hard stop gates.** At the end of every phase there is a `🛑 GATE`. When you reach it you must:
   - run every automated check listed,
   - print the manual test checklist for the human,
   - update `PROGRESS.md`,
   - **STOP and wait.** Continue only when the human types exactly `MODULE X APPROVED` (or `FOUNDATION APPROVED` for Phase 0).
4. **One step at a time.** Finish a step, run its "Verify" command, fix failures, then move on. Never batch the whole project into one go.
5. **No placeholders.** No `TODO`, no `// implement later`, no fake data hard-coded into UI, no lorem ipsum. Every button must work. Every form must validate and show errors.
6. **Never silently change** the stack, folder structure, API paths, table names, or formulas in this file. If something is impossible or broken (e.g., a package version conflict), pick the smallest fix, and write it in `PROGRESS.md` under `## Deviations`.
7. **After each step**: run `npm run lint` and `npx tsc --noEmit` in the folder you touched. Zero errors before proceeding.
8. **Keep secrets out of git.** Only `.env.example` is committed.
9. **Explain briefly** what you did after each step (3–5 lines), then continue.
10. If a requirement is ambiguous, choose the simplest reasonable option, record it in `PROGRESS.md`, and continue. Don't ask more than necessary.

---

## 1. PROJECT BRIEF

**EnergiaHub** helps families **SEE** their electricity use, **ACT** with rooftop solar, and act **TOGETHER** as a community.

| # | Module | Build phase |
|---|--------|-------------|
| 2 | Solar Rooftop Potential Calculator | **Phase 1 (first)** |
| 1 | Personal Energy Dashboard (OCR + gamified) | **Phase 2 (second)** |
| 3 | Retired community map | Removed |
| 4 | Crowdsourced Outage Map | later — NOT NOW |
| 5 | Awareness Engine | later — NOT NOW |
| 6 | Marketplace & Group-Buy | later — NOT NOW |
| 7 | Admin & Analytics Panel | later — NOT NOW |

**Constraint:** total cost ₹0. Use only free tiers / free tools / open data.

---

## 2. TECH STACK (LOCKED)

| Layer | Choice |
|---|---|
| Runtime | Node.js 20 LTS |
| Frontend | Next.js 14 (App Router) + React 18 + TypeScript + Tailwind CSS 3 |
| Charts | Recharts |
| Maps | Leaflet 1.9 + `react-leaflet` 4.x + OpenStreetMap tiles; **Esri World Imagery** tiles for free satellite view |
| Geometry | `@turf/area`, `@turf/helpers` (geodesic polygon area) |
| OCR | Gemini API via the authenticated server route + `react-image-crop`; cropped images require explicit consent and are not retained |
| Backend | Node.js + Express 4 + TypeScript (CommonJS output), `tsx` for dev |
| Validation | `zod` |
| ORM / DB | Prisma 5 + SQLite |
| Auth | `bcryptjs` + `jsonwebtoken` (JWT sent as `Authorization: Bearer`) |
| Security | `helmet`, `cors`, `express-rate-limit` |
| Sun-hours data | **NASA POWER API** (free, no key) with fallback constant |
| Geocoding | Nominatim (OpenStreetMap) proxied through our server |
| Tests | Vitest (server unit + API tests via `supertest`) |
| Dev DB | Local SQLite file; no database server or Docker required |

> Why NASA POWER? It gives long-term average daily solar radiation (kWh/m²/day), which equals **peak sun-hours**.

---

## 3. REPOSITORY STRUCTURE (LOCKED)

```
energiahub/
├─ CONTENT.md                 (this file, copied in)
├─ PROGRESS.md                (you maintain this)
├─ README.md
├─ .gitignore
├─ client/                    (Next.js)
│  ├─ src/
│  │  ├─ app/
│  │  │  ├─ layout.tsx
│  │  │  ├─ page.tsx                     (landing)
│  │  │  ├─ login/page.tsx
│  │  │  ├─ register/page.tsx
│  │  │  ├─ solar/page.tsx               (Module 2)
│  │  │  ├─ dashboard/page.tsx           (Module 1)
│  │  │  ├─ leaderboard/page.tsx         (Module 1)
│  │  ├─ components/
│  │  │  ├─ ui/                          (Button, Card, Input, Select, Spinner, Toast, StatCard, Modal)
│  │  │  ├─ layout/                      (Navbar, Footer, AuthGuard)
│  │  │  ├─ solar/                       (Module 2 components)
│  │  │  ├─ dashboard/                   (Module 1 components)
│  │  ├─ lib/ (api.ts, auth.tsx, format.ts)
│  │  └─ types/
│  ├─ .env.local.example
│  └─ package.json
└─ server/
   ├─ prisma/ (schema.prisma, seed.ts)
   ├─ src/
   │  ├─ index.ts                         (starts server)
   │  ├─ app.ts                           (builds express app — exported for tests)
   │  ├─ config/ (env.ts, constants.ts)
   │  ├─ middleware/ (auth.ts, error.ts, validate.ts)
   │  ├─ routes/ (auth.ts, config.ts, geo.ts, solar.ts, readings.ts, dashboard.ts, leaderboard.ts)
   │  ├─ services/ (sunHours.ts, geocode.ts, gamification.ts)
   │  ├─ lib/ (solarCalc.ts, usage.ts, tariff.ts, prisma.ts, httpError.ts)
   │  └─ tests/
   ├─ .env.example
   └─ package.json
```

Only create the files each phase asks for, when that phase arrives.

---

## 4. GLOBAL CONVENTIONS

### 4.1 API response envelope (every endpoint)
```json
// success
{ "success": true, "data": { } }
// failure
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Human readable", "details": [] } }
```
Error codes: `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `RATE_LIMITED` (429), `UPSTREAM_ERROR` (502), `INTERNAL` (500).
A central `error.ts` middleware must convert `ZodError` and a custom `HttpError` into this shape. Never leak stack traces.

### 4.2 Environment variables

`server/.env.example`
```
PORT=4000
NODE_ENV=development
DATABASE_URL="file:./dev.db"
JWT_SECRET="change-me-to-a-long-random-string"
JWT_EXPIRES_IN="7d"
CLIENT_ORIGIN="http://localhost:3000"
GOOGLE_MAPS_API_KEY=""
NOMINATIM_USER_AGENT="EnergiaHub/1.0 (mini-project; contact: your-email@example.com)"
```
`client/.env.local.example`
```
NEXT_PUBLIC_API_URL=http://localhost:4000
```
`server/src/config/env.ts` must parse env with zod and crash at startup with a clear message when a required variable is missing/invalid. `GOOGLE_MAPS_API_KEY` is optional.

### 4.3 Constants (`server/src/config/constants.ts`) — single place for every tunable number
```ts
export const CONSTANTS = {
  // Solar sizing
  AREA_PER_KW_M2: 10,            // gross roof area needed per 1 kW of panels
  USABLE_ROOF_FRACTION: 0.70,    // after obstructions, tanks, setbacks, shading
  PERFORMANCE_RATIO: 0.75,       // system losses (heat, dust, inverter, wiring)
  DEFAULT_PEAK_SUN_HOURS: 5.0,   // fallback if NASA POWER fails
  MIN_PEAK_SUN_HOURS: 2.0,
  MAX_PEAK_SUN_HOURS: 7.5,
  DAYS_PER_MONTH: 30,
  PANEL_DEGRADATION_PER_YEAR: 0.005,
  PROJECTION_YEARS: 25,

  // Money (INR) — editable defaults, shown to the user as assumptions
  COST_PER_KW_INR: 55000,
  DEFAULT_TARIFF_INR_PER_KWH: 7,
  SUBSIDY_ENABLED: true,         // residential rooftop subsidy model (see solarCalc). Verify current scheme values before the final demo.
  SUBSIDY_FIRST_2KW_INR_PER_KW: 30000,
  SUBSIDY_3RD_KW_INR: 18000,
  SUBSIDY_MAX_INR: 78000,

  // Environment
  GRID_EMISSION_FACTOR_KG_PER_KWH: 0.82,
  CO2_PER_TREE_KG_PER_YEAR: 21,
  AVG_HOME_KWH_PER_DAY: 8,       // used for "homes powered" in Module 3

  // Slab tariff used by Module 1 (ILLUSTRATIVE — edit to the local DISCOM tariff)
  TARIFF_SLABS: [
    { upToKwh: 100, ratePerKwh: 4.0 },
    { upToKwh: 200, ratePerKwh: 5.5 },
    { upToKwh: null, ratePerKwh: 7.0 }   // null = unlimited
  ],
  FIXED_CHARGE_INR: 0,

  // Gamification (Module 1)
  POINTS: { READING: 10, SAVER_BONUS: 20, SOLAR_ASSESSMENT: 15, STREAK_4: 50 },
};
```
`GET /api/config/public` returns the non-secret subset (`GRID_EMISSION_FACTOR_KG_PER_KWH`, `DEFAULT_TARIFF_INR_PER_KWH`, `COST_PER_KW_INR`, `CO2_PER_TREE_KG_PER_YEAR`, `PERFORMANCE_RATIO`, `AREA_PER_KW_M2`, `USABLE_ROOF_FRACTION`, `TARIFF_SLABS`) so the client never duplicates numbers.

### 4.4 Design system (Tailwind)
- Palette: primary `emerald-600` (hover `emerald-700`), accent `amber-400` (sun), background `slate-50`, text `slate-900`, cards white with `rounded-2xl shadow-sm border border-slate-200`.
- Font: Inter via `next/font/google`.
- Mobile-first, responsive down to 360px. Every page has loading, empty, and error states.
- Currency via `Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:0 })`. Energy shown as `1,240 kWh`. CO₂ as `kg` (switch to tonnes ≥ 1000).
- Accessible: labels on inputs, buttons have text/aria-label, color is never the only signal.

### 4.5 Known gotchas you MUST handle (these break most Leaflet/Next projects)
1. Leaflet touches `window`. Every component importing `leaflet`/`react-leaflet` must be loaded with `next/dynamic(() => import(...), { ssr: false })`.
2. Import `leaflet/dist/leaflet.css` once, in the map component file or `layout.tsx`.
3. Default marker icons break in bundlers. Fix with `L.Icon.Default.mergeOptions({ iconRetinaUrl, iconUrl, shadowUrl })` using the `leaflet/dist/images/*` imports, or use `L.divIcon`/`CircleMarker` (preferred).
4. The map container needs an explicit height (e.g. `h-[500px]`), else it is invisible.
5. Use **react-leaflet v4** with **React 18**. Do not upgrade to react-leaflet v5 / React 19.
6. Gemini image analysis: send only the user-approved cropped meter image to the server; never expose the Gemini API key in the browser.
7. Nominatim policy: max 1 request/second, descriptive `User-Agent`, cache results. That is why geocoding goes via our server.
8. Express + Prisma: use one shared `PrismaClient` instance (`lib/prisma.ts`).
9. Windows paths/line endings: add `.gitattributes` with `* text=auto`.

---

# PHASE 0 — FOUNDATION

Goal: running client + server + database + auth + layout shell. No module logic yet.

### Step 0.1 — Scaffold
- Create the repo structure from §3 (only Phase 0 files).
- Local SQLite database files configured by `DATABASE_URL`; no separate database service is required.
- Server: `npm init`, install `express cors helmet express-rate-limit zod bcryptjs jsonwebtoken dotenv @prisma/client`; dev: `typescript tsx prisma vitest supertest @types/node @types/express @types/cors @types/bcryptjs @types/jsonwebtoken @types/supertest eslint`.
- Client: `npx create-next-app@14` with TypeScript, Tailwind, ESLint, App Router, `src/` dir, no Turbopack. Install `recharts`.
- Server scripts: `dev` (`tsx watch src/index.ts`), `build` (`tsc`), `start`, `test` (`vitest run`), `lint`, `db:migrate` (`prisma migrate dev`), `db:seed` (`tsx prisma/seed.ts`), `db:studio`.
- Add `.gitignore` (node_modules, .env, .next, dist) and `.gitattributes`.

**Verify:** `docker compose up -d` then `npm run dev` in both folders starts without errors.

### Step 0.2 — Server core
- `config/env.ts`, `config/constants.ts` (copy from §4.3), `lib/prisma.ts`, `lib/httpError.ts`, `middleware/error.ts`, `middleware/validate.ts` (generic zod body/query validator), `middleware/auth.ts` (`requireAuth`, `optionalAuth`, `requireRole('ADMIN')`).
- `app.ts`: helmet, cors (origin = `CLIENT_ORIGIN`), `express.json({ limit: '1mb' })`, global rate limit 300 req / 15 min, mount routes under `/api`, 404 handler, error handler.
- `GET /api/health` → `{ status: 'ok', time }`.
- `GET /api/config/public` (see §4.3).

### Step 0.3 — Database (Phase 0 schema)
`server/prisma/schema.prisma`:
```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "sqlite"  url = env("DATABASE_URL") }

enum Role { USER ADMIN }

model User {
  id            String   @id @default(cuid())
  email         String   @unique
  name          String
  passwordHash  String
  role          Role     @default(USER)
  city          String   @default("Bengaluru")
  ward          String?
  householdSize Int      @default(3)
  points        Int      @default(0)
  createdAt     DateTime @default(now())
}
```
Run the first migration named `init`.

### Step 0.4 — Auth API
- `POST /api/auth/register` body `{ name, email, password (min 8), city?, ward?, householdSize? }` → creates user, returns `{ token, user }`.
- `POST /api/auth/login` body `{ email, password }` → `{ token, user }`. Same error message for wrong email or password.
- `GET /api/auth/me` (auth) → `{ user }`.
- `PATCH /api/auth/me` (auth) → update `name, city, ward, householdSize`.
- Never return `passwordHash`. Emails lowercased. Stricter rate limit on login/register (20 / 15 min).

### Step 0.5 — Client shell
- `lib/api.ts`: typed `fetch` wrapper that adds the bearer token, unwraps the envelope, throws an `ApiError` with `message`.
- `lib/auth.tsx`: React context (`user`, `token`, `login`, `logout`, `loading`), token in `localStorage`, loads `/auth/me` on start.
- Components: `Navbar` (logo "EnergiaHub", links: **Dashboard, Solar Calculator, Leaderboard**, plus **Outage Map, Learn, Marketplace, Admin** rendered as disabled with a "Soon" chip; login/logout; mobile hamburger), `Footer` (SDG 7, 11, 13 badges), `AuthGuard`, and `ui/*` primitives (`Button`, `Card`, `Input`, `Select`, `Spinner`, `StatCard`, `Toast`).
- Pages: landing (`/`) with hero "**SEE · ACT · TOGETHER**" and three cards linking to modules; `/login`; `/register` (fields incl. ward and household size).
- Landing page links to Module pages that don't exist yet are shown only when that phase is complete — for now link only to `/solar`.

### Step 0.6 — Seed script skeleton
`prisma/seed.ts` with a `main()` that creates: admin `admin@energiahub.test / Admin@123` and demo user `demo@energiahub.test / Demo@1234` (ward "Ward 12", household 4). Idempotent (upsert). Later phases will add functions to this file.

### 🛑 GATE 0 — FOUNDATION
**Automated:** `server: npm run lint && npx tsc --noEmit && npm test` (write tests: health endpoint, register→login→me flow, duplicate email = 409, bad password = 401, validation error shape). `client: npm run lint && npm run build`.
**Manual checklist for the human:**
- [ ] `docker compose up -d`, `npm run db:migrate`, `npm run db:seed` all succeed
- [ ] http://localhost:4000/api/health returns ok
- [ ] Register a new account in the browser, log out, log in again
- [ ] Refreshing the page keeps me logged in
- [ ] Navbar looks right on a 375px-wide window
- [ ] Wrong password shows a friendly error

Update `PROGRESS.md`, then **STOP** and wait for `FOUNDATION APPROVED`.

---

# PHASE 1 — MODULE 2: SOLAR ROOFTOP POTENTIAL CALCULATOR

**User story:** I drop a pin on my house (or type an address), see satellite imagery, click the corners of my roof, and instantly get capacity, cost, monthly savings, and payback period. Works **without login**; logged-in users can save assessments.

### Step 2.1 — Database
Add to `schema.prisma`, then migrate as `module2_solar`:
```prisma
model SolarAssessment {
  id                    String   @id @default(cuid())
  userId                String?
  user                  User?    @relation(fields: [userId], references: [id], onDelete: SetNull)
  label                 String?
  lat                   Float
  lng                   Float
  address               String?
  roofAreaM2            Float
  polygon               Json?          // [[lat,lng],...]
  peakSunHours          Float
  sunHoursSource        String         // "NASA_POWER" | "FALLBACK"
  usableAreaM2          Float
  maxCapacityKw         Float
  recommendedCapacityKw Float
  grossCostInr          Float
  subsidyInr            Float
  netCostInr            Float
  dailyGenerationKwh    Float
  monthlyGenerationKwh  Float
  monthlySavingsInr     Float
  annualSavingsInr      Float
  paybackYears          Float
  co2AvoidedKgPerYear   Float
  inputs                Json           // the exact request used (tariff, consumption...)
  createdAt             DateTime @default(now())
  @@index([userId, createdAt])
}
```
Add `solarAssessments SolarAssessment[]` to `User`.

### Step 2.2 — Pure calculation library (the heart — write this first, test it hard)
`server/src/lib/solarCalc.ts` exports pure functions (no I/O):

```
calcSubsidy(kw): number
  if !SUBSIDY_ENABLED or kw <= 0 → 0
  s = min(kw,2) * SUBSIDY_FIRST_2KW_INR_PER_KW
      + (max(0, min(kw,3) - 2)) * SUBSIDY_3RD_KW_INR
  return min(s, SUBSIDY_MAX_INR)

estimateSolar({
  roofAreaM2, peakSunHours,
  monthlyConsumptionKwh?,        // optional
  tariffInrPerKwh? = DEFAULT_TARIFF,
  costPerKwInr? = COST_PER_KW_INR,
  performanceRatio? = PERFORMANCE_RATIO,
  usableFraction? = USABLE_ROOF_FRACTION,
  subsidyEnabled? = SUBSIDY_ENABLED
}) → {
  usableAreaM2        = roofAreaM2 * usableFraction
  maxCapacityKw       = usableAreaM2 / AREA_PER_KW_M2
  kwhPerKwPerMonth    = peakSunHours * performanceRatio * DAYS_PER_MONTH
  recommendedCapacityKw =
      monthlyConsumptionKwh ? min(maxCapacityKw, monthlyConsumptionKwh / kwhPerKwPerMonth)
                            : maxCapacityKw
  (round capacities to 2 decimals; if recommended < 0.5 kW return a warning "Roof/consumption too small")
  dailyGenerationKwh    = recommended * peakSunHours * performanceRatio
  monthlyGenerationKwh  = dailyGenerationKwh * DAYS_PER_MONTH
  monthlySavingsInr     = monthlyGenerationKwh * tariff
  annualSavingsInr      = monthlySavingsInr * 12
  grossCostInr          = recommended * costPerKw
  subsidyInr            = calcSubsidy(recommended)
  netCostInr            = grossCostInr - subsidyInr
  paybackYears          = annualSavingsInr > 0 ? netCostInr / annualSavingsInr : null
  co2AvoidedKgPerYear   = monthlyGenerationKwh * 12 * GRID_EMISSION_FACTOR
  treesEquivalent       = co2AvoidedKgPerYear / CO2_PER_TREE_KG_PER_YEAR
  projection: array of PROJECTION_YEARS items {year, generationKwh, savingsInr, cumulativeSavingsInr, netPositionInr}
      generation_y = annualGeneration * (1 - DEGRADATION)^(y-1); netPosition = cumulativeSavings - netCost
  warnings: string[]
}
```
**Golden test (must pass exactly):** `roofAreaM2=100, peakSunHours=5.2, tariff=7, costPerKw=55000, PR=0.75, no consumption`
→ usable `70`, capacity `7`, daily `27.3`, monthly `819`, monthlySavings `5733`, annual `68796`, gross `385000`, subsidy `78000`, net `307000`, payback ≈ `4.46`, CO₂ ≈ `8058.96`.
Additional tests: zero/negative area rejected; consumption cap works (e.g., consumption 200 kWh/month → capacity ≈ 1.71 kW); subsidy at 1 kW=30000, 2 kW=60000, 3 kW=78000, 10 kW=78000; projection has 25 rows and cumulative is strictly increasing.

### Step 2.3 — Sun-hours service
`services/sunHours.ts`: `getPeakSunHours(lat, lng)`:
- Call `https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=ALLSKY_SFC_SW_DWN&community=RE&longitude={lng}&latitude={lat}&format=JSON`; read `properties.parameter.ALLSKY_SFC_SW_DWN.ANN` (kWh/m²/day) — that number is the peak-sun-hours value.
- 8-second timeout (`AbortController`). Clamp result to `[MIN_PEAK_SUN_HOURS, MAX_PEAK_SUN_HOURS]`. Treat `-999` as invalid.
- In-memory cache keyed by lat/lng rounded to 1 decimal, TTL 30 days.
- On any failure return `{ peakSunHours: DEFAULT_PEAK_SUN_HOURS, source: 'FALLBACK' }` and log a warning (never throw to the user).
- Return `{ peakSunHours, source: 'NASA_POWER' | 'FALLBACK' }`.

### Step 2.4 — Geocoding service + route
`services/geocode.ts`: Nominatim `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=in&q=...` with header `User-Agent: NOMINATIM_USER_AGENT`. Cache 24h in memory, serialize outgoing requests to ≤ 1/sec.
`routes/geo.ts`:
- `GET /api/geo/search?q=` (min 3 chars) → `[{ displayName, lat, lng }]`.
- `GET /api/geo/reverse?lat=&lng=` → `{ displayName, ward?, suburb?, city? }` (Nominatim reverse; used for address labels, later for ward detection).

### Step 2.5 — Solar API
`routes/solar.ts`:
- `GET /api/solar/sun-hours?lat=&lng=` → `{ peakSunHours, source }`.
- `POST /api/solar/estimate` (public) body validated by zod:
  `{ lat, lng, roofAreaM2 (1–5000), monthlyConsumptionKwh? (0–10000), tariffInrPerKwh? (1–30), costPerKwInr? (20000–120000) }`
  → fetches sun-hours, runs `estimateSolar`, returns `{ inputs, peakSunHours, sunHoursSource, result, assumptions }` where `assumptions` lists every constant used (so the UI can show them).
- `POST /api/solar/assessments` (auth) → runs the same estimate server-side (never trust client numbers), stores a `SolarAssessment`, accepts `label`, `address`, `polygon`. Returns the saved record.
- `GET /api/solar/assessments` (auth) → my assessments, newest first, paginated (`?page=&pageSize=`).
- `GET /api/solar/assessments/:id` (auth, owner only) and `DELETE` (owner only).
- `GET /api/solar/static-map?lat=&lng=&zoom=` → if `GOOGLE_MAPS_API_KEY` is set, proxy a Google Static Maps satellite image (`maptype=satellite`, `size=640x400`); else respond 501 with code `NOT_CONFIGURED`. The client treats 501 as "feature off" and hides the button — **no error toast**.

### Step 2.6 — Client: map & roof drawing
Create under `client/src/components/solar/`:
- `RoofMap.tsx` (dynamic, ssr:false): react-leaflet map centered on Bengaluru `[12.9716, 77.5946]`, zoom 13, with a layer toggle **Street (OSM)** / **Satellite (Esri World Imagery)**:
  - OSM: `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`
  - Esri: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` (attribution "Tiles © Esri"), `maxNativeZoom: 19`, `maxZoom: 21`.
  - **Mode A – Pin:** click sets/moves a draggable pin; emits `onPinChange(lat,lng)`.
  - **Mode B – Draw roof:** each click adds a vertex (numbered, draggable `CircleMarker`/`Marker`); show a live `Polygon` once ≥ 3 vertices; buttons **Undo last point**, **Clear roof**, **Finish**.
  - Area via `@turf/area` on a GeoJSON polygon (remember GeoJSON order is `[lng, lat]` and the ring must be closed). Display live "Roof area: X m²".
  - Fly to the pin when set from the address search; auto-switch to satellite and zoom 19 when the user picks a search result.
- `AddressSearch.tsx`: input with 600 ms debounce → `GET /api/geo/search`; dropdown of results; keyboard accessible; "Use my current location" button via `navigator.geolocation` (handle denial gracefully).
- `RoofInputPanel.tsx`: shows pin coordinates, polygon area, **manual area override** input (m²) with note "Use this if you can't see your roof clearly", optional monthly consumption (kWh), optional tariff.

### Step 2.7 — Client: results
- `SolarResults.tsx` (shown after **Calculate**; calls `POST /api/solar/estimate`):
  - Big stat cards: **Capacity (kW)**, **Installation cost** (gross, subsidy, net), **Monthly savings**, **Payback period (years)**, **Monthly generation**, **CO₂ avoided / year + trees equivalent**.
  - Recharts `AreaChart`/`LineChart`: **25-year cumulative savings vs net cost** with a visible break-even point.
  - Recharts `BarChart`: **estimated generation by year**.
  - Collapsible **"How we calculated this"** panel listing the formula and every assumption (sun-hours with source badge `NASA POWER` / `Fallback`, performance ratio, usable fraction, cost per kW, tariff, subsidy model, emission factor).
  - Warnings (e.g., roof too small) as amber alert.
- Logged-in actions: **Save assessment** (label input) → `POST /api/solar/assessments`; anonymous users see "Log in to save".
- Optional "Roof snapshot (Google)" button, rendered only when `/api/solar/static-map` doesn't return 501.
- `/solar` page layout: left = address search + map, right = inputs → results; stacked on mobile. Below: "My saved assessments" table (logged in) with view and delete.

### Step 2.8 — Polish
Skeleton loaders, inline validation messages, disabled Calculate until area > 0, `aria-live` region for the area readout, print-friendly results (`@media print`).

### 🛑 GATE 1 — MODULE 2 APPROVAL
**Automated (must be green):**
```
cd server && npm run lint && npx tsc --noEmit && npm test     # includes the golden solarCalc test + API tests
cd client && npm run lint && npm run build
```
API tests (supertest, mock `fetch` for NASA/Nominatim): `/solar/estimate` happy path, validation errors, NASA failure → fallback 5.0 with source `FALLBACK`, `/assessments` requires auth, owner-only access (user B cannot read user A's record).

**Manual curl tests to print for the human:**
```
curl "http://localhost:4000/api/solar/sun-hours?lat=12.97&lng=77.59"
curl -X POST http://localhost:4000/api/solar/estimate -H "Content-Type: application/json" \
  -d '{"lat":12.97,"lng":77.59,"roofAreaM2":100}'
curl "http://localhost:4000/api/geo/search?q=Indiranagar%20Bengaluru"
```
**Manual UI checklist:**
- [ ] Search "Indiranagar Bengaluru" → map jumps, switches to satellite
- [ ] Drop a pin, drag it, coordinates update
- [ ] Draw a 4-corner roof, area appears live; undo/clear work
- [ ] Calculate → all cards + both charts render; numbers match the formula
- [ ] Manual area override works without drawing
- [ ] Entering a small monthly consumption reduces the recommended capacity
- [ ] Log in → Save → appears in "My saved assessments" → delete works
- [ ] Anonymous user can calculate but sees "Log in to save"
- [ ] Layout works at 375px; no console errors; page refresh does not crash (SSR OK)
- [ ] Turn off the internet for NASA (or block it) → still returns a result with a "Fallback" badge

Update `PROGRESS.md`, print the checklist, then **STOP** and wait for `MODULE 2 APPROVED`.

---

# PHASE 2 — MODULE 1: PERSONAL ENERGY DASHBOARD (OCR + GAMIFIED)

**User story:** I can upload a bill photo to extract monthly billed units and cost, or photograph my meter to read its cumulative register. I confirm either value or enter it manually. Bill units and cumulative meter readings are stored separately. The dashboard shows consumption, cost, CO₂, points, badges and the weekly leaderboard.

> Meter OCR is never 100% accurate. The **confirm/edit step is mandatory** — OCR pre-fills, the human verifies. This makes the demo reliable.

### Step 1.1 — Database
Add and migrate as `module1_dashboard`:
```prisma
model MeterReading {
  id                 String   @id @default(cuid())
  userId             String
  user               User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  readingKwh         Float                 // cumulative meter value
  readAt             DateTime              // when the reading was taken
  isBaseline         Boolean  @default(false)   // first reading or after meter reset
  ocrRawText         String?
  ocrConfidence      Float?
  manuallyCorrected  Boolean  @default(false)
  createdAt          DateTime @default(now())
  @@index([userId, readAt])
}
model PointEvent {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  type      String          // READING | SAVER_BONUS | SOLAR_ASSESSMENT | STREAK_4
  points    Int
  meta      String?          // JSON-encoded text for SQLite
  createdAt DateTime @default(now())
  @@index([userId, createdAt])
}
model Badge {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  code      String          // FIRST_READING | STREAK_4 | SOLAR_CHAMPION | ENERGY_SAVER
  period    String   @default("")   // "2026-10" for monthly badges, "" otherwise
  awardedAt DateTime @default(now())
  @@unique([userId, code, period])
}
```
Add the three relation arrays to `User`. (`User.points` already exists — keep it as a running total, updated in the same transaction as each `PointEvent`.)

### Step 1.2 — Pure libraries (+ unit tests first)
**`lib/tariff.ts`** — `slabCost(kwh): number`: apply `TARIFF_SLABS` progressively (first 100 units at ₹4.0, next 100 at ₹5.5, rest at ₹7.0) plus `FIXED_CHARGE_INR`. Test: `slabCost(50)=200`, `slabCost(100)=400`, `slabCost(150)=400+50*5.5=675`, `slabCost(250)=400+550+50*7=1300`, `slabCost(0)=0`.

**`lib/usage.ts`** — turns cumulative readings into consumption:
- `buildIntervals(readings)`: sort by `readAt`; for consecutive pairs `(a,b)` where `b.isBaseline` is false → `{from, to, kwh = b.readingKwh - a.readingKwh, days = (to-from)/86400000, perDay = kwh/days}`. Skip pairs with `days < 0.5` or `kwh < 0`.
- `buildDailySeries(intervals)`: spread each interval's `perDay` evenly across each calendar day it covers (use local calendar days in `Asia/Kolkata`) → `[{ date:'YYYY-MM-DD', kwh }]`.
- `summarisePeriod(dailySeries, startDate, endDate)` → `{ kwh, days, avgPerDay }`.
- `monthCompare(dailySeries, today)`: this month to date vs last month's **same day-span** (fair comparison) → `{ thisMonth:{kwh,avgPerDay,days}, lastMonth:{kwh,avgPerDay,days}, changePct }`.
- `weeklySeries(dailySeries, weeks=12)`.
- `co2Kg(kwh) = kwh * GRID_EMISSION_FACTOR`.
Tests with hand-made fixtures: two readings 10 days apart (1000 → 1100) → perDay 10, 10 daily rows of 10; a reset (baseline) between readings creates no negative consumption; month boundary split; empty/one reading returns zeros, no NaN.

### Step 1.3 — Gamification service
`services/gamification.ts` (all DB writes inside `prisma.$transaction`):
- `awardPoints(userId, type, points, meta?)` → creates `PointEvent` and increments `User.points`.
- `awardBadge(userId, code, period='')` → upsert-safe (ignore unique conflict).
- `weeklyStreak(userId)` → number of **consecutive ISO weeks** (ending this week or last week) that contain ≥ 1 reading.
- `onReadingSaved(userId)`: +`READING` points (max one rewarded per calendar day); badge `FIRST_READING` on the first ever reading; if the latest interval's `perDay` is lower than the previous interval's `perDay` → +`SAVER_BONUS`; if streak reaches 4 → badge `STREAK_4` and +`STREAK_4` points (once).
- `onSolarAssessmentSaved(userId)` (**cross-module hook**): award `SOLAR_ASSESSMENT` points once per assessment and badge `SOLAR_CHAMPION`. **Edit Module 2's `POST /api/solar/assessments` to call this after saving**, and add a one-time backfill in the seed script for existing assessments.
- `awardMonthlySavers(period)` — for the given previous month, among users with data in both that month and the one before, find the largest % reduction in avg kWh/day (must be > 0) → badge `ENERGY_SAVER` with that `period`. Called lazily (idempotent) when the leaderboard is requested.

### Step 1.4 — Readings & dashboard API
- `POST /api/readings` (auth): `{ readingKwh (0–9,999,999), readAt? (default now, not in the future), ocrRawText?, ocrConfidence?, manuallyCorrected?, isBaseline? }`.
  - If there is a previous reading and `readingKwh < previous` and `isBaseline` is not true → **409 CONFLICT** with message "Reading is lower than your last one. If your meter was replaced or reset, tick 'New meter / reset'."
  - First reading is automatically a baseline. Calls `onReadingSaved`. Returns the saved reading plus `pointsEarned` and `newBadges`.
- `GET /api/readings` (auth): history, newest first, paginated.
- `POST /api/assistant/readings/analyse` (auth, explicit consent): Gemini OCR for a cropped meter photo; returns review-required digits and confidence, does not store the photo.
- `GET /api/dashboard/notifications` (auth): all-time/weekly XP, weekly meter check-in and streak, recent XP awards and badges for the global navigation panel.
- `DELETE /api/readings/:id` (auth, owner): allowed (recompute is derived on the fly).
- `GET /api/dashboard/summary` (auth) → single payload:
```json
{
  "hasData": true,
  "latestReading": { "readingKwh": 12345.6, "readAt": "..." },
  "thisMonth": { "kwh": 0, "avgPerDay": 0, "days": 0, "costInr": 0, "projectedMonthCostInr": 0, "co2Kg": 0 },
  "lastMonth": { "kwh": 0, "avgPerDay": 0, "days": 0, "costInr": 0, "co2Kg": 0 },
  "changePct": -8.4,
  "peers": { "scope": "ward|city|none", "sampleSize": 0, "avgPerDay": 0, "differencePct": 0 },
  "dailySeries": [{ "date": "", "kwh": 0 }],
  "weeklySeries": [{ "weekStart": "", "kwh": 0 }],
  "gamification": { "points": 0, "streakWeeks": 0, "rank": { "ward": 0, "city": 0 }, "badges": [{ "code": "", "period": "", "awardedAt": "" }] },
  "tip": "string"
}
```
  - Cost uses `slabCost` on month kWh; `projectedMonthCostInr = slabCost(avgPerDay × daysInMonth)`.
  - **Peers** = other users in the same `ward` with `householdSize` within ±1 who have ≥ 7 days of data in the last 30 days. If fewer than 3 → fall back to same `city` → if still < 3 → `scope:"none"`. Never expose individual peer data.
  - `tip`: rule-based, e.g. above peers → "Homes like yours use X% less — try cutting standby loads"; improving → praise; no data → "Add your first meter photo to start."
  - When there are 0 or 1 readings return `hasData:false` with zeros (no NaN).
- `GET /api/leaderboard?scope=ward|city&limit=20` (auth): `{ scope, weekStart (YYYY-MM-DD, IST), leaderboard: [{ rank, name (first name + last initial), ward, points, badges: count, isMe }] }`. `points` is the sum of point events earned during the current Monday–Sunday week in IST; `User.points` remains the all-time running total. Calls `awardMonthlySavers(previousMonth)` first. Privacy: never return emails.

### Step 1.5 — Client: meter-photo OCR (`components/dashboard/MeterScanner.tsx`)
Flow in a modal/stepper:
1. **Capture:** `<input type="file" accept="image/*" capture="environment">` + drag-and-drop. Reject > 8 MB or non-images.
2. **Crop:** `react-image-crop` so the user boxes just the digit window. Show a tip: "Crop tightly around the digits."
3. **Consent and recognize:** show explicit consent that only the cropped image is sent to Google Gemini and is not retained by EnergiaHub. POST the cropped JPEG to `/api/assistant/readings/analyse`; do not store the image. Gemini returns a validated numeric reading, visible digits and confidence.
4. **Confirm:** editable numeric input pre-filled with OCR result, confidence chip (green ≥ 80, amber 50–79, red < 50), checkbox **"Last digit is a decimal"** (÷10), date/time picker (default now), checkbox **"New meter / reset"**, and a "Retry with different crop" button. If the user edits the value, send `manuallyCorrected: true`.
5. **Submit:** `POST /api/readings`; on success show points earned and any new badge with a celebratory (CSS-only) animation.
Also provide a **"Type reading manually"** path that skips OCR entirely.

### Step 1.6 — Client: dashboard page (`/dashboard`, wrapped in `AuthGuard`)
- Header: greeting, all-time points, streak flame (weeks), badge row (with tooltip describing how each is earned). A global top-navigation Updates panel shows weekly XP, all-time XP, streak status, recent awards/badges and game reminders.
- Stat cards: **Units this month**, **Cost so far** (+ projected), **CO₂ this month**, **vs last month** (green ▼ / red ▲ with %).
- Charts (Recharts): daily consumption `AreaChart` (last 60 days), weekly `BarChart` (12 weeks), and a **"You vs similar homes"** horizontal comparison (hidden if `peers.scope==='none'`, replaced by a friendly "not enough neighbours yet" card).
- One **Bills and meter readings** section combines bill-photo/manual monthly-bill entry, meter-photo/manual cumulative reading entry, and the meter-history table. Keep bill units separate from cumulative readings.
- Empty state for new users with a 3-step "how it works".
- `/leaderboard` page: scope toggle (My ward / My city), table with rank medals, highlight my row, badge counts.

### Step 1.7 — Seed demo data (extend `prisma/seed.ts`, idempotent)
Create 25 demo users across 3 wards ("Ward 12", "Ward 15", "Ward 21"), household sizes 2–6, each with weekly readings for the last 14 weeks with realistic, slightly different consumption (2–14 kWh/day, some trending down). The `demo@energiahub.test` user must have ≥ 10 weeks of data and a visible downward trend so the demo looks great. Password for all seeded users: `Demo@1234`. Run `awardMonthlySavers` for last month at the end. Print a summary.

### 🛑 GATE 2 — MODULE 1 APPROVAL
**Automated:**
```
cd server && npm run lint && npx tsc --noEmit && npm test    # tariff, usage, gamification, API tests all green; Module 2 tests STILL green
cd client && npm run lint && npm run build
```
API tests: lower-than-previous reading → 409; baseline reading accepted; points not double-awarded same day; dashboard summary with 0 readings has no NaN; peers fallback logic; leaderboard hides emails; user B cannot delete user A's reading.

**Manual curl tests to print:**
```
# login first, copy token
curl -X POST http://localhost:4000/api/auth/login -H "Content-Type: application/json" -d '{"email":"demo@energiahub.test","password":"Demo@1234"}'
curl http://localhost:4000/api/dashboard/summary -H "Authorization: Bearer <TOKEN>"
curl "http://localhost:4000/api/leaderboard?scope=ward" -H "Authorization: Bearer <TOKEN>"
```
**Manual UI checklist:**
- [ ] Log in as demo user → dashboard shows charts, comparison, badges, points
- [ ] Consent to meter-photo analysis → crop → Gemini result is pre-filled → confirm → points toast
- [ ] Edit an OCR value manually → saved with `manuallyCorrected`
- [ ] Entering a lower value shows the reset prompt; ticking "New meter / reset" accepts it
- [ ] Brand-new account sees the friendly empty state; after 2 readings charts appear
- [ ] Leaderboard ward/city toggle works; my row is highlighted; no emails visible
- [ ] Save a Module 2 assessment → Solar Champion badge appears on the dashboard
- [ ] Mobile (375px) camera upload works; no console errors

Update `PROGRESS.md`, **STOP**, wait for `MODULE 1 APPROVED`.

---

# PHASE 3 — RETIRED

The community map module was removed at the user's request. Do not recreate its page, APIs, installation registry, weather integration, seed data, or learning references. The historical database migration is retained; a later migration removes its table and related passport badges from existing databases.

---

# PHASE 4 — NOT NOW (reference only, do not build)

Modules 4 (Outage Map: geolocation + Leaflet heatmap + monthly PDF), 5 (Awareness Engine: quizzes, XP, certificates, Hindi/regional language), 6 (Marketplace & Group-Buy: installers, ratings, 10-household discount unlock), 7 (Admin & Analytics: adoption trends, user/content management, one-click PDF export with jsPDF/pdfkit). They will be specified in a later `CONTENT.md` revision. **Do not create any files, tables or routes for them.**

---

# APPENDIX A — `PROGRESS.md` FORMAT (you maintain it)

```md
# PROGRESS
## Status
- [ ] Phase 0 Foundation — (not started | in progress | awaiting approval | APPROVED)
- [ ] Phase 1 Module 2
- [ ] Phase 2 Module 1
- [ ] Phase 3 Module 3
## Step log
(date · step · what was done · verification result)
## Deviations
(anything you changed from CONTENT.md and why)
## Known issues
```

# APPENDIX B — README.md MUST CONTAIN
Project summary, prerequisites (Node 20), quick start (copy env files → `npm i` both folders → `db:deploy` → `db:seed` → `npm run dev` both), demo accounts, how to get a free OpenWeatherMap key, folder map, module list with status, and the test commands.

# APPENDIX C — TROUBLESHOOTING (apply proactively)
- **"window is not defined"** → map component not loaded with `ssr:false`.
- **Gray/blank map** → missing Leaflet CSS or container height.
- **Markers invisible** → default icon path bug; use `CircleMarker`.
- **Wrong roof area** → GeoJSON uses `[lng, lat]`, ring must be closed.
- **CORS error** → `CLIENT_ORIGIN` must exactly match the browser origin.
- **Prisma database error** → verify `DATABASE_URL` is a valid SQLite file URL (for example `file:./dev.db`).
- **Gemini cannot read a meter photo** → crop tightly around visible digits, check that the photo is clear, or type the value manually.
- **Nominatim 403/429** → missing `User-Agent` or too many requests; the server cache + 1 req/s limiter must be active.
- **NASA POWER slow** → timeout then fallback; cache is keyed to 0.1°.

# APPENDIX D — DEFINITION OF DONE (every module)
Lint, type-check, unit tests and production build are green · all manual checklist items pass · no `console.error` in the browser · responsive at 375px · loading/empty/error states exist · no secrets committed · `PROGRESS.md` and `README.md` updated · earlier modules' tests still pass.

---
**BEGIN NOW with Phase 0, Step 0.1.** Work step by step, verify each step, and stop at every 🛑 GATE.
