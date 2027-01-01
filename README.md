<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/wordmark-dark.png">
    <img src="docs/readme/wordmark-light.png" width="270" alt="LEO to GEO">
  </picture>
</h1>

<p align="center">
  <strong>An interactive atlas of Earth orbit</strong><br>
  Follow the ISS into Earth’s shadow, compare satellite fleets, and see what passes overhead.
</p>

<p align="center">
  <strong><a href="https://leotogeo.space/">Open atlas</a></strong> ·
  <a href="docs/gallery/README.md">Gallery</a> ·
  <a href="#run-locally">Setup</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#data-sources">Data</a>
</p>

[![LEO to GEO showing the ISS 421.1 km above the Indian Ocean, with 28,441 objects in low Earth orbit, the station’s altitude chart and the UTC timeline.](docs/readme/iss-aurora-mint.webp)](https://leotogeo.space/)

<p align="center">
  <sub><a href="docs/readme/iss-aurora-mint.webp">ISS (ZARYA) at full resolution</a> · 30 Dec 2026, 16:02 UTC · Aurora Mint traces the orbit, dashed behind the station and solid ahead.</sub>
</p>

> **Thank you to the team at LeoLabs.** Your [Low Earth Orbit Visualization](https://platform.leolabs.space/visualization) inspired me to build LEO to GEO.

## Explore the atlas

[Open leotogeo.space](https://leotogeo.space/) in a desktop or mobile browser. No account or API key is required. The atlas calculates positions from public orbital elements, so the view changes with the catalog and the time you select.

- **Follow the station.** Choose **ISS** under **Space stations** or search for NORAD ID `25544`. Select **Follow** to keep it centered, then **Play one orbit**. Turn on **Ground track** to see the route across Earth’s surface.
- **Isolate an orbital shell.** Open **Altitude** and set the bounds to [500–600 km](docs/gallery/README.md#filter-a-shell-of-orbits). The mint bars count matching objects. Apply the range to see how they cluster around Earth.
- **Compare fleets.** Open **Rankings** and choose a country or company. Inspect its altitude and inclination plot, then use **Browse objects** to look up an individual spacecraft.
- **Find a pass.** In the object inspector, open **Ground view** and choose **Pick on Earth**. Select a location, then choose **Peak** to pause when the object reaches its highest point above that horizon.

[Keyboard and touch controls](docs/controls.md) · [Trace debris to its parent](docs/attribution.md) · [Seven objects to find](docs/study.md#seven-objects-to-look-up) · [Field guide](docs/study.md)

## Replay two ISS passes

On January 23, 2014, the International Space Station passed high over Bluffton, Ohio, twice. It reached **54.4°** in Earth’s shadow on the first pass. Six and a half hours later, the sunlit station passed almost directly overhead at **85.7°**.

1. Open the source badge at the bottom left and select **Historical ISS · 2014**.
2. Open **Ground view** and select **Use Skyfield example site · 30°**.
3. Select **Peak** for each pass. Watch **Modeled light** change from **Eclipse** to **Sunlit**.

![Modeled ISS elevation above 30° in Bluffton. The first pass peaks at 06:26:57 UTC in eclipse and the second at 12:56:26 UTC in sunlight.](docs/iss-passes.svg)

Ground view displays whole seconds in UTC. At full precision, the six rise, peak and set times agree with [Skyfield’s reference](https://rhodesmill.org/skyfield/earth-satellites.html) to within [0.47 seconds](docs/accuracy.md#historical-iss). This comparison measures agreement between the two models.

## Run locally

Use [Node.js 22.24.0](.nvmrc) and [npm 10.9.0](package.json). Install the dependencies and start the app from the repository root.

```sh
npm ci
npm start
```

Open [localhost:5173](http://localhost:5173/). The local app starts with a labeled synthetic demo while the public catalog loads. The hosted site opens directly on public data.

- **GitHub Desktop** users can open a terminal in the repository with <kbd>Ctrl</kbd> + <kbd>&#96;</kbd> on [Windows](https://docs.github.com/en/desktop/overview/github-desktop-keyboard-shortcuts).
- **Offline use** is available after installation. Set `LEO_TO_GEO_CACHE_ONLY=1` in [`.env`](.env.example) before starting. The historical ISS replay works even with an empty cache.

## How it works

The [catalog service](docs/providers.md) validates public data, matches objects by NORAD ID and saves each edition as a snapshot. The hosted atlas downloads a snapshot from its own domain and [checks its contents](src/catalog/snapshot.ts) before drawing any objects.

A [Web Worker](src/core/population.worker.ts) runs SGP4 with [satellite.js](https://github.com/shashwatak/satellite-js). Between samples, a [WebGL shader](src/scene/traffic.ts) uses position and velocity to draw the moving fleet. For a selected object, the atlas calculates its position directly at the instant shown on the UTC clock.

In the [desktop benchmark](docs/performance.md#entry-and-transfer), the first object became selectable in a median **1.96 seconds** from a cold start with **30,000 synthetic objects**. The report includes the network settings and separate results for the public catalog.

[Architecture](docs/integration.md) · [Orbital model](docs/accuracy.md) · [Orbit types](docs/orbit-regimes.md) · [Catalog setup](docs/providers.md) · [Deployment](docs/deployment.md)

### Verify

Run `npm run check` for linting, TypeScript checks, unit and contract tests, the production build and a scan of the output bundle.

<details>
<summary>Browser tests, benchmarks and production preview</summary>

After `npm run check`, install Chromium, Firefox and WebKit. On Linux, use `npx playwright install --with-deps` to include the system libraries.

```sh
npx playwright install
npm run verify:dev
npm run verify:restart
npm run verify:catalog
npm run test:browser
npm run report:browser
npm run verify:contrast
npm run verify:orbit
npm run verify:gpu
```

The tests use local fixtures, including the [historical ISS reference](leo-to-geo-brief/iss-check.json). The catalog check, gallery capture and benchmarks can use an existing public cache without refreshing it.

```sh
npm run capture
npm run bench
npm run report:bench
```

The capture command replaces the [main gallery screenshots](docs/gallery/README.md) and scene log. The full benchmark takes about 20 minutes. Reports update [local results](docs/results/).

For a production preview, run `npm run build` and `npm run preview`, then open [127.0.0.1:4173](http://127.0.0.1:4173/).

[Test record](docs/acceptance.md) · [Device test](docs/performance.md#on-another-device) · [Public catalog audit](docs/results/world-catalog.json) · [Synthetic catalog audit](docs/results/catalog-demo.json) · [Contrast measurements](docs/results/contrast.json)

</details>

## Data sources

| Source | What it contributes |
| --- | --- |
| [SatTrack](https://www.sattrackapp.com/data/objects) | Orbital elements from USSPACECOM via [Space-Track.org](https://www.space-track.org/documentation) and [CelesTrak SupGP](https://celestrak.org/NORAD/elements/supplemental/) |
| [CelesTrak](https://celestrak.org/NORAD/elements/) | [General perturbations data](https://celestrak.org/NORAD/documentation/gp-data-formats.php) and [SATCAT](https://celestrak.org/satcat/satcat-format.php) object types, owner codes and payload status |
| [Jonathan McDowell’s GCAT](https://planet4589.org/space/gcat/) | Launch and mission history for [catalog records](docs/providers.md) and [fragment attribution](docs/attribution.md), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Skyfield](https://rhodesmill.org/skyfield/earth-satellites.html) | Brandon Rhodes’ historical ISS example and reference pass times |
| [NASA Earth Observatory](docs/credits.md#earth) | [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/) surface imagery, [clouds](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/) and [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) city lights |
| [Space Foundation](https://www.spacefoundation.org/wp-content/uploads/2019/10/SpaceFoundation_Space101.pdf) | *The Space Briefing Book* (2019), the basis for the field guide |

[Full credits and licenses](docs/credits.md) · [Spacecraft artwork](docs/object-art.md) · [How to read the rankings](docs/attribution.md)

LEO to GEO is an independent educational project. It uses no LeoLabs data or services. Catalog coverage is incomplete, and a predicted pass does not guarantee visibility. Never rely on the atlas for collision assessment or maneuver planning.
