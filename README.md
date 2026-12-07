# EnergiaHub

Community Renewable Energy Awareness & Management Portal (SDG 7, 11, 13) — **SEE · ACT · TOGETHER**.

## Prerequisites
Node.js 20+. The app uses a local SQLite database; Docker and a separate database server are not required.

## Quick start
```bash
cp server/.env.example server/.env
cp client/.env.local.example client/.env.local
cd server && npm install && npm run db:deploy && npm run db:seed
# in separate terminals:
# cd server && npm run dev
# cd client && npm install && npm run dev
```
Open http://localhost:3000. API: http://localhost:4000/api/health

On Windows PowerShell use `Copy-Item` instead of `cp`.

On Windows, run `run.bat` from the project folder. It installs locked dependencies only when `node_modules` is missing, creates local environment files, applies database migrations, and seeds demo accounts only when the SQLite database is new. It runs the API in development mode and serves the web app from an optimized production build, rebuilding that bundle only when its source, configuration, or local environment changes. The first build (and builds after changes) take longer; normal launches reuse the existing build. If the launcher says the web build is outdated, close the existing EnergiaHub Web window and run `run.bat` again. It waits for both HTTP checks, then opens the app. Keep both command windows open while using it; API startup failures are reported with a pointer to the API window. For active web development with automatic reloads, run `npm run dev` from `client` instead.

The dashboard keeps bill entries and cumulative meter readings together in one **Bills and meter readings** section. A bill photo/PDF is sent to Gemini to extract that month's billed kWh and amount; a cropped meter photo is sent to Gemini to read the cumulative meter display. Both require explicit consent, the original uploads are not retained, and you must review the extracted values before saving. Manual entry is available for both. Billed monthly units and a meter's cumulative register are different measurements and are stored separately.

**Urja** is available from the floating assistant button throughout the app. It uses the current section as context, can answer from the signed-in user's saved readings, bills, points, and solar assessment, and supports English, Hindi, Kannada, Tamil, Telugu, Marathi, and Bengali. Signed-in users can record a short voice message; the browser records it, then Gemini transcribes and answers it. Gemini TTS generates spoken replies. Voice recordings are processed in memory and sent to Google; they are not saved by EnergiaHub. Without a Gemini key, text chat uses a small local help response and bill details can still be entered manually; Gemini voice features need the configured models and quota.

To enable Gemini chat, bill extraction, and meter-photo OCR, add `GEMINI_API_KEY` and optionally `GEMINI_MODEL` to `server/.env` (see `server/.env.example`), then restart the API. These features use the same server-side key. Create a key in Google AI Studio and check the current model availability, rate limits, and data-use terms for your account. Keep this key server-side; never add it to `client/.env.local`, source control, or a public GitHub repository. Bill files and cropped meter images require explicit user consent, are sent to Google for extraction, and are not retained by EnergiaHub. Only reviewed, user-confirmed values are saved. Mask personal details on bills before upload.

The PM Surya Ghar calculator also has an optional **Try an experimental Gemini calculation** comparison. It requires explicit consent and sends only the roof area and numeric calculation assumptions to Gemini; it does not send the address, coordinates, or roof image. The result is displayed beside the standard formula-based calculator and is not used for saved assessments, points, or Marketplace estimates. Gemini may return inaccurate figures, so treat it only as an experiment, not as an installer quote or guaranteed savings.

Gemini voice uses the same server-side `GEMINI_API_KEY` as chat and bill analysis. `GEMINI_TTS_MODEL` and `GEMINI_TTS_VOICE` select the speech model and voice; the defaults are shown in `server/.env.example`. The authenticated voice endpoints are rate-limited to 12 requests per minute per user. Confirm that your Google AI Studio project can access both configured models and check current quotas and data-use terms before sending bills or voice recordings.

The **PM Surya Ghar** calculator is available at `/solar` without logging in. Search for an address worldwide or use your location. It automatically looks for a Google Solar roof-area estimate, then uses a mapped OpenStreetMap footprint when available; the footprint lookup retries a second Overpass mirror if the primary is unavailable. You can also draw or adjust the outline or enter an optional area override. Monthly electricity use from the bill is required so the recommended capacity is not based on roof area alone. The local installed cost starts at ₹50,000/kW and can be changed to match an installer estimate; it is not a scheme price. Google roof-area coverage requires the Solar API to be enabled for the restricted `GOOGLE_MAPS_API_KEY` in `server/.env`; if unavailable, the map/drawing fallback remains. Address search and optional Google map snapshots also use this key. Never put it in `client/.env.local` or share it in chat. EnergiaHub's deterministic estimator applies indicative PM Surya Ghar CFA tiers (general states/UTs: ₹30,000/kW for the first 2 kW and ₹18,000 for the third kW, capped at ₹78,000; special-category states/UTs: ₹33,000/kW and ₹19,800 for the third kW, capped at ₹85,800). Check current rules and eligibility with the [official PM Surya Ghar portal](https://pmsuryaghar.gov.in/) and your DISCOM; estimates are not approval or a vendor quote. An optional Gemini comparison uses numeric assumptions only; it does not analyze roof images or determine roof area. Urja can explain the displayed results.

