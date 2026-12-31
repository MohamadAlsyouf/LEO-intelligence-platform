# Production measurements

**12 of 12 lab targets passed.** On 31 December 2026 the 30,000-object profile became selectable in 1.96 s from a cold start. The public profile took 4.32 s to load 33,141 tracks and the 72,423-record directory from the local cache. Its first selectable demo points appeared after 0.85 s.

[Thresholds, distributions and checks](results/public-bench.json) · [Workloads](results/public-run/run.json) · [Earlier four-group run](performance-four-groups.md) · [First build](results/baseline/) · [Measurement history](results/README.md)

The [test host](results/public-run/environment.json) ran Windows 11, Node 22.12.0 and headless Chromium 161.0.8219.4 with Intel UHD Graphics via ANGLE D3D11, a Core i7-13620H and 15.7 GiB of RAM. A requested 60 Hz setting had no effect. The observed callback rate was about 165 Hz. The phone used a 390 × 844 emulated touch viewport and the desktop GPU. Native 60 Hz hardware, a physical phone and field web vitals remain unverified.

## Entry and transfer

The three expanded builds compared below used the same [22:44:38 UTC publication from 30 December](results/world-refresh.json). Later [catalog updates](providers.md#live-check-on-31-december-2026) stayed on the running local service. The table shows medians from three cold browser contexts and three warm reloads per dataset. A loopback proxy shared 20 Mbps with a 40 ms request delay across page and worker requests. Times are milliseconds from navigation. The [earlier four-group release](performance-four-groups.md#entry-and-transfer) took 2.35 s to make the same cold 30k fixture selectable. The [30k workload](results/public-run/entry-wire-br.json) transfers a seeded CSV. The [public workload](results/public-run/entry-public.json) loads the labeled demo while the full snapshot is in transit.

| Path | Textured globe | First selectable | Catalog ready | Body bytes to first pick | Body bytes to catalog |
|---|---:|---:|---:|---:|---:|
| 30k cold | 643.1 | 1,955.6 | 1,955.6 | 2,090,079 | 2,090,079 |
| 30k warm | 267.3 | 1,242.3 | 1,242.3 | 0 | 0 |
| 33,141 public tracks cold | 653.6 | 852.5 | 4,316.0 | 663,734 | 4,211,880 |
| 33,141 public tracks warm | 284.5 | 477.1 | 1,892.6 | 795 | 795 |

- Initial JS at gzip level 5 measured 301,897 bytes with the renderer and worker. The cold 30k page received 299,412 JS bytes, 223,944 for Earth textures, 50,536 for fonts, 13,470 for object art and 10,041 for the document, CSS and icon.
- The 30k CSV added 1,492,676 bytes. Estimated response headers brought the cold transfer to 2,094,502 bytes, **2,650 bytes below 2 MiB**. The estimate excludes requests and TLS. Small bundle changes can consume that margin.
- The public manifest added 795 bytes and the snapshot another 3,613,682. Full public readiness exceeds 2 MiB. The first pick uses the demo. By that point the three runs had transferred 0, 65,536 and 114,688 bytes of the public snapshot. These bytes count toward both transfer columns. Detailed Earth textures added 1,869,236 bytes later. Cold public p75 LCP was 856 ms and CLS was 0.003.

## Why startup changed

The [first full run](results/public-first-trial.json) missed one target. The [30k CSV](results/public-first-entry-wire.json) became pickable in 2,546.5 ms. The [larger public edition](results/public-first-entry-public.json) took 4,347.3 ms. Both profiles shared the same application code but received different files.

The browser now starts its catalog worker while preparing WebGL. A direct measurement found that decoding 39,282 directory rows in the final worker reply could block the page for 63 ms. Breaking that work into 39 messages brought the longest directory handler down to 3.7 ms across three instrumented launches. The app checks the total before switching catalogs. The [batch test](../tests/browser/public.spec.ts) exercises both sides of the 1,024-record boundary and an offline reload.

Reducing copies of orbital elements and loading orbit explanations on demand still left a 30k cold median of 2,511.0 ms. The [CSV reader](../src/catalog/csv.ts) now handles complete records as bytes arrive. It keeps unfinished fields together, even across a quoted line break or a split UTF-8 character. The next three cold starts measured 2,313.3, 2,169.6 and 2,096.0 ms. The warm median in that trial was 1,590.5 ms. A separate trial before the saved-edition controls reached 1,984.9 ms cold for the CSV and 4,076.4 ms for the public catalog. The main results above come from the full run.

The [diagnostic record](results/public-load-checks.json) includes the separate launches, earlier worker timings and the comparison before saved editions. For both datasets, the accepted rows, index, directory, manifest and both six-component position and velocity buffers matched the original build byte for byte. CPU load varied across runs. These timings show the observed change and cannot isolate a precise improvement for any one edit.

### Opening the full public edition

The [first full build after the CSV change](results/public-after-csv.json) met the synthetic target at 2,103.2 ms. The cold public load took 4,661.4 ms, up from 4,347.3 ms. Those tests used the same public snapshot, served as compressed JSON. Median transfer duration changed by only 2.3 ms. The delay after transfer grew by 326.8 ms.

The release compares the local and service editions before starting public work. It can prepare the public catalog while the demo starts. On a matching edition it verifies the stored bytes before deciding whether to use the network. In all three warm runs the app requested the manifest and made no snapshot request.

| Build | First snapshot request | Snapshot transfer | End of transfer to public ready | Cold public ready | Warm public ready |
|---|---:|---:|---:|---:|---:|
| [Initial](results/public-first-entry-public.json) | 838.2 | 1,529.0 | 1,935.1 | 4,347.3 | 2,293.5 |
| [After streaming CSV](results/public-after-csv.json) | 912.1 | 1,531.3 | 2,261.9 | 4,661.4 | 2,448.4 |
| [Release](results/public-run/entry-public.json) | 776.0 | 1,512.1 | 1,826.7 | 4,316.0 | 1,892.6 |

Times are independent medians in milliseconds. Request start and readiness are measured from navigation. The post-transfer interval includes decoding, validation, initialization, storage, orbital calculation and the first display update. The components can come from different runs, so their medians need not add up. The release cold trials ranged from 4,108.8 to 4,668.7 ms. Chromium reported five, five and four long main-thread tasks during startup. These are separate from the camera measurements after warmup.

## Camera, graphics and stress

Three runs of at least 30 seconds after warmup per row. Each used four draw calls. Submitted counts include hidden and back-side points. The public profile used the default LEO scope with 28,437 matches. Desktop used 1440 × 900 at DPR 1. The emulated phone used DPR 2 with the renderer at 1.8. Frame intervals use animation callbacks. Misses estimate skipped callbacks relative to the measured cadence. Worker delivery includes computation and transfer to the main thread. Automatic quality kept the public and both 30k views at their full configured resolution. It varied from 85% to 100% of desktop resolution at 100k and 1×, and held 100% at 60×.

| Workload | Submitted | Visible range | Frame ms p50 / p95 / p99 / max | Estimated misses | Worker compute / delivery p95 ms |
|---|---:|---:|---:|---:|---:|
| [Desktop 30k](results/public-run/camera-desktop.json) | 30,000 | 17,067–19,227 | 6.1 / 6.2 / 6.7 / 133.4 | 80 | 52.6 / 53.1 |
| [Phone 30k](results/public-run/camera-mobile.json) | 30,000 | 14,297–20,127 | 6.1 / 6.2 / 6.4 / 24.1 | 12 | 48.4 / 49.5 |
| [Public catalog](results/public-run/camera-public.json) | 33,141 | 15,530–19,172 | 6.1 / 6.2 / 6.5 / 42.4 | 26 | 59.5 / 60.4 |
| [100k at 1×](results/public-run/stress-1.json) | 100,000 | 46,449–75,483 | 6.1 / 6.2 / 6.8 / 24.3 | 73 | No handoff during run |
| [100k at 60×](results/public-run/stress-60.json) | 100,000 | 46,510–75,403 | 6.1 / 6.2 / 6.8 / 24.2 | 76 | 172.1 / 174.5 |

The three 30-second runs at 100k and 1× ended before the 40-second buffer turned over. A [separate measurement](results/public-delivery.json) repeated the same camera motion three times for 84 seconds per run after a three-second warmup. Across six deliveries the median was 197.8 ms and the maximum was 201.0 ms. Median worker computation was 194.4 ms. All 23,037 animation callbacks had positions. These longer runs averaged 91–92 callbacks per second, with a p95 of 18.3 ms and a p99 of 24.3–24.4 ms. Seven intervals exceeded 50 ms and the longest was 157.6 ms. Chromium reported four long tasks. The renderer used 70–100% of desktop resolution and kept all 100,000 objects submitted. Host load was uncontrolled. These measurements are separate from the table.

The camera runs logged 0 main-thread long tasks over 50 ms and 0 callbacks missing bulk positions. A separate [five-second Chromium trace](results/public-run/trace.json) contained 821 display events at 163.0 fps with p95 6.19 ms and p99 6.92 ms. The trace does not measure physical screen scanout.

## Selection, filtering and playback

The [30k interactions](results/public-run/interactions.json) use 30 samples per action. Selection starts at Enter on the focused search result. Filter and seek start at commit. The timing includes the next animation callback after a consistent scene. Reference runs used the same seed, GPU, browser, quality setting and viewport. System load can affect differences between runs. The original baseline predates the catalog expansion and used an earlier public edition. This comparison uses the seeded 30,000-object workload.

| p95 in milliseconds | First build | Expanded build | Target |
|---|---:|---:|---:|
| Desktop camera | 18.2 | 6.2 | 20 |
| Emulated phone camera | 30.3 | 6.2 | 40 |
| Selection | 59.1 | 42.4 | 100 |
| Filter | 47.9 | 31.9 | 150 |
| Seek | 119.3 | 98.9 | 500 |

The camera settled in 517.2 ms p95 from selection. In [36 bursts of nine seeks](results/public-run/stress-seeks.json) with 100,000 objects, the final bulk update took 360.7 ms p95 with a maximum of 367.6 ms. The largest direct marker delay within a burst was 66.5 ms.

### Ten-minute run

The [100k endurance test](results/public-run/soak.json) ran at 60× for 600.47 s and observed 97,938 callbacks. It recorded 0 stale selections, 0 wrong rates, 0 rate reductions and 1 main-thread long task of 54 ms. Bulk positions were pending on 1,526 callbacks. The 30 intentional seeks took 394.0 ms at p95 and 430.3 ms at most to restore bulk positions. There were no playback waits between seeks. Selection uses an independent propagation path.

Per-frame monitoring saw at most 1 population request and 3 analysis requests at once. Each of the 120 five-second samples had five geometries and four textures. Main-thread heap went from 73.51 to 73.63 MB and the population worker from 155.40 to 154.88 MB. These endpoints describe a single session.

### Waiting for positions after a seek

At 60×, 30 simulated seconds elapse in 500 ms. Loading a new time requires two sets of positions and velocities. The next calculation reuses one of those endpoints. A [previous 100k trial](results/public-interval-trial.json) showed six waits for bulk positions during playback. Five began 503–504 ms after a seek. The slowest handoff took 593.6 ms from the first observed frame without positions. The sixth wait began 106 ms after the measured run started. All six added up to 332.1 ms. The selected marker stayed synchronized.

For more than 60,000 objects the app now uses 40-second intervals. That gives the worker 667 ms for the same work at 60×. The [direct SGP4 comparisons](accuracy.md#display-interpolation) included 30, 35, 40 and 45 seconds. At 35 seconds the available time was shorter than that measured handoff. At 45 seconds one high-orbit position in the extended public test missed the reference by more than 100 m. The public catalog still uses 20 seconds.

The [first fast playback trials](results/public-playback.json) exposed a second limit. After a seek, all six 120× trials needed at least one additional wait. One slowed to 60×. The first new interval can now start a little ahead in the playback direction, based on measured worker time. The adjustment is limited to 200 ms of wall time. A pause, rate change or reversal cancels pending work for that forecast. No frame uses a point outside the calculated interval.

When the first 40-second build ran the same ten-minute workload, it still had [one 48.5 ms wait](results/public-interval-repeat.json). The initial work and the following calculation took about 716 ms together. The [intermediate comparison](results/public-playback-comparison-fast.json) only allowed a forecast at 120×. The final build also allows it at 60× when the measured calculation with 25% margin would take more than a quarter of an interval.

The [paired comparison](results/public-playback-comparison.json) used four sessions, first the earlier build, twice the revised one, then the earlier build again. Each session ran 12 trials of 2.5 seconds with 100,000 objects. The two directions are combined. Both builds used the 40-second span. Only the revised build could shift a fast seek. This comparison is separate from the full ten-minute run.

| Build and rate | Trials | First pair median / maximum in ms | Trials with additional waits | Total additional waits | Longest wait |
|---|---:|---:|---:|---:|---:|
| Earlier · 60× | 12 | 315.3 / 424.4 | 0 | 0 | — |
| Earlier · 120× | 12 | 300.1 / 563.8 | 12 | 12 | 139.5 ms |
| Revised · 60× | 12 | 330.3 / 442.4 | 0 | 0 | — |
| Revised · 120× | 12 | 315.1 / 387.8 | 2 | 2 | 90.9 ms |

At 120×, the number of trials with extra waits changed from 12 to 2. At 60×, neither version needed an extra wait. All 48 trials held their requested speed. No trial displayed an outdated selection or a point outside its interval. Signed UTC progress agreed with callback time multiplied by speed within 0.001 ms. The median wait for the first interval rose by 15 ms at both rates. Worker availability varies between runs.

The [earlier comparison](results/public-playback-comparison-early.json) used the first version of the revised scheduler. Two of its 60× trials had waits after the first pair. A separate busy-host session in the same file had waits at both speeds and one automatic speed reduction. A short seek can also return to the original interval before the new calculation arrives. The [worker checks](../tests/backpressure.test.ts) cover that case in both directions. The app uses the earlier pair while valid and promotes the new one when it extends coverage.

At exactly 14 days before and after epoch, the paused station and all 100,000 benchmark objects were available. One millisecond farther in either direction, no position appeared. The app kept the selected identity visible. To repeat one session after building, run `node --import tsx scripts/verify-playback.mjs`. It uses only the offline fixture and writes `.cache/large-playback.json`.

### Changing color on 100,000 objects

A [separate measurement](results/public-color.json) compared group, inclination and category changes at the same paused UTC. Reusing the existing sample reduced median time inside `Atlas.updateMembers` from 21.80 to 16.05 ms. The 95th percentiles were 27.00 and 23.10 ms across 36 measured changes per build. Four fresh Chromium pages also covered one warmup round per page. The color, height and membership arrays in all 84 updates matched the earlier build byte for byte. These timings exclude painting. The 54 ms task in the ten-minute run occurred while the inclination layer was active. That timing alone cannot identify the cause. Altitude, validity and time changes still trigger the necessary resampling.

## Checking long frame intervals

Two of the 14,775 desktop camera intervals exceeded 50 ms. They lasted 66.7 and 133.4 ms. The [build just before saved editions](results/public-parallel-bench.json) had desktop frame intervals as long as 169.8 ms despite zero main-thread long tasks in that workload. A second observer on that build recorded six more 30-second desktop camera runs alongside a 10 ms timer. See the [independent cadence recording](results/public-cadence.json).

All six runs had a 6.2 ms p95. The two intervals above 50 ms lasted 54.6 and 121.1 ms. During those intervals the timer ran six and thirteen times respectively. The longest timer interval was 20.7 ms. Chromium’s long animation frame records reported no blocking duration or attributed script for either gap. This rules out a single uninterrupted main-thread task covering either entire gap. It does not isolate the display, driver or browser scheduler as the cause. The additional instrumentation can affect scheduling. Those six runs remain separate from the release benchmark.

## Rankings, Field guide and Directory

Before the change, opening Rankings or the Field guide could take more than 350 ms on a local connection. The browser now renders a view as soon as its code arrives. You can cancel the download screen with the Cancel button or Escape. The [interruption tests](../tests/browser/load-views.spec.ts) also cover a failed import, moving focus and switching pages while waiting.

The [probe](../scripts/bench-views.mjs) ran on an unthrottled production service. It timed the click through the first animation frame after the first visible result. It checked horizontal overflow in sampled containers and the bounds of Rankings header buttons and selects and Directory toolbar selects. The first visit to each view was measured once per browser context. Each public context also opened Directory from Rankings. The same 33,138-track publication and seeded 100k fixture were used throughout. These timings exclude globe startup and physical presentation.

| Viewport and dataset | View | First median before → after, ms | Repeat median before → after, ms | Repeat p95 after, ms |
|---|---|---:|---:|---:|
| Desktop · public | Rankings | 388.7 → 239.9 | 71.3 → 83.3 | 100.8 |
| Desktop · public | Field guide | 365.1 → 170.3 | 92.8 → 98.4 | 118.4 |
| Desktop · public | Directory | 350.8 → 131.3 | 76.8 → 84.3 | 107.4 |
| Desktop · 100k | Rankings | 382.4 → 264.3 | 63.7 → 73.0 | 92.9 |
| Desktop · 100k | Field guide | 362.4 → 174.6 | 95.8 → 106.6 | 123.9 |
| Phone · public | Rankings | 360.4 → 151.9 | 41.5 → 42.5 | 68.0 |
| Phone · public | Field guide | 348.8 → 130.2 | 77.5 → 77.3 | 118.3 |
| Phone · public | Directory | 344.5 → 103.8 | 59.0 → 61.0 | 97.9 |
| Phone · 100k | Rankings | 349.4 → 219.3 | 44.0 → 43.4 | 62.2 |
| Phone · 100k | Field guide | 354.6 → 160.2 | 91.4 → 96.3 | 115.8 |

Each cell combines six first visits or 30 repeat visits. The [original](results/public-panels-before.json) and [revised](results/public-panels.json) trials used separate sessions. A second pair ran in reverse order, [revised](results/public-panels-repeat.json) then [original](results/public-panels-repeat-before.json). All 720 openings completed. Median times on the first visit fell by 31% to 70% across the ten comparisons. Repeat medians shifted by less than 13 ms in either direction. Individual times vary with ambient load.

## Opening saved editions

The [local service check](results/public-history-service.json) measured the first request to compare three retained files and two lookups using that same index. The release took 3,573 ms for the first scan, then 7 ms and 5 ms. It built the index only on request. Each large file was checked in a worker. During the scan the first manifest request took 145 ms. The longest subsequent manifest response took 24 ms.

In the original version, reading and validating the files on the server’s HTTP thread coincided with a 1,419 ms manifest response. Moving the scan to a worker still required copying large tables. The [current reader](../server/providers/editions.ts) transfers a compact identity index and discards it after two minutes or a file change. These are individual local samples with varying system load. They measure service response time separately from the [time to display a selected archived orbit](results/public-history-ui.json).

## Reproduce

To repeat the expanded run, install Playwright Chromium, run `npm run build`, then `npm run bench -- --catalog` and `npm run report:bench -- --catalog`. These commands use the local cache only. The public workloads require a verified snapshot. Without one, the summary omits those measurements. The `--catalog` flag keeps the new measurements under [public-run](results/public-run/) and [public-bench.json](results/public-bench.json) so the [earlier results](results/README.md) stay available.

Run `node --import tsx scripts/bench-views.mjs` against a cached public edition to repeat the view timings. It writes `.cache/view-timings.json` and leaves the published reports intact.

### On another device

After the build, run **`npm run bench:device`**. Open [the loopback probe](http://127.0.0.1:4193/?bench=30000) on a native 60 Hz display, or on a physical phone with trusted USB loopback forwarding for 4193. An authorized Android test device can use [USB reverse forwarding](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server) with `adb reverse tcp:4193 tcp:4193`. Keep the tab visible and unchanged for about 100 seconds. Save the JSON locally and note the device model, OS, display rate and power mode. The probe uses a disposable copy of the production build and does not expose a LAN port. The exact 60 Hz desktop and midrange phone remain unverified.
