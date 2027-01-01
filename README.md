<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/wordmark-dark.png">
    <img src="docs/readme/wordmark-light.png" width="270" alt="LEO to GEO">
  </picture>
</h1>

<p align="center">
  <strong>An interactive atlas of Earth orbit</strong><br>
  Explore satellites and debris from low Earth orbit to the geostationary belt.
</p>

<p align="center">
  <strong><a href="https://leotogeo.space/">Open atlas</a></strong> ·
  <a href="docs/gallery/README.md">Gallery</a> ·
  <a href="#run-locally">Setup</a> ·
  <a href="#data-sources">Data</a> ·
  <a href="LICENSE">MIT</a>
</p>

[![The ISS over the Indian Ocean in LEO to GEO. A mint line traces the orbit beside the altitude chart and UTC timeline. Open the interactive atlas.](docs/readme/iss-aurora-mint.webp)](https://leotogeo.space/)

<p align="center">
  <sub><a href="docs/readme/iss-aurora-mint.webp">ISS over the Indian Ocean</a> · 30 Dec 2026 · 16:02 UTC</sub>
</p>

<h2 align="center">Thank you, LeoLabs</h2>

<p align="center">
  Your <strong><a href="https://platform.leolabs.space/visualization">Low Earth Orbit Visualization</a></strong> inspired me to build LEO to GEO.
</p>

## Explore the atlas

[Open leotogeo.space](https://leotogeo.space/) on desktop or mobile. No account or API key required.

- **Follow a space station.** Select **ISS**, turn on **Follow** and **Ground track**, then choose **Play one orbit**. Switch to **Tiangong** to compare the two paths with the same settings.
- **Compare LEO and GEO.** In the [Field guide’s orbit lab](docs/study.md#use-the-diagrams), turn on **Ground track**. The low orbit sweeps across the map. The ideal geostationary orbit stays over one point on the equator.
- **Trace a fragment.** Open **Rankings → Debris → Parents**. Pick a spacecraft or rocket stage, then **Browse objects** to inspect a fragment and the [evidence linking it to its parent](docs/attribution.md).
- **Look beyond the globe.** Search **Directory** by name or NORAD ID to find objects that have reentered or lack enough data to plot an orbit.

[Controls](docs/controls.md) · [Filter by altitude](docs/gallery/README.md#filter-a-shell-of-orbits) · [Compare fleets](docs/gallery/README.md#explore-a-fleet-or-study-a-mission) · [Seven objects to find](docs/study.md#seven-objects-to-look-up)

## Replay two ISS passes

On January 23, 2014, the ISS rose more than 30° above the horizon twice in Bluffton, Ohio. The first pass peaked at **54.4°** in Earth’s shadow. Six and a half hours later, the sunlit station passed nearly overhead at **85.7°**.

1. Open the source badge at the bottom left and choose **Historical ISS · 2014**.
2. Open **Ground view** and select **Use Skyfield example site · 30°**.
3. Select **Peak** for each pass. Watch **Modeled light** change from **Eclipse** to **Sunlit**.

![Modeled ISS elevation over Bluffton. The first pass peaks at 06:26:57 UTC in eclipse and the second at 12:56:26 UTC in sunlight.](docs/iss-passes.svg)

Ground view shows whole seconds in UTC. At full precision, all six rise, peak and set times [agree with Skyfield within 0.47 seconds](docs/accuracy.md#historical-iss). This measures agreement between models.

## Run locally

Use [Node.js 22.24.0](.nvmrc) and [npm 10.9.0](package.json). In [GitHub Desktop](https://docs.github.com/en/desktop/overview/github-desktop-keyboard-shortcuts), press <kbd>Ctrl</kbd> + <kbd>&#96;</kbd> to open a terminal in the repository.

```sh
npm ci
npm start
```

Open **[localhost:5173](http://localhost:5173/)**. The local app offers a synthetic demo while the catalog loads. The hosted atlas opens directly on public data.

For offline use after installation, set `LEO_TO_GEO_CACHE_ONLY=1` in a root `.env` file before starting (see the [example](server/.env.example)). The ISS replay works with an empty cache. With [saved editions](docs/gallery/README.md#inspect-an-earlier-orbit), you can compare earlier orbits on your local server.

## How it works

**Catalog.** [GitHub Actions](.github/workflows/catalog.yml) checks for updates twice an hour, subject to each provider’s refresh interval. The atlas validates each snapshot before display. If the catalog service is unavailable, it tries [verified browser and deployment copies](docs/deployment.md#cloudflare-pages-and-github-actions) while it reconnects.

**Motion.** A [Web Worker](src/core/population.worker.ts) runs SGP4 with [satellite.js](https://github.com/shashwatak/satellite-js). A [WebGL shader](src/scene/traffic.ts) interpolates the fleet’s motion between samples. For the selected object, the atlas calculates the position directly at the time on the UTC clock.

**Performance.** In a [local desktop benchmark](docs/performance.md#entry-and-transfer), the atlas loaded **33,141 public orbits** and a **72,423-record directory** in a median **4.32 seconds** across three cold starts.

[Architecture](docs/integration.md) · [Orbital model](docs/accuracy.md) · [Orbit types](docs/orbit-regimes.md) · [Provider setup](docs/providers.md) · [Deployment](docs/deployment.md)

### Verify

`npm run check` runs linting, type checks, unit and contract tests, Cloudflare worker tests, the production build and a bundle scan.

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

The tests use local fixtures, including the [historical ISS reference](docs/brief/iss-check.json). The catalog check, gallery capture and benchmarks can use an existing public cache without refreshing it.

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

| Source | Contribution |
| --- | --- |
| [SatTrack](https://www.sattrackapp.com/data/objects) | Orbital data from USSPACECOM via [Space-Track.org](https://www.space-track.org/documentation) and [CelesTrak SupGP](https://celestrak.org/NORAD/elements/supplemental/) |
| [CelesTrak](https://celestrak.org/NORAD/elements/) | [Orbital elements](https://celestrak.org/NORAD/documentation/gp-data-formats.php) and [SATCAT](https://celestrak.org/satcat/satcat-format.php) object types, owner codes and status |
| [Jonathan McDowell’s GCAT](https://planet4589.org/space/gcat/) | [Mission dates and debris parentage](docs/providers.md#dated-mission-and-debris-evidence), adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Skyfield](https://rhodesmill.org/skyfield/earth-satellites.html) | Brandon Rhodes’ historical ISS example and reference pass times |
| [NASA Earth Observatory](docs/credits.md#earth) | [Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/) surface, [clouds](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/) and [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) city lights |
| [Space Foundation](https://www.spacefoundation.org/wp-content/uploads/2019/10/SpaceFoundation_Space101.pdf) | *The Space Briefing Book* (2019), the basis for the [Field guide](docs/study.md) |

LEO to GEO is an independent educational project. It uses no LeoLabs tracking data or services. Catalog coverage is incomplete, and a predicted pass does not guarantee visibility. Never use the atlas for collision assessment or maneuver planning.

## License

[MIT License](LICENSE) © 2026–2027 Mohamad Alsyouf. Third-party data, imagery, fonts and software retain their own terms. See the [source and asset credits](docs/credits.md) and [software notices](src/public/licenses/third-party.txt).