The Marketplace shows six Bengaluru solar providers immediately; it no longer requires location search or a Google Maps key. Each listing has a contact number, official website, office-map link, and link to provider-hosted project photos. Since image-reuse permission is not verified, the cards use clearly labeled original illustrations rather than copying seller photos. Published prices are shown only when available; the other listings say to request a quote. These references are not comparable quotes and must be confirmed with each provider. Community group buys remain available, including an optional installer selection; the Marketplace no longer displays its administrator-published profile/review panel. Separate admin tools remain at `/admin`.

Solar results are planning estimates, not engineering quotations or guaranteed savings. Satellite area may be unavailable or stale, and a mapped outline estimates horizontal footprint area rather than usable panel area. Check the roof boundary and account for obstacles, pitch and shading before making installation decisions. Verify current scheme eligibility, CFA rates, local tariffs and installation costs with the official portal, DISCOM, and a qualified installer. The calculator does not apply for the scheme.

Signed-in users can open **Updates** in the top navigation for all-time XP, current-week XP (Monday–Sunday, IST), reading streaks, recent awards and badges, plus links to the all-time and weekly leaderboard and daily games. The community leaderboard defaults to citywide all-time points and offers ward and weekly views; only registered members with earned points are ranked, while seeded demo accounts are excluded. Your name and actual rank are highlighted when you qualify; otherwise your status is shown as unranked. If fewer than three real players are available, the leaderboard and game panels show a separate, explicitly fictional sample preview that never affects member ranks or scores. The **Alerts** menu shows in-app outage notices for new reports in the user's city or ward; alerts are not sent by email or SMS.

## Community features
- **Outage Map** (`/outages`): browse and report local outages, search for an address, use device location or select a map point, and download a monthly PDF report. New reports create in-app alerts for other users in the reporter's city or the specified ward. Sign in to submit a report; only its reporter or an admin can update or resolve it.
- **Puzzle Section** (`/learn`): choose GridQuest, daily **Watt-le** (an energy-word puzzle), or **Appliance Showdown** (a 10-round household-use challenge) from a responsive game sidebar. Game leaderboards use earned XP from registered members in the signed-in user's city, show the user's rank when ranked, and exclude seeded demo accounts and zero-score users. When fewer than three real players are available, a separate fictional sample preview is clearly labeled and does not count toward rankings. After completing a daily game, the page says when tomorrow's game unlocks and refreshes the daily challenge at midnight IST. Explanations are available in English, Hindi, and Kannada. Showdown uses editable appliance assumptions and clearly labels bill and emissions figures as estimates. Sound is optional; endless Showdown practice awards no XP. GridQuest also has Energy Passport stamps and a shareable result card. Reviewed quizzes remain available with server-graded answers and certificates for scores of 80% or higher.
- **Installer marketplace** (`/marketplace`): display all six Bengaluru providers immediately without search. Listings include prices only where a provider publishes them, phone and official website contact links, office-map links, and links to official provider project photos. Original, clearly labeled illustrations are used in cards because photo reuse permission is not verified. The administrator-published profile/review panel is removed; users can still create or join group buys and optionally select an installer. A group-buy discount unlocks when it reaches ten households; confirm all pricing and installer terms directly before purchase.
- **Admin tools** (`/admin`): admin-only analytics and user, quiz, and installer management. Sign in with an admin account; the API enforces the admin role.

All learning games use curated, server-graded content and static explanations; they do not call an LLM or require an AI API key.

## Demo accounts (after `npm run db:seed`)
| Role | Email | Password |
|---|---|---|
| Admin | admin@energiahub.test | Admin@123 |
| User | demo@energiahub.test | Demo@1234 |

The seed also creates 24 `neighborNN@energiahub.test` demo households (password `Demo@1234`) across Ward 12, Ward 15, and Ward 21, with 14 weeks of sample readings for the community comparison and leaderboard.

## Tests
```bash
cd server && npm test          # uses a separate local SQLite test database
cd server && npm run lint && npx tsc --noEmit
cd client && npm run lint && npm run build
```

## Modules
| # | Module | Status |
|---|---|---|
| — | Foundation (auth, shell) | approved |
| 1 | Energy Dashboard | approved |
| 2 | PM Surya Ghar Scheme Estimator | implemented; awaiting manual review |
| 3 | Retired | removed |
| 4 | Outage Map | implemented; awaiting manual review |
| 5 | Energy Awareness | implemented; awaiting manual review |
| 6 | Installer Marketplace | implemented; awaiting manual review |
| 7 | Admin Analytics | implemented; awaiting manual review |

See `CONTENT.md` for the full build specification.
