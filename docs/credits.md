# Sources and credits

The [LeoLabs Low Earth Orbit Visualization](https://platform.leolabs.space/visualization) inspired LEO to GEO. This independent educational atlas uses no LeoLabs tracking data or services. The project’s original code and documentation are available under the [MIT License](../LICENSE). Third-party materials retain their own terms.

## Orbital data

LEO to GEO matches records by NORAD catalog number. When two sets of orbital elements describe the same object, LEO to GEO [keeps the set with the later epoch](../src/catalog/gp.ts). The server caches public data locally. See [coverage, update policy and recovery](providers.md).

| Source | How LEO to GEO uses it |
| --- | --- |
| USSPACECOM via [Space-Track.org](https://www.space-track.org/documentation) | Orbital elements delivered through [SatTrack’s *Objects in orbit now*](https://www.sattrackapp.com/data/objects) dataset. |
| [CelesTrak GP](https://celestrak.org/NORAD/elements/) and [Supplemental GP](https://celestrak.org/NORAD/elements/supplemental/) | LEO to GEO requests general perturbations (GP) data by [group and object name](https://celestrak.org/NORAD/documentation/gp-data-formats.php). It identifies supplemental elements separately when SatTrack flags them. |
| [CelesTrak SATCAT](https://celestrak.org/satcat/satcat-format.php) | The satellite catalog supplies object types, [owner codes](https://celestrak.org/satcat/sources.php) and payload status. Directory records without usable elements have no modeled position. |
| [General Catalog of Artificial Space Objects](https://planet4589.org/space/gcat/) (GCAT) | The atlas uses selected mission dates and parent links to interpret payload history and identify the sources of debris. |

**GCAT adaptations.** The [mission dates](../src/catalog/mission-ends.json) and [debris evidence](../server/providers/gcat-evidence.json) adapt the December 29, 2026 release of GCAT, © 2020–2026 Jonathan McDowell, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). LEO to GEO filters the source records, checks object identities and condenses the fields into two reference tables. The [provider guide](providers.md#dated-mission-and-debris-evidence) documents those changes and how to reproduce them.

**Citing a snapshot.** Open the source badge and record the content ID, retrieval times and simulation time in UTC. For snapshots that include [Francis Nwobu’s SatTrack](https://www.sattrackapp.com/about), use the displayed release ID to find the matching [dated export](https://www.sattrackapp.com/data/api) and its `citation` field. The latest download can change.

SatTrack also credits Jonathan McDowell’s [General Catalog of Artificial Space Objects](https://planet4589.org/space/gcat/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) for launch, owner and mission details, and Dr. T. S. Kelso’s CelesTrak for constellation groups. LEO to GEO’s [importer](../server/providers/expanded.ts) selects orbital and identity fields. The [ranking rules](attribution.md) explain how LEO to GEO associates objects with organizations and debris with parent spacecraft.

## Examples and verification

- **Historical ISS.** Brandon Rhodes’ [Skyfield Earth Satellites example](https://rhodesmill.org/skyfield/earth-satellites.html) supplies the January 2014 [orbital elements](../src/physics/historical.ts), observer site and reference times. The [README chart](iss-passes.svg) plots LEO to GEO’s [calculated elevations](../tests/physics/reference.ts) between the two 30° crossings of each pass. The [expected values](brief/iss-check.json) are used only for comparison.
- **SGP4.** The [verification cases from Vallado, Crawford, Hujsak and Kelso](https://celestrak.org/publications/AIAA/2006-6753/) come from [python-sgp4](https://github.com/brandon-rhodes/python-sgp4). See the [distribution notice](../tests/physics/python-sgp4.LICENSE) and [source revision and accuracy checks](accuracy.md#vallado-verification).
- **Synthetic demo.** LEO to GEO [generates](../src/core/generate.ts) the population, owner labels and scale fixtures. The demo’s ISS is fictional. Choose **Historical ISS · 2014** to replay the Skyfield example.

## Tracked objects

See [Object artwork](object-art.md) for the original illustrations, classification rules and generation prompt. The symbols represent hardware types at an exaggerated size.

## Earth

NASA Earth Observatory provides the three equirectangular inputs. See [NASA Earth Science's use and credit guidance](https://science.nasa.gov/earth/faq/). None of the following maps represents real-time weather or land use.

| Layer | Original | LEO to GEO treatment |
| --- | --- | --- |
| Day | [Blue Marble Next Generation, August 2004 with topography](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/), NASA Earth Observatory, Reto Stöckli | Surface color with relief, deeper ocean, glint and solar shading |
| Night | [Black Marble 2016 color, 3 km](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/), NASA Earth Observatory, Suomi NPP VIIRS | An illustrative warm emission map attenuated on the sunlit side |
| Clouds | [The Blue Marble, 2002](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/), NASA Earth Observatory, Reto Stöckli and Robert Simmon | Static combined cloud mask, switchable in Layers |

[The optional conversion script](../scripts/earth.mjs) names each source file. It reuses local originals under the ignored cache and downloads missing originals only when invoked manually. It resizes to 1,024 × 512 for entry, 4,096 × 2,048 for refined day and night, and 2,048 × 1,024 for refined clouds. Checked-in [WebP derivatives](../src/public/maps/) work offline. The oblate surface, blended atmosphere, terminator, colors and star field form a composite. Stars are generated decorative points.

## Study material

The [acronym flashcards](study.md#study-acronyms) draw on the April 2024 LeoLabs handout *You Are Speaking My Language…*. The [study entries](../src/study/content/acronyms.json) identify the relevant pages and include explanations for the atlas.

Space Foundation’s [*The Space Briefing Book* (2019, PDF)](https://www.spacefoundation.org/wp-content/uploads/2019/10/SpaceFoundation_Space101.pdf) informs the six chapters of the [field guide](study.md). The lessons reference the PDF’s page numbers. The course, interactive diagrams, quiz questions and glossary are written for LEO to GEO. Neither the original PDF nor its page images are part of the app. The [lesson files](../src/study/content/) include individual links for further reading.

The [orbit rules](orbit-regimes.md) and [attribution notes](attribution.md) list other sources and explain where LEO to GEO uses approximate criteria or incomplete evidence.

## Software and type

[Geist Sans](../src/public/licenses/geist.txt) and [Geist Mono](../src/public/licenses/geist-mono.txt) are local Latin variable WOFF2 files distributed through Fontsource under the SIL Open Font License. [Bundled software notices](../src/public/licenses/third-party.txt) cover React, React DOM, Scheduler, Lucide React, Three.js and satellite.js. Regenerate after updating dependencies with `node scripts/notices.mjs --write`.

The [Node LTS schedule](https://nodejs.org/en/about/previous-releases), [npm releases](https://github.com/npm/cli/releases), [React versions](https://react.dev/versions), [Vite guide](https://vite.dev/guide/), [Three.js releases](https://github.com/mrdoob/three.js/releases) and [satellite.js releases](https://github.com/shashwatak/satellite-js/releases) informed the pinned toolchain. Deterministic browser checks use [Playwright](https://playwright.dev/) and [axe-core](https://github.com/dequelabs/axe-core). The local CI definition pins the upstream [checkout](https://github.com/actions/checkout/releases/tag/v7.0.1) and [setup-node](https://github.com/actions/setup-node/releases/tag/v7.2.0) actions.
