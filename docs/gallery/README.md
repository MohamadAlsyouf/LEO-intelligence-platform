# Inside APSE

These 29 scenes come from the production build. The public views use the [09:25 UTC publication](../results/catalog.json) on 30 December 2026. Run `npm run capture` after building to replace the WebPs and [scene log](index.json). Chromium used CSS pixels at desktop DPR 1 and emulated phone DPR 2. The log identifies the exact edition in each scene. The capture clock starts at publication and advances, with explicit simulation seeks for comparisons. The stale case offsets the wall clock by eight hours. No external service is contacted. Without a public cache the script uses the installed demo and skips the delayed public transfer.

## Explore a fleet or study a mission

| [Countries](rankings.webp) | [Companies](companies.webp) |
|---|---|
| ![Countries by count, with unmatched rows and category counts](rankings.webp) | ![Company links and the orbital distribution of a fleet](companies.webp) |

| [Orbit lab](study.webp) | [Spacecraft systems](hardware.webp) | [Observer geometry](link.webp) |
|---|---|---|
| ![Study orbit families](study.webp) | ![Select satellite components](hardware.webp) | ![Compare range and elevation](link.webp) |

Compare [fragments by original spacecraft](parents.webp) on desktop or [on a phone](phone-parents.webp). The [debris inspector](debris.webp) shows both LEO and Polar for fragment 33773 from Iridium 33. Expand the source line to see how APSE identified the parent. Compare that example with [the association rules](../attribution.md) and the [study guide](../study.md).

| [Phone rankings](phone-rankings.webp) | [Phone study](phone-study.webp) | [Phone debris](phone-debris.webp) |
|---|---|---|
| ![Rankings on a phone](phone-rankings.webp) | ![Ground track switch below the orbit choices](phone-study.webp) | ![Selected fragment with orbit tags and parent](phone-debris.webp) |

## Find the ISS

![APSE at 16:02 UTC with the station over the Indian Ocean, altitude plot at right and a time ruler below](iss.webp)

At 1440 × 900, compare the [overview](overview.webp), [station](iss.webp), [ground trace](track.webp) and [synthetic offline view](demo.webp). The thin blue edge is brightest on the illuminated side. The Nile and Arabian Peninsula remain recognizable after dark. The cloud and city images are [dated composites](../credits.md). The solar direction changes with simulation time. A [frozen comparison](../results/browsers.json) of the asynchronous bitmap path with the fallback image loader checked 780,300 color channels per engine. None differed by more than 12 out of 255.

Compared with the desktop reference, the selected view keeps the 58 px header, a 72 px deck and a 326 px inspector. The 3D globe center shifts to about 44% of the width. A source badge, orbital epoch, UTC date and separate ground trace make the model readable. The path follows the orbit supplied by the loaded elements. Its visible length and tilt vary with camera and time.

The [hardware silhouettes](../object-art.md) are intentionally larger than the points in the reference. The densest shells still look nearly continuous at phone overview scale. Zoom separates nearby objects and brings out the solar arrays, engine bells and irregular fragments. An early expanded sheet showed a nearly white globe under the overlapping markers. The current view reduces their combined brightness and adds an edge to the flight path so coastlines and the orbit remain readable. Marker dimensions and touch targets stay the same.

In a live local check of the cached public snapshot during development, a pointer hover over North America marked STARLINK-31412. Selecting a cluster on the 390 × 844 layout offered IRIDIUM 33 DEB and IRIDIUM 142 in order of proximity. After selecting 35806, the marker and three-day element-age warning stayed visible at 360 × 800. Resizing to 1280 × 720 preserved follow mode and the selected ID. [Automated checks](../../tests/browser/markers.spec.ts) measure the silhouette and test mouse and touch offsets on both renderers. [A separate test](../../tests/browser/graphics.spec.ts) pans the ring into a screen edge and recenters it without changing playback.

## Filter a shell of orbits

| [Before filtering](overview.webp) | [Preview 500–600 km](altitude.webp) | [Apply the band](isolated.webp) |
|---|---|---|
| ![LEO scope](overview.webp) | ![Altitude histogram with the selected band highlighted](altitude.webp) | ![Filtered globe with the context removed](isolated.webp) |

