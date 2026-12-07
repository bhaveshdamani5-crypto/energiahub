# PROGRESS

## Status
- [x] Phase 0 Foundation — approved by user
- [x] Phase 1 Module 1 — Energy Dashboard (approved by user)
- [x] Phase 2 Module 2 — Solar Rooftop Calculator (approved by user)
- [x] Phase 3 Module 3 — retired at user request
- [x] Phase 4 Module 4 — Outage Map (implementation and automated tests complete)
- [x] Phase 5 Module 5 — Energy Awareness (implementation and automated tests complete)
- [x] Phase 6 Module 6 — Installer Marketplace (implementation and automated tests complete)
- [x] Phase 7 Module 7 — Admin Analytics (implementation and automated tests complete)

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
- Module 2 gate validation — dependencies restored; server lint and TypeScript typecheck pass; 52 server tests pass; client lint and production build pass.
- Module 3 retirement — removed the map UI, APIs, installation model/data, weather integration, seed data, and related learning references; a follow-up migration drops existing installation records.
- Module 3 retirement validation — migration applied to development and test databases, Prisma Client regenerated, and all 74 server tests plus server/client lint and builds pass. The `/vpp` page is absent from the client build.
- Module 3 automated validation — server lint and TypeScript typecheck pass; 60 server tests pass; client lint and production build pass.
- Modules 4–7 — outage reporting and map, multilingual quizzes and first-attempt XP, installer reviews and ten-household group buys, and role-protected admin analytics/content management implemented. Added navbar and landing-page links, plus monthly outage PDF download.
- Module 5 GridQuest — added a shared date-based city-rescue mission spanning Outages, Solar, and Marketplace; server-graded daily XP, streaks, daily/weekly/all-time leaderboard, module Passport badges, optional sound effects, animated score feedback, confetti, shareable/downloadable result cards, and localized static Energy Guide hints. Reuses PointEvent and Badge without a migration; all mission content is fictional and never changes operational module data.
- GridQuest validation — all 81 server tests pass; server build/lint and client Learn-page lint/production build pass.
- Arcade extension — added Watt-le with a curated 12-word answer set and English/Hindi/Kannada explanations, duplicate-letter scoring, daily XP and static learning links; added Appliance Showdown with 15 editable appliance defaults, seeded no-near-tie daily rounds, monthly kWh/bill/CO₂ estimates, and XP-free endless practice. Both have optional synthesized sound, server persistence, and XP/streak/leaderboard integration; no LLM API is called.
- Arcade validation — added focused word-scoring, stable-generation, math, hidden-answer, server-grading, and XP/idempotency tests. Development and test SQLite migrations are applied; all 81 server tests, server build/lint, and client lint/production build pass. Browser interaction review remains.
- Puzzle Section polish — added a responsive game-logo sidebar for GridQuest, Watt-le, and Appliance Showdown; each game now has its own streak and separate leaderboard panel with clearly labeled sample scores. Added selected-language explanations in English, Hindi, and Kannada across all three games. GridQuest progress and rankings now count only GridQuest completions.

## Deviations
- Per user request, changed the database from PostgreSQL to SQLite so the full app runs locally without Docker or a separate database service. Prisma role enum is stored as a validated string because SQLite does not support Prisma enums.
- Per user request, Module 1 was built before Module 2; user approved Module 1 before Solar work started.
- SQLite stores `PointEvent.meta` as JSON-encoded text because Prisma's SQLite connector does not expose the requested `Json` field type.
- SQLite stores SolarAssessment `polygon` and `inputs` as JSON-encoded text because Prisma's SQLite connector does not expose the requested `Json` field type.
- NASA POWER sun data and Nominatim address lookup require no API key. A Google Maps Static API key is optional and only enables the proxied Google snapshot; street and Esri satellite layers remain available without one.
- Dashboard, Solar Calculator, Leaderboard, Outage Map, Learn, Marketplace, and Admin are enabled in the navbar.
- SQLite migration creates a local dev database and a separate test database so tests never touch dev data.
- Pinned `typescript@5.6`, `@types/node@20`, `vitest@1`, `eslint@8` for toolchain compatibility.

## Known issues and manual verification
- Solar module is implemented and automated checks pass. The `/solar` page and interactive Leaflet map render in the browser. Manual review remains for successful address selection, Google roof-area lookup with the user's configured key, satellite switch, pin drag, roof drawing/area, estimate charts, saved assessment ownership flow, and 375px behavior.
- Google Geocoding and Solar API access requires a configured server-side `GOOGLE_MAPS_API_KEY`, enabled APIs and billing. Without it the app tries public OpenStreetMap/Photon address lookup and provides manual pin/roof-area entry. Rooftop imagery coverage varies by building; the app reports when no matching roof data is available rather than inventing an area.
- Google snapshots are optional and will not appear unless `GOOGLE_MAPS_API_KEY` is configured in `server/.env`; this is not required for the calculator.
- Government subsidy rates and tariff inputs are illustrative and must be verified for the user's location and current scheme.
- Google Solar API access was tested but Google Cloud returned `PERMISSION_DENIED`; check that Solar API is enabled for the key's project, billing is active, and key restrictions allow it. Manual roof tracing/area input remain available.
- Modules 4–7 automated tests and production build pass. Still manually check outage report ownership and status changes, monthly PDF contents, all quiz locales and first-attempt XP, group-buy unlock at ten households, admin-only access, and mobile layouts.
