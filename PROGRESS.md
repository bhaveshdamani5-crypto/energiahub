# PROGRESS

## Status
- [x] Phase 0 Foundation — approved by user
- [x] Phase 1 Module 1 — Energy Dashboard (approved by user)
- [ ] Phase 2 Module 2 — Solar Rooftop Calculator (implemented; awaiting `MODULE 2 APPROVED`)
- [ ] Phase 3 Module 3

## Step log
- 0.1 Scaffold — server (Express/TS/Prisma/Vitest) + client (Next 14, Tailwind, Recharts). Server lint OK; client lint + build OK.
- 0.2 Server core — env (zod), constants, error envelope, validate/auth middleware, /api/health, /api/config/public.
- 0.3 Database — Prisma `User` model + hand-written SQLite `init` migration.
- 0.4 Auth API — register / login / me / PATCH me, rate-limited, same error for wrong email/password. 11 tests pass (health, config, 404, register→login→me, case-insensitive email, 409, 401, validation shape, bad JSON, /me auth, PATCH me).
- 0.5 Client shell — api wrapper, auth context, Navbar (mobile menu), Footer (SDG chips), AuthGuard, ui primitives, landing, /login, /register.
- 0.6 Seed — idempotent admin + demo users.
- 2.1–2.8 Solar Calculator — estimate library, NASA POWER and Nominatim services, public estimate and authenticated saved-assessment APIs, interactive roof map, charts, and responsive `/solar` UI.
- Phase 1 automated validation — Prisma migration applied to development and test databases; 45 server tests pass; server/client lint, TypeScript build and client production build pass.
- Solar location improvements — worldwide Google Geocoding with Nominatim/Photon fallbacks; Google Solar building insights can prefill roof area from supported imagery and show coverage/quality status, with polygon drawing/manual entry retained as fallbacks.
- Solar lookup validation — server build/lint pass and all 52 server tests pass; client lint and production build pass.

## Deviations
- Per user request, changed the database from PostgreSQL to SQLite so the full app runs locally without Docker or a separate database service. Prisma role enum is stored as a validated string because SQLite does not support Prisma enums.
- Per user request, Module 1 was built before Module 2; user approved Module 1 before Solar work started.
- SQLite stores `PointEvent.meta` as JSON-encoded text because Prisma's SQLite connector does not expose the requested `Json` field type.
- SQLite stores SolarAssessment `polygon` and `inputs` as JSON-encoded text because Prisma's SQLite connector does not expose the requested `Json` field type.
- NASA POWER sun data and Nominatim address lookup require no API key. A Google Maps Static API key is optional and only enables the proxied Google snapshot; street and Esri satellite layers remain available without one.
- Dashboard, Solar Calculator, and Leaderboard are enabled in the navbar; VPP Map remains disabled until its phase is built.
- SQLite migration creates a local dev database and a separate test database so tests never touch dev data.
- Pinned `typescript@5.6`, `@types/node@20`, `vitest@1`, `eslint@8` for toolchain compatibility.

## Known issues and manual verification
- Solar module is implemented and automated checks pass. The `/solar` page and interactive Leaflet map render in the browser. Manual review remains for successful address selection, Google roof-area lookup with the user's configured key, satellite switch, pin drag, roof drawing/area, estimate charts, saved assessment ownership flow, and 375px behavior.
- Google Geocoding and Solar API access requires a configured server-side `GOOGLE_MAPS_API_KEY`, enabled APIs and billing. Without it the app tries public OpenStreetMap/Photon address lookup and provides manual pin/roof-area entry. Rooftop imagery coverage varies by building; the app reports when no matching roof data is available rather than inventing an area.
- Google snapshots are optional and will not appear unless `GOOGLE_MAPS_API_KEY` is configured in `server/.env`; this is not required for the calculator.
- Government subsidy rates and tariff inputs are illustrative and must be verified for the user's location and current scheme.
- Stop at the Module 2 gate. Do not start Module 3 until the user types exactly `MODULE 2 APPROVED`.
