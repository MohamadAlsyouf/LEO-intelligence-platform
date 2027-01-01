<h1 align="center"><img src="public/leo-to-geo.svg" width="36" height="36" align="absmiddle" alt=""> LEO to GEO</h1>

<p align="center">
  <strong>An interactive atlas of Earth orbit</strong><br>
  Follow the ISS into Earth’s shadow, compare satellite fleets, and see what passes overhead.
</p>

<p align="center">
  <a href="#run-locally">Setup</a> ·
  <a href="docs/gallery/README.md">Gallery</a> ·
  <a href="#how-it-works">Engineering</a> ·
  <a href="#data-sources">Sources</a>
</p>

[![LEO to GEO gallery. The ISS above the Indian Ocean, its orbit in electric lime, with an altitude chart and playback timeline.](docs/gallery/iss.webp)](docs/gallery/README.md)

> **Thank you to the team at LeoLabs.** Your [Low Earth Orbit Visualization](https://platform.leolabs.space/visualization) inspired me to build LEO to GEO.

## Run locally

Use [Node.js 22.24.0](.nvmrc) and [npm 10.9.0](package.json). In [GitHub Desktop](https://docs.github.com/en/desktop/overview/github-desktop-keyboard-shortcuts), press <kbd>Ctrl</kbd> + <kbd>&#96;</kbd> to open a terminal in the repository.

```sh
npm ci
npm start
```

Open **[localhost:5173](http://localhost:5173/)**. Explore the synthetic demo while the public catalog loads. No account or API key needed.

To run offline after installation, set `LEO_TO_GEO_CACHE_ONLY=1` in [`.env`](.env.example) before starting. The ISS replay works with an empty cache.

## Replay two ISS passes

The International Space Station made two high passes over Bluffton, Ohio, on January 23, 2014. The first peaked **54.4°** above the horizon in Earth’s shadow. Six and a half hours later, the sunlit station passed nearly overhead at **85.7°**.

1. Click the source badge at the bottom left and choose **Historical ISS · 2014**.
2. Open **Ground view** and select **Use Skyfield example site · 30°**.
3. Click **Peak** for each pass. Watch **Modeled light** change from **Eclipse** to **Sunlit**.

![Modeled ISS elevation above 30° in Bluffton. The first pass peaks at 06:26:57 UTC in eclipse, the second at 12:56:26 UTC in sunlight.](docs/iss-passes.svg)

*Ground view shows whole seconds in UTC.* At full precision, LEO to GEO’s six rise, peak and set times differ from [Skyfield’s reference](https://rhodesmill.org/skyfield/earth-satellites.html) by [at most 0.47 seconds](docs/accuracy.md#historical-iss). This measures agreement between models.

[Controls](docs/controls.md) · [Filter by altitude](docs/gallery/README.md#filter-a-shell-of-orbits) · [Trace debris](docs/attribution.md) · [Seven objects to find](docs/study.md#seven-objects-to-look-up) · [Field guide](docs/study.md)

## How it works

The Node.js service validates orbital data and caches snapshots locally. In the browser, a Web Worker runs SGP4 with [satellite.js](https://github.com/shashwatak/satellite-js). A [WebGL shader](src/scene/traffic.ts) uses the sampled positions and velocities to animate the fleet between updates. Select one satellite and LEO to GEO calculates its position directly at the time on the clock.

In a [desktop benchmark](docs/performance.md#entry-and-transfer) with **30,000 synthetic objects**, the median time from a cold start to the first selectable object was **2.35 seconds**.

[Architecture](docs/integration.md) · [Orbital model](docs/accuracy.md) · [Orbit types](docs/orbit-regimes.md) · [Catalog setup](docs/providers.md) · [Deployment](docs/deployment.md)

### Verify

`npm run check` runs the linter, TypeScript checks, unit and contract tests, production build and bundle scan.

<details>
<summary>Browser tests, benchmarks and production preview</summary>

After `npm run check`, install Chromium, Firefox and WebKit. On Linux, use `npx playwright install --with-deps` for the system libraries.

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

The tests use local fixtures, including the [ISS reference](leo-to-geo-brief/iss-check.json). The catalog check, gallery and benchmarks can use an existing public cache without refreshing it.

```sh
npm run capture
npm run bench
npm run report:bench
```

Capture replaces the [gallery](docs/gallery/README.md). The full benchmark takes about 20 minutes. Reports update [local results](docs/results/). See the [test record](docs/acceptance.md), [device test](docs/performance.md#on-another-device) and catalog audits for [public](docs/results/catalog.json) and [synthetic](docs/results/catalog-demo.json) data.

For a production preview, run `npm run build` and `npm run preview`, then open [127.0.0.1:4173](http://127.0.0.1:4173/).

</details>

## Data sources

| Source | Contribution |
| --- | --- |
| [SatTrack](https://www.sattrackapp.com/data/objects) | Orbital data from USSPACECOM via [Space-Track.org](https://www.space-track.org/documentation) and [CelesTrak SupGP](https://celestrak.org/NORAD/elements/supplemental/) |
| [CelesTrak](https://celestrak.org/NORAD/elements/) | [Orbital elements](https://celestrak.org/NORAD/documentation/gp-data-formats.php) and [SATCAT](https://celestrak.org/satcat/satcat-format.php) object types, owner codes and status |
| [Skyfield](https://rhodesmill.org/skyfield/earth-satellites.html) | Brandon Rhodes’ historical ISS example and reference times |
| [NASA Earth Observatory](docs/credits.md#earth) | [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/), [clouds](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/) and [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) city lights |
| [Space Foundation](https://www.spacefoundation.org/wp-content/uploads/2019/10/SpaceFoundation_Space101.pdf) | *The Space Briefing Book* (2019), the basis for the field guide |

[Full credits and licenses](docs/credits.md) · [Spacecraft artwork](docs/object-art.md) · [How to read the rankings](docs/attribution.md)

LEO to GEO is an independent educational project and uses no LeoLabs data or services. Catalog coverage is incomplete. Modeled passes do not guarantee visibility. Never rely on LEO to GEO for collision assessment or maneuver planning.
