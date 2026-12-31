# Inside LEO to GEO

The [scene log](index.json) records the catalog edition, simulation time and object count for each view. Run `npm run capture` after building to replace the production screenshots and log. Chromium captures CSS pixels at desktop DPR 1 and emulated phone DPR 2. The capture clock starts at publication and advances, with explicit simulation seeks for comparisons. The stale case offsets the wall clock by eight hours. No external service is contacted. Without a public cache the script uses the installed demo and skips the delayed public transfer.

## Inspect an earlier orbit

On 31 December 2026 the directory still listed Electron stage **101779** as 2026-293B after the latest orbit file dropped the number. Open **Data sources → Saved editions** to compare publications. From the unplaced directory record, choose **Check earlier editions** and then **View earlier orbit**. The atlas pauses at the older element epoch. **Latest** returns to the current catalog. A new publication can rotate older orbits out of the local cache.

| [Compare two editions](history-editions.webp) | [Inspect the stage](history-orbit.webp) |
|---|---|
| ![Three saved public files and the counts of newer, older and unchanged epochs](history-editions.webp) | ![Electron stage at its earlier element epoch with the modeled altitude and return control](history-orbit.webp) |

The [360 px directory](history-phone-directory.webp), [paused phone view](history-phone-orbit.webp) and [earlier ranking counts](history-phone-ranks.webp) show the same sequence. The [browser record](../results/public-history-ui.json) checks publication IDs, timestamps, positions and the subsequent offline copy. The [service record](../results/public-history-service.json) includes response times and the [change audit](../results/public-orbit-changes-bulk.json) describes the independent comparison.

## Follow one count from the catalog to the globe

On 30 December 2026 the public feed contained 2,228 rocket bodies with orbital elements. At publication 2,227 had a valid modeled position. The directory listed 87 additional bodies with no usable elements. In Rankings, choose **Rocket bodies** and use either **View rocket bodies on atlas** or **+87 unplaced**. The count changes with the data.

| [Tracked stages](catalog-stages.webp) | [Modeled at this time](catalog-orbits.webp) |
|---|---|
| ![Rankings showing tracked stages, the time limit and the link to unplaced records](catalog-stages.webp) | ![Modeled rocket bodies across all orbital heights](catalog-orbits.webp) |
| [An inactive payload population](catalog-inactive.webp) | [A fragment and its parent stage](catalog-fragment.webp) |
| ![Tracked payload counts by SATCAT activity](catalog-inactive.webp) | ![Evidence for assigning a fragment to a rocket stage](catalog-fragment.webp) |

Compare the [directory](catalog-directory.webp), [unplaced records](catalog-unplaced.webp), [dated mission evidence](catalog-history.webp) and [debris parents](catalog-parents.webp). The 360 px phone views cover [stages](catalog-phone-stages.webp), [atlas](catalog-phone-orbits.webp), [unplaced](catalog-phone-unplaced.webp), [inactive](catalog-phone-inactive.webp), [debris](catalog-phone-parents.webp), [parent stage](catalog-phone-fragment.webp), [directory](catalog-phone-directory.webp) and [history](catalog-phone-history.webp).

Run `npm run capture -- --catalog` with the production build and a verified public cache to recreate this section and its [scene log](catalog-index.json). The log's `count` is the underlying atlas selection, which stays in place while you browse a different group in Rankings or Directory. See the [catalog totals](../results/world-catalog.json) for the full population. That command leaves the earlier gallery intact. No provider calls are made during capture.

The [31 December checks](../results/public-latest-journeys.json) used the 00:44 UTC publication. The [desktop view](latest-stages.webp) ranks rocket bodies by country. The [360 px phone view](latest-stage-phone.webp) shows 605 debris objects linked to CZ-6A Y2 Stage 2, NORAD 54236. The [debris parent ranking](latest-parents.webp) links 7,346 of the 10,456 tracked debris records to 100 spacecraft and rocket stages. The remaining 3,110 have no supported parent. A parent link identifies the likely source of a piece. It does not assign responsibility for the event.

## Follow a fragment through a catalog update

Search for **#32210** in Directory. This piece of Fengyun 1C illustrates the difference between identifying an object and predicting its position.

| [Before the update](recovery-listed.webp) | [After the update](recovery-inspect.webp) |
|---|---|
| ![NORAD 32210 listed with its parent spacecraft and no usable orbital elements](recovery-listed.webp) | ![The same object selected as a red debris marker with four orbit tags and an altitude profile](recovery-inspect.webp) |

