# APSE

Explore Earth orbit in a browser. Find the ISS, scrub through eclipse, isolate a band of altitudes or predict a geometric pass over an observer. APSE runs on your machine without an account, key or external tile service.

![APSE displaying a modeled ISS orbit over Earth](docs/gallery/iss.webp)

## Run locally

Use [Node 22.24.0 LTS](https://nodejs.org/en/blog/release/v22.24.0) from `.nvmrc` and npm 10.9.0.

```sh
npm ci
npm start
```

Open [127.0.0.1:5173](http://127.0.0.1:5173/). For production, run `npm run build` then `npm run preview` and open [127.0.0.1:4173](http://127.0.0.1:4173/).

On startup the server automatically recovers locks left by stopped writers, checks CelesTrak when due and serves the last verified snapshot while updating. Fresh data stays cached. Explicit provider stops still need review. On a first run the clearly labeled synthetic demo is playable while public GP data loads. An untouched view can switch automatically. Once you interact, use **Current data ready** or **Data sources** to switch. The source badge identifies the active dataset. The display requires no internet after package installation.

For a strictly local run set `APSE_CACHE_ONLY=1` in `.env`. Set `APSE_OFFLINE=1` to turn off the server provider completely. The browser can still use a verified local copy. Open **Data sources** to force the synthetic demo, switch to the historical January 2014 ISS or import a private GP CSV or OMM JSON file. [Configuration and recovery](docs/providers.md) explain the update schedule, optional groups and when a manual resume is necessary. No LeoLabs access is configured.

## A 30-second tour

1. Press **/**, type **ISS** and hit **Enter**. Choose **Follow** and **Ground track**.
2. Drag the time ruler across a blue eclipse interval. Compare the clock, moving marker and altitude plot. Choose **Now** or **Reset demo**.
3. Press **Esc**. Open **Altitude**, try **500–600 km**, then choose **Show…**. Open **Catalog** to see the same members. **Share** freezes a view for someone with access to the same app and snapshot.

On a phone, tap the clock for the full ruler and expand the inspector to see more. A reproducible observer example is under **Historical ISS · 2014 → Ground view → Use Skyfield example site**. [Keyboard controls](docs/controls.md) cover search, camera, zoom, playback and chart actions.

## Verify

```sh
npm run check
npx playwright install chromium firefox webkit
npm run verify:dev
npm run test:browser
npm run report:browser
npm run verify:contrast
npm run verify:orbit
npm run verify:gpu
npm run capture
npm run bench
npm run report:bench
```

The first command runs lint, strict typechecking, unit and contract tests, the production build and a distribution scan. Keep [the supplied ISS reference](apse-brief/iss-check.json) with the test fixtures. It stays outside the browser build. Browser checks use the installed Playwright engines. On Linux use `npx playwright install --with-deps chromium firefox webkit` for the system libraries.

The tests use local fixtures. The gallery and benchmarks can also read an existing public cache without refreshing it. The full performance run takes about 20 minutes, including a ten-minute soak.

The report commands update the local evidence under `docs/results/`. To measure another screen or a physical phone, use [the local device test](docs/performance.md#on-another-device) after building.

- [Acceptance ledger](docs/acceptance.md) · [screenshots](docs/gallery/README.md) · [production measurements](docs/performance.md)
- [Architecture](docs/integration.md) · [accuracy and independent tests](docs/accuracy.md) · [source and asset credits](docs/credits.md)
- [Provider setup](docs/providers.md) · [operating a single service](docs/deployment.md)

APSE is educational. CelesTrak Active plus selected debris groups cover part of the population. Positions, eclipses and passes are modeled. A geometric pass may be invisible, and visual proximity says nothing about collision risk or maneuver safety.
