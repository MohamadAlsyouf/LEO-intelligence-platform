# Orbital model and verification

LEO to GEO is an educational orbit explorer. The points are predictions from mean elements. Visual proximity does not establish conjunction risk or safety. A maneuver, drag change or old element set can move the real object far from the drawing.

## What the numbers mean

- **Time and provenance.** In-memory instants are UTC Unix milliseconds, including fractional milliseconds where available. A source refresh, an individual element epoch and the simulation clock are different instants. The [display policy](../src/core/policy.ts) marks a public snapshot stale after six hours and limits modeled states to ±14 days from each element epoch. These are product cutoffs. Accuracy can deteriorate much sooner.
- **Propagation.** [satellite.js 7.2.0](https://github.com/shashwatak/satellite-js/releases) initializes the normalized Earth / TEME / UTC / SGP4 OMM with [json2satrec](https://shashwatak.github.io/satellite-js/docs/initialization). The adapter reconstructs the calendar offset from the Julian date and preserves the smaller fractional day for the elapsed minutes. [SGP4](https://shashwatak.github.io/satellite-js/docs/propagation) uses improved mode and native WGS72 gravity for near-Earth and deep-space orbits. The TEME position is in km. The magnitude of the TEME velocity is inertial speed in km/s. The adapter suppresses errors, non-finite states, decay flags and underground positions. Failed buffer slots are invalidated.
- **Mean quantities.** For mean motion *n* in revolutions per day, approximate period *P* is 1,440 / *n* minutes. Semimajor axis *a* is the cube root of μ × (60*P* / 2π)², with μ = 398,600.8 km³/s². Approximate perigee and apogee are *a*(1 ∓ *e*) − 6,378.135 km. These estimates use the supplied mean elements. Instantaneous height can fall outside those bounds.
- **Earth and altitude.** LEO to GEO [rotates TEME by GMST](https://shashwatak.github.io/satellite-js/docs/transforms), approximating UT1 with UTC and omitting polar motion. Earth-fixed (x, y, z) in km maps to (x, z, −y) / 6,378.137 in the right-handed scene. Geographic latitude is geodetic, longitude is east-positive and height is along the WGS84 normal. Height excludes terrain. The histogram computes the same quantity from the interpolated population using three iterations on the normal's sine. The independent direct calculation uses the library's geodetic conversion. Both stay finite at the poles.
- **Paths.** Each orbit vertex comes from propagation at its own time. Using the display time for the rotation of the whole TEME curve approximates an inertial trajectory over a short window. The ground trace instead rotates each state at its own time and projects it onto the oblate surface. A small visual depth offset prevents flicker. The sampler probes midpoints, prioritizes the largest errors in both curves, and refines eclipse transitions within a bounded sample budget. A failed probe suppresses that curve. The selected marker comes from direct propagation.
- **Lighting.** The [solar model](https://shashwatak.github.io/satellite-js/docs/sun-and-shadow) supplies an approximate geocentric equatorial vector in AU at simulated UTC. It is treated as aligned with TEME for this educational view. The globe receives the Earth-fixed direction. The eclipse calculation receives the Sun in AU and the spacecraft in TEME km. It uses a spherical shadowing Earth. The ruler brackets 50% solar obscuration. The library documents the solar approximation for 1950–2050. Outside those years treat the lighting as illustrative.
- **Local sky.** Geodetic coordinates and ellipsoid height determine the observer. [Topocentric angles](https://shashwatak.github.io/satellite-js/docs/transforms) give azimuth clockwise from north and elevation above the mathematical horizon. Range is slant distance. The pass finder samples every 20 seconds, refines local extrema with golden-section search to a 5 ms bracket, and bisects threshold crossings to 1 ms. It checks for grazing events between grid points. The reported peak is the highest point within each visible interval inside the query window. An absent rise or set is clipped by the window. Bracket sizes describe numerical resolution. Terrain, refraction, cloud, brightness and optical visibility are outside the model.
- **Pass coverage.** The [pass search](../src/physics/passes.ts) flags a window as incomplete if any sampled position or refined elevation is unavailable. It retains events in valid intervals and drops events that span a detected gap. An empty result establishes no modeled passes above the threshold only when coverage is complete. Brief failures between probes can escape detection.

## Reproduce the checks

```sh
npm test -- tests/physics
node --import tsx tests/physics/report.ts
```

The tests run offline. The report command regenerates [raw verification residuals](results/physics.json) and the [display report](results/physics-display.json). The fixtures stay outside the browser build.

The same reports were regenerated after an isolated installation using Node 22.24.0. All numerical and sample fields matched the Node 22.12.0 results. The only difference was the reported Node version.

### Vallado verification

Following [CelesTrak’s verification guide](https://celestrak.org/software/tutorials/sgp4-verification.php), the primary comparison uses signed minutes from epoch with no Earth rotation or time conversion. The second check sends the same instants through LEO to GEO’s UTC adapter. Both compare 3D Euclidean errors against the published [Vallado, Crawford, Hujsak and Kelso verification package](https://celestrak.org/publications/AIAA/2006-6753/).

| Check | Maximum position error | Maximum velocity error |
|---|---:|---:|
| Signed-minute SGP4 | 1.171 × 10⁻⁷ km | 8.529 × 10⁻¹⁰ km/s |
| UTC adapter | 4.958 × 10⁻⁷ km | 8.529 × 10⁻¹⁰ km/s |
| Test ceiling | 1 × 10⁻⁶ km direct, 3 × 10⁻⁶ km UTC | 5 × 10⁻⁹ km/s |

The 33 case blocks include 666 valid vectors, 29 backward samples, highly eccentric orbits, resonances and seven expected propagation failures. All seven were suppressed and matched the [reference error sequence](https://github.com/brandon-rhodes/python-sgp4/blob/8e234f81a93b226689a8b67d80a4f1a82be7439b/sgp4/tests.py#L583-L612). Of the valid vectors, 588 pass through the normalized OMM path. Three altered input pairs numbered 33333–33335 fail checksum validation as intended. Only the low-level verification test passes those special cases to the library's TLE parser. Case 33334 failed at initialization and its repeated previous output row is excluded from the vector count.

Published positions have eight decimal places in km and velocities have nine in km/s. The thresholds allow rounding, differences in floating-point trigonometry over the 1.84-million-minute stress case and the finite precision of Unix milliseconds. They measure implementation agreement. They say nothing about actual spacecraft position accuracy.

The unchanged [TLE fixture](../tests/physics/SGP4-VER.TLE) and [reference output](../tests/physics/tcppver.out) were obtained from [python-sgp4 at revision 8e234f8](https://github.com/brandon-rhodes/python-sgp4/tree/8e234f81a93b226689a8b67d80a4f1a82be7439b/sgp4). The [MIT license](../tests/physics/python-sgp4.LICENSE) is included.

### Historical ISS

The January 2014 demo uses the historical TLE published by Brandon Rhodes in the [Skyfield Earth satellites example](https://rhodesmill.org/skyfield/earth-satellites.html). Only the orbit inputs ship with the demo. The test reads the independent [ISS fixture](../leo-to-geo-brief/iss-check.json), including the Bluffton observer and expected events, from disk.

| Check | Measured | Ceiling |
|---|---:|---:|
| Azimuth error | 0.00192° | 0.1° |
| Elevation error | 0.000171° | 0.1° |
| Slant range error | 0.0290 km | 2 km |
| Passes above 30° on 23 January UTC | 2 | Exactly 2 |
| Largest error across six rise, peak and set times | 0.466 s | 5 s |

The first pass was in shadow and the second sunlit, matching Skyfield. Separate tests cover a grazing pass, a short eclipse, a continuous interval with multiple culminations, no pass, missing data, and clipped boundaries. [Coverage checks](../tests/physics/passes.test.ts) contrast a fully modeled day with no ISS pass at the North Pole against Vallado case 28872. That case includes a valid pass before an interior propagation gap and a wholly unavailable interval from 55 to 60 minutes after epoch.

### Display interpolation

The deterministic check uses both production intervals, 20 seconds for up to 60,000 objects and 30 seconds above that. It compares both with direct SGP4 at ¼, ½, ¾ and five seeded random fractions. It exercises the production buffer layout and cubic weights, models Float32 vertex operations and projects through the overview camera at 1440 × 900 CSS px. A physical GPU may fuse operations differently. These are arithmetic residuals, separate from rasterization and performance measurements.

| Population | Samples | p99 position | Maximum position | Maximum visible screen error |
|---|---:|---:|---:|---:|
| 20 s · 4,096 seeded LEO plus 256 eccentric LEO | 34,816 | 1.188 m | 2.452 m | 0.000143 px |
| 20 s · 256 higher orbits, including transfers | 2,048 | 6.602 m | 10.516 m | 0.000100 px |
| 30 s · Same LEO population | 34,816 | 1.342 m | 3.545 m | 0.000187 px |
| 30 s · Same higher orbits | 2,048 | 6.950 m | 9.329 m | 0.000098 px |

No position exceeded 100 m. The largest WGS84 height residual in LEO was 0.963 m at 20 seconds and 1.403 m at 30 seconds. At these instants the 500–600 km filter and visibility checks agreed with direct propagation for every sample. A point extremely close to a threshold can still change sides under finite precision. Additional tests cover 10,000 finite sight lines, both hemispheres, oblate tangency, poles, named coastlines, the antimeridian and noon versus midnight.

### Vertex readback and replay

`npm run verify:gpu` runs a [standalone WebGL2 probe](../scripts/gpu-probe.ts) in Chromium, Firefox and WebKit. The probe compiles the production point material with two extra outputs. Transform feedback reads back the Earth-fixed position and clip coordinates before rasterization. The same direct SGP4 comparison then runs on those values. [Per-engine results](results/vertices.json) include the renderer reported by each browser. All engines ran on the same Windows machine. Browser strings can be anonymized.

| Population | Positions per engine | p99 position | Maximum position | Largest visible projection error |
|---|---:|---:|---:|---:|
| 20 s · LEO | 34,816 | 1.058 m | 2.240 m | 0.000121 CSS px |
| 20 s · Higher orbits | 2,048 | 6.263 m | 10.516 m | 0.000075 CSS px |
| 30 s · LEO | 34,816 | 1.186 m | 3.237 m | 0.000175 CSS px |
| 30 s · Higher orbits | 2,048 | 6.256 m | 8.778 m | 0.000073 CSS px |

The largest LEO residual occurred for synthetic ID 880000048 in both sets, 79.02% into a 20 s interval and 25% into a 30 s interval. The largest high-orbit residuals came from 800000285 at 2.80% of a 20 s interval and 800000045 at 25% of a 30 s interval. No visibility or altitude-filter classification changed. This tests the mathematics up to the vertex output. Pixel coverage, contrast and finger selection are separate visual and browser checks.

`npm run verify:orbit` follows the historical ISS with the ground trace enabled. The [replay](results/orbit.json) covered one 5,574.86 s model period at 61.94× in 90.04 s. The marker stayed in view for all 14,828 samples, including 9,095 in light and 5,733 in shadow. Each sampled chart value and ruler value agreed within 0.489 ms of the direct marker, with identical displayed seconds. Playback paused at the period end and returned exactly to the anchor.