At 13:23 UTC on 30 December 2026 the public scene has 1,560 matches among 18,844 modeled LEO objects. At 06:26 UTC on the same day the count is 1,522 out of 18,848. These are instantaneous WGS84 heights. The draft view keeps other objects faint. Committing removes them from picks and the list. Earlier captures showed the highlighted population fading over bright land and two axis labels colliding. The revised point emphasis retains the category colors, and the unit now sits in the heading.

## Use a phone

| [390 × 844](phone-altitude.webp) | [360 × 800](phone-iss.webp) | [Expanded sheet](phone-expanded.webp) |
|---|---|---|
| ![Phone altitude bounds and matching objects](phone-altitude.webp) | ![Phone showing the ISS above its inspector](phone-iss.webp) | ![Expanded details and chart above time strip](phone-expanded.webp) |

The [mobile overview](phone.webp) leaves the whole shell visible. The half sheet reserves more room than the mobile illustration for source age, the sample instant, keyboard input and a 44 px action row. The chart stays reachable in the expanded sheet. An [earlier capture](../results/experiments/phone-reveal-before.webp) showed a recenter button covering the marker. When the selected ring reaches the edge, **Reveal object** now appears in the inspector header. It keeps the clock, selected ID and Follow setting intact. The label flips sides to clear the edge. In full-height and large-text panels the source summary also appears in the scrollable content. On short landscape screens the inspector becomes a side drawer.

Review covered 200% text, the 720 × 450 viewport equivalent to 200% zoom on a 1440 × 900 display, and rotation to 800 × 360. Fixes included measuring virtual rows, keeping browser zoom shortcuts available, sizing landscape controls for touch and giving the path a consistent CSS thickness across pixel ratios. Touch emulation cannot establish comfort, thermal behavior or GPU capacity on a physical phone.

## Legibility over terrain

The [axe scans](../results/browsers.json) left contrast over dynamic graphics for review. [Close zoom over North Africa and Greenland](../results/experiments/contrast-before.json) exposed 68 text or icon regions with low samples. A soft shade now appears behind the floating controls at close zoom. Testing the fix caught an obscured mobile toolbar and one weak sample on a tracked polar object's ID. The toolbar now sits above the shade and the projected label has a tighter shadow.

`npm run verify:contrast` measures the same 11 views and two polar follow views. The [probe](../../scripts/contrast.ts) freezes the synthetic scene, renders black and white ink to locate stroke interiors, then removes the ink to sample the actual background including shadows. It checks CSS colors against [4.5:1 for ordinary text and 3:1 for large text](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), with a 3:1 target for icons. [All 366 sampled regions](../results/contrast.json) passed in Chromium. These checks cover specific viewpoints and controls. A full screen reader review and formal accessibility audit remain outside the measured evidence.

## Motion, ground view and recovery

![Six views during a search selection with a hidden station, from Enter to a stationary camera](motion.webp)

The contact sheet reads left to right, then down. The 1280 × 720 source frames started at about 62, 204, 354, 526, 685 and 836 ms after the search command. The inspector opens immediately. The station stays depth-hidden until it clears the horizon, is visible in the second frame and has settled by the fourth. [Follow](follow.webp) centers the subject. This is a visual sequence, separate from the [frame timing measurements](../performance.md).

- [Sky plot](sky.webp) and [two geometric passes](passes.webp) show the historical ISS at its first peak over the Skyfield example observer. A hollow cyan ring keeps the observer visible beside the illustrated station. The model puts the ISS in eclipse.
- [Loading](loading.webp) continues the dated synthetic scene while a delayed local public response arrives. [Stale](stale.webp) marks the snapshot age independently of playback. Tighter spacing now keeps both the source line and the element epoch in view at 1280 × 720 with the age warning.
- [Empty](empty.webp) offers a reset without hiding the planet. [Forced 2D mode](ground-map.webp) retains local picking, search, the moving surface trace and the time controls without WebGL.
