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

On Windows, run `run.bat` from the project folder. It installs missing dependencies, creates local environment files, initializes the SQLite database and demo accounts, launches the API and web app in separate command windows, and opens the app in your browser. Keep both app command windows open while using it.

The dashboard's **Add meter photo** flow works on mobile camera uploads and desktop images. To use your own OCR examples, add image files to `client/public/samples/` and open them in the scanner with **Choose photo**. OCR runs in your browser and always asks you to verify the value before it is saved; **Type manually** is available if a photo is unclear.

The **Solar Calculator** is available at `/solar` without logging in. Search for an address worldwide or use your location, outline the roof on the map or enter its area, and calculate an illustrative estimate. Address search tries Google Geocoding first, then OpenStreetMap/Nominatim and Photon. NASA POWER and the OpenStreetMap/Photon fallbacks do not require API keys, but online lookups need an internet connection. For Google address search and automatic satellite-based roof-area estimation, create a Google Maps Platform project with billing enabled, enable **Geocoding API** and **Solar API**, then add the key as `GOOGLE_MAPS_API_KEY="your-key"` in `server/.env`. Restrict the key to the APIs you use; never put it in `client/.env.local` or share it in chat. Google rooftop data has coverage gaps and may not recognize every building; if no matching imagery exists, place the pin on the building, trace the roof outline, or enter its area manually. Optional Google snapshots also use this key and require the Maps Static API to be enabled. The Esri satellite layer and manual roof outline work without the key. Restart the API after changing `.env`.

Solar results are planning estimates, not engineering quotations or guaranteed savings. Google Solar roof area comes from available aerial/satellite-derived building data; it is an estimated total roof surface, not a promise of usable panel area. Trace usable sections or override the figure to account for obstacles and shading. Google Maps Platform may require billing and has quotas/pricing. The subsidy figures and tariffs are illustrative defaults: verify current scheme eligibility, local tariffs and installation costs before making decisions.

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
| 2 | Solar Rooftop Calculator | implemented; awaiting manual review |
| 3 | VPP Map | planned |
| 4–7 | Outage Map, Awareness, Marketplace, Admin | later |

See `CONTENT.md` for the full build specification.
