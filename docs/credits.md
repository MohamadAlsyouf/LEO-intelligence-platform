# Sources and credits

APSE is an independent educational atlas. The identity, screens, shaders and interaction design were built for this repository. The reference PNGs are design inputs only. The app ships no external product branding, rendered map tiles or screen captures.

## Tracked objects

See [Object artwork](object-art.md) for the original illustrations, classification rules and generation prompt. The symbols represent hardware types at an exaggerated size.

## Earth

NASA Earth Observatory provides the three equirectangular inputs. See [NASA Earth Science's use and credit guidance](https://science.nasa.gov/earth/faq/). None of the following maps represents real-time weather or land use.

| Layer | Original | APSE treatment |
| --- | --- | --- |
| Day | [Blue Marble Next Generation, August 2004 with topography](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/), NASA Earth Observatory | Surface color with relief, deeper ocean, glint and solar shading |
| Night | [Black Marble 2016 color, 3 km](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/), NASA Earth Observatory, Suomi NPP VIIRS | An illustrative warm emission map attenuated on the sunlit side |
| Clouds | [The Blue Marble, 2002](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/), NASA Earth Observatory, Reto Stöckli and Robert Simmon | Static combined cloud mask, switchable in Layers |

[The optional conversion script](../scripts/earth.mjs) names each source file. It reuses local originals under the ignored cache and downloads missing originals only when invoked manually. It resizes to 1,024 × 512 for entry, 4,096 × 2,048 for refined day and night, and 2,048 × 1,024 for refined clouds. Checked-in [WebP derivatives](../public/maps/) work offline. The oblate surface, blended atmosphere, terminator, colors and star field form a composite. Stars are generated decorative points.

## Orbital data

- [CelesTrak](https://celestrak.org/NORAD/elements/) GP mean elements and selected SATCAT fields are ingested into the user's private cache. See [coverage, terms and recovery](providers.md). No public catalog is embedded in the bundle or test fixtures.
- The [Skyfield Earth satellites example](https://rhodesmill.org/skyfield/earth-satellites.html) supplies the historical ISS elements. The independent expected values in [iss-check.json](../apse-brief/iss-check.json) are read by tests. The software never reads expected vectors to construct a trajectory.
- The [Vallado SGP4 verification data](https://celestrak.org/publications/AIAA/2006-6753/) are included for testing with the [source distribution notice](../tests/physics/python-sgp4.LICENSE). The [accuracy note](accuracy.md) explains provenance and tolerances.
- All demonstration populations, owner labels in the demo and scale fixtures are generated. The ISS analogue in the synthetic demo is fictional. LeoLabs data and services are absent.

## Study material

Space Foundation’s *The Space Briefing Book* (2019), supplied as the Space 101 study PDF, informs the six chapters of the [field guide](study.md). The lessons reference the PDF’s page numbers. The course, interactive diagrams, quiz questions and glossary are written for APSE. Neither the original PDF nor its page images are part of the app. The [lesson files](../src/study/content/) include individual links for further reading.

The [orbit rules](orbit-regimes.md) and [attribution notes](attribution.md) list other sources and explain where APSE uses approximate criteria or incomplete evidence.

## Software and type

[Geist Sans](../public/licenses/geist.txt) and [Geist Mono](../public/licenses/geist-mono.txt) are local Latin variable WOFF2 files distributed through Fontsource under the SIL Open Font License. [Bundled software notices](../public/licenses/third-party.txt) cover React, React DOM, Scheduler, Lucide React, Three.js and satellite.js. Regenerate after updating dependencies with `node scripts/notices.mjs --write`.

The [Node LTS schedule](https://nodejs.org/en/about/previous-releases), [npm releases](https://github.com/npm/cli/releases), [React versions](https://react.dev/versions), [Vite guide](https://vite.dev/guide/), [Three.js releases](https://github.com/mrdoob/three.js/releases) and [satellite.js releases](https://github.com/shashwatak/satellite-js/releases) informed the pinned toolchain. Deterministic browser checks use [Playwright](https://playwright.dev/) and [axe-core](https://github.com/dequelabs/axe-core). The local CI definition pins the upstream [checkout](https://github.com/actions/checkout/releases/tag/v7.0.1) and [setup-node](https://github.com/actions/setup-node/releases/tag/v7.2.0) actions.