Both editions identify the parent spacecraft as NORAD 25730. At 21:09 UTC there were no usable elements for the fragment. The 22:44 UTC release supplied them. In the [new directory record](recovery-tracked.webp), choose **Inspect**. The tags describe separate properties. **LEO** describes altitude. **Polar** and **Retrograde** describe inclination and direction. **SSO** means that the model estimates a drift close to the Sun-synchronous rate. Debris can inherit that orbit from a spacecraft without performing any controlled mission.

The [phone directory](phone-recovery-listed.webp), [updated record](phone-recovery-tracked.webp) and [phone inspector](phone-recovery-inspect.webp) show the same identity. The [capture log](recovery-index.json) records the real local editions, a shared test clock set to 23:08:56 UTC on 30 December 2026, and the modeled instants. [The automatic update](../providers.md#the-next-automatic-update) explains how three objects became trackable.

## Explore a fleet or study a mission

| [Countries](rankings.webp) | [Companies](companies.webp) |
|---|---|
| ![Countries by count, with unmatched rows and category counts](rankings.webp) | ![Company links and the orbital distribution of a fleet](companies.webp) |

| [Orbit lab](study.webp) | [Spacecraft systems](hardware.webp) | [Observer geometry](link.webp) |
|---|---|---|
| ![Study orbit families](study.webp) | ![Select satellite components](hardware.webp) | ![Compare range and elevation](link.webp) |

Compare [fragments by original spacecraft](parents.webp) on desktop or [on a phone](phone-parents.webp). The [debris inspector](debris.webp) shows the selected fragment’s orbit tags. Expand the source line to see what LEO to GEO knows about its parent. Compare that example with [the association rules](../attribution.md) and the [study guide](../study.md).

| [Phone rankings](phone-rankings.webp) | [Phone study](phone-study.webp) | [Phone debris](phone-debris.webp) |
|---|---|---|
| ![Rankings on a phone](phone-rankings.webp) | ![Ground track switch below the orbit choices](phone-study.webp) | ![Selected fragment with orbit tags and parent](phone-debris.webp) |

## Find the ISS

![LEO to GEO at 16:02 UTC with the station over the Indian Ocean, altitude plot at right and a time ruler below](iss.webp)

At 1440 × 900, compare the [overview](overview.webp), [station](iss.webp), [ground trace](track.webp) and [synthetic offline view](demo.webp). The thin blue edge is brightest on the illuminated side. The Nile and Arabian Peninsula remain recognizable after dark. The cloud and city images are [dated composites](../credits.md). The solar direction changes with simulation time. A [frozen comparison](../results/browsers.json) of the asynchronous bitmap path with the fallback image loader checked 780,300 color channels per engine. None differed by more than 12 out of 255.

Compared with the desktop reference, the selected view keeps the 58 px header, a 72 px deck and a 326 px inspector. The 3D globe center shifts to about 44% of the width. A source badge, orbital epoch, UTC date and separate ground trace make the model readable. The path follows the orbit supplied by the loaded elements. Its visible length and tilt vary with camera and time.

The [hardware silhouettes](../object-art.md) are intentionally larger than the points in the reference. The densest shells still look nearly continuous at phone overview scale. Zoom separates nearby objects and brings out the solar arrays, engine bells and irregular fragments. An early expanded sheet showed a nearly white globe under the overlapping markers. The current view reduces their combined brightness and adds an edge to the flight path so coastlines and the orbit remain readable. Marker dimensions and touch targets stay the same.

In a live local check of the cached public snapshot during development, a pointer hover over North America marked STARLINK-31412. Selecting a cluster on the 390 × 844 layout offered IRIDIUM 33 DEB and IRIDIUM 142 in order of proximity. After selecting 35806, the marker and three-day element-age warning stayed visible at 360 × 800. Resizing to 1280 × 720 preserved follow mode and the selected ID. [Automated checks](../../tests/browser/markers.spec.ts) measure the silhouette and test mouse and touch offsets on both renderers. [A separate test](../../tests/browser/graphics.spec.ts) pans the ring into a screen edge and recenters it without changing playback.

## Filter a shell of orbits

| [Before filtering](overview.webp) | [Preview 500–600 km](altitude.webp) | [Apply the band](isolated.webp) |
|---|---|---|
| ![LEO scope](overview.webp) | ![Altitude histogram with the selected band highlighted](altitude.webp) | ![Filtered globe with the context removed](isolated.webp) |

The desktop and phone views apply the same 500–600 km filter at 13:23 and 06:26 UTC respectively. The totals can differ as objects move into and out of the band. Compare `overview` with `altitude` and `phone` with `phone-altitude` in the [scene log](index.json) for the exact counts. The filter uses instantaneous WGS84 heights. The draft view keeps other objects faint. Committing removes them from picks and the list. Earlier captures showed the highlighted population fading over bright land and two axis labels colliding. The revised point emphasis retains the category colors, and the unit now sits in the heading.

## Use a phone

| [390 × 844](phone-altitude.webp) | [360 × 800](phone-iss.webp) | [Expanded sheet](phone-expanded.webp) |
|---|---|---|
| ![Phone altitude bounds and matching objects](phone-altitude.webp) | ![Phone showing the ISS above its inspector](phone-iss.webp) | ![Expanded details and chart above time strip](phone-expanded.webp) |

The [mobile overview](phone.webp) leaves the whole shell visible. The half sheet reserves room for source age, the sample instant, keyboard input and a 44 px action row. The chart stays reachable in the expanded sheet. An [archived capture](https://github.com/MohamadAlsyouf/LEO-intelligence-platform/blob/705eda69c57f14748817b49b8e3da4409de45496/docs/results/experiments/phone-reveal-before.webp) shows a recenter button covering the marker. When the selected ring reaches the edge, **Reveal object** now appears in the inspector header. It keeps the clock, selected ID and Follow setting intact. The label flips sides to clear the edge. In full-height and large-text panels the source summary also appears in the scrollable content. On short landscape screens the inspector becomes a side drawer.

Review covered 200% text, the 720 × 450 viewport equivalent to 200% zoom on a 1440 × 900 display, and rotation to 800 × 360. Fixes included measuring virtual rows, keeping browser zoom shortcuts available, sizing landscape controls for touch and giving the path a consistent CSS thickness across pixel ratios. Touch emulation cannot establish comfort, thermal behavior or GPU capacity on a physical phone.

## Legibility over terrain

The [axe scans](../results/browsers.json) left contrast over dynamic graphics for review. [Close zoom over North Africa and Greenland](../results/experiments/contrast-before.json) exposed 68 text or icon regions with low samples. A soft shade now appears behind the floating controls at close zoom. Testing the fix caught an obscured mobile toolbar and one weak sample on a tracked polar object's ID. The toolbar now sits above the shade and the projected label has a tighter shadow.

`npm run verify:contrast` measures the same 11 views and two polar follow views. The [probe](../../scripts/contrast.ts) freezes the synthetic scene, renders black and white ink to locate stroke interiors, then removes the ink to sample the actual background including shadows. It checks CSS colors against [4.5:1 for ordinary text and 3:1 for large text](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), with a 3:1 target for icons. [All 366 sampled regions](../results/contrast.json) passed in Chromium. These checks cover specific viewpoints and controls. A full screen reader review and formal accessibility audit remain outside the measured evidence.

## Motion, ground view and recovery

![Six views during a search selection with a hidden station, from Enter to a stationary camera](motion.webp)

Read the contact sheet left to right, then down. The inspector opens immediately. The station stays hidden behind Earth until it clears the horizon. The `motion` entry in the [scene log](index.json) gives each frame’s start time in milliseconds after the search command and records whether the camera was moving. [Follow](follow.webp) centers the subject. See the [frame timing measurements](../performance.md) for the separate performance benchmark.

- [Sky plot](sky.webp) and [two geometric passes](passes.webp) show the historical ISS at its first peak over the Skyfield example observer. A hollow cyan ring keeps the observer visible beside the illustrated station. The model puts the ISS in eclipse.
- [Loading](loading.webp) continues the dated synthetic scene while a delayed local public response arrives. [Stale](stale.webp) marks the snapshot age independently of playback. Tighter spacing now keeps both the source line and the element epoch in view at 1280 × 720 with the age warning.
- [Empty](empty.webp) offers a reset without hiding the planet. [Forced 2D mode](ground-map.webp) retains local picking, search, the moving surface trace and the time controls without WebGL.
