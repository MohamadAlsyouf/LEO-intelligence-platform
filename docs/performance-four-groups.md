# Four-group benchmark archive

These measurements predate the expanded public catalog. The results describe the build with 19,701 public tracks. For the new figures, see [production measurements](performance.md). For the history of renamed performance markers, see the [evidence guide](results/README.md#historical-labels).

**12 of 12 lab thresholds passed.** The cold 30,000-object snapshot became pickable in 2.35 s. Desktop frame intervals measured 12.2 ms p95. No missing workload or integrity checks. The phone result uses desktop emulation. A physical phone, a native 60 Hz desktop run and field web vitals remain unverified.

[Summary and thresholds](results/summary.json) · [workloads](results/final/run.json) · [first build](results/baseline/) · [earlier investigations](performance-notes.md)

Measured locally on 2026-12-30 with an Intel Core i7-13620H, 16 logical CPUs, 15.7 GiB RAM, Intel UHD Graphics via ANGLE D3D11, Windows 11 Home 10.0.26300, Node v22.12.0 and Playwright Chromium 161.0.8219.4 headless. [Windows display metadata](results/display.json) recorded 1920 × 1080 at 144 Hz during the original lab session. The [60 Hz launch option](results/final/environment.json) had no effect. The headless desktop callback cadence was about 165 Hz in both builds. Timings below use milliseconds.

## Entry and transfer

[Three cold contexts and three warm reloads](results/final/entry-wire-br.json) per dataset. A local proxy shared 20 Mbps across the page and workers, in 8 KiB blocks with a 40 ms request delay. Medians start at navigation. On the [public path](results/final/entry-public.json), the first pick uses the labeled synthetic demo. The catalog time measures usable public positions.

| Path | Textured globe | First pick | Catalog | Body bytes to pick | Body bytes to catalog |
|---|---:|---:|---:|---:|---:|
| 30k CSV · cold | 633.9 | 2,354.3 | 2,354.3 | 2,090,472 | 2,090,472 |
| 30k CSV · warm | 308.6 | 1,499.4 | 1,499.4 | 0 | 0 |
| 19,701 public · cold | 689.2 | 928.3 | 2,624.2 | 598,281 | 2,222,350 |
| 19,701 public · warm | 297.1 | 526.8 | 1,576.7 | 485 | 485 |

- The 30k targets for globe, pick and full data are 2,000 / 2,500 / 5,000 ms, 500 KiB of compressed startup JS and 2 MiB through first pick. Including estimated response headers, the cold median was **2,095,495 B** (1,657 B below 2 MiB). This is a tight transfer budget. Resource Timing and worker response sizes exclude requests, TLS and provider ingestion. Warm requests can revalidate with zero body bytes.
- The first cold transfer included 298,914 B gzip JS including Three, static dependencies and population worker, 50,536 B fonts, 10,092 B CSS, 840 B document and icon, 223,944 B base maps, 13,470 B artwork and 1,492,676 B Brotli benchmark CSV. Detail maps add 1,869,236 B after startup. Modules for the field guide, rankings, tools and analysis add up to 75,553 B gzip JS plus styles on demand.
- CelesTrak edition `ct-b4343cd365137819668a0d06405eeabf` used 1,624,069 B of gzip JSON. The full public catalog took 2,222,350 B including the initial demo, exceeding 2 MiB. The first pick in that path came earlier. The earlier public run used a different edition. For a controlled comparison, the first and current builds below use identical seeded 30k objects.
- Lab p75 LCP / CLS was 2,224 ms / 0.003 for the cold 30k fixture and 896 ms / 0.003 for public entry. Three cold starts per profile. No INP or field claim.

## First build and four-group build

The [first production build](results/baseline/entry.json) and [current build](results/final/entry.json) generated the same 30k LEO fixture in the worker. CDP throttled the page at 20 Mbps and 40 ms. This comparison excludes the CSV download. Cold globe / pick went from 632.8 / 1,213.4 to 766.3 / 1,603.9 ms. Warm values went from 265.7 / 745.2 to 310.1 / 989.5. Initial JS went from 269,283 to 298,914 B. Across six starts, the current case logged 24 long tasks up to 200 ms.

| 30k · p95 | Selection | Camera settled | Filter | Seek |
|---|---:|---:|---:|---:|
| First · original | 17.1 | 519.1 | 15.3 | 60.7 |
| First · replay | 59.1 | 534.2 | 47.9 | 119.3 |
| [Current](results/final/interactions.json) | 37.7 | 522.7 | 38.7 | 99.1 |
| Target | ≤100 | Separate | ≤150 | ≤500 |

Each run used 30 visible targets. Selection starts at Enter on an exact search result. Filters and seeks start at controller commit. The harness waits for the updated marker, membership or matching position buffers plus one animation callback. Camera settling starts at the original input. The [original first run](results/experiments/first-measurement/) and its replay varied sharply under load. These figures alone cannot isolate the effect of a particular change.

## Camera, graphics and stress

Three 30 s sweeps after warmup per row, Auto quality. Desktop used 1440 × 900 at DPR 1. Phone emulation used 390 × 844 at DPR 2 with drawing DPR capped at 1.8 on the same desktop GPU. Seed 11095699 produces distinct shells and IDs. The 100k stress set includes high and eccentric orbits.

| Population · rate | Submitted | Visible range | Draws | p50 / p95 / p99 / max | FPS | Est. missed | >25 ms / long tasks | Buffer p95 (n) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| [First · original](results/experiments/first-measurement/camera-desktop.json) | 30,000 | 17,060–19,227 | 4 | 6.1 / 6.6 / 7.0 / 12.6 | 165.0 | 1 (0.01%) | 0 / 0 | — |
| [First · replay](results/baseline/camera-desktop.json) | 30,000 | 17,036–19,228 | 4 | 6.1 / 18.2 / 30.4 / 127.0 | 132.9 | 2,895 (19.49%) | 218 / 2 | — |
| [30k · 1×](results/final/camera-desktop.json) | 30,000 | 17,063–19,237 | 4 | 6.1 / 12.2 / 18.2 / 121.1 | 144.1 | 1,886 (12.70%) | 5 / 0 | 53.2 (4) |
| [Emulated · 1×](results/final/camera-mobile.json) | 30,000 | 14,285–20,130 | 4 | 6.1 / 12.2 / 18.2 / 30.3 | 141.7 | 2,102 (14.15%) | 3 / 0 | 50.8 (4) |
| [Public · 1×](results/final/camera-public.json) | 19,701 | 10,433–12,178 | 4 | 6.1 / 12.2 / 18.2 / 36.5 | 140.7 | 2,183 (14.70%) | 6 / 0 | 40.1 (4) |
| [100k · 1×](results/final/stress-1.json) | 100,000 | 46,448–75,483 | 4 | 6.1 / 18.1 / 18.4 / 42.6 | 116.2 | 4,395 (29.59%) | 8 / 0 | 326.6 (3) |
| [100k · 60×](results/final/stress-60.json) | 100,000 | 46,510–75,402 | 4 | 6.1 / 18.1 / 18.3 / 36.4 | 114.7 | 4,533 (30.52%) | 5 / 0 | 191.3 (180) |

| p95 by sweep | Sweep 1 | Sweep 2 | Sweep 3 | Auto scale |
|---|---:|---:|---:|---:|
| First desktop · replay | 6.3 | 6.3 | 30.5 | 0.70–1.00 |
| Current desktop | 12.2 | 12.1 | 12.2 | 1.00–1.00 |
| First emulated · replay | 48.2 | 24.2 | 6.3 | 0.70–1.00 |
| Current emulated | 12.1 | 12.1 | 18.0 | 1.00–1.00 |
| Current public | 12.2 | 12.2 | 12.1 | 0.85–1.00 |
| 100k · 1× | 18.2 | 18.1 | 12.2 | 0.85–1.00 |
| 100k · 60× | 18.1 | 18.1 | 18.0 | 0.85–1.00 |

- The camera table pools animation callback intervals. Misses estimate skipped refreshes from rounded multiples of the observed desktop cadence. Gaps over 25 ms are distinct from Long Tasks API observations of at least 50 ms. A separate [five-second trace](results/final/trace.json) recorded 620 headless compositor FrameDisplayed events, p95 12.237 ms, p99 18.279 ms and 153 dropped-frame flags. The desktop sweeps had 2 callback gaps over 50 ms (60.5 and 121.1 ms) and 0 reported main-thread long tasks. The cause of the two gaps is unresolved. Physical scanout remains unmeasured. Desktop targets are p95 ≤20 and p99 ≤34 ms. The physical phone goal is p95 ≤40 ms at 30 fps or better.
- Visibility is sampled at about 1 Hz after masking, clipping and occlusion. One point draw submits every object. Auto scale adjusts drawing resolution relative to the initial DPR cap. Camera sweeps recorded 0 callbacks without bulk positions.
- Buffer times measure worker request to main-thread receipt. At 1× few 20 or 30 s intervals fit each sweep. Desktop worker computation p95 was 52.4 ms, compared with 41.9 ms at baseline. At 100k and 60×, 180 accepted pairs took 191.3 ms p95 and 243.0 ms maximum against a 500 ms interval.
- [Rapid seeks](results/final/stress-seeks.json) covered 36 bursts of nine. Worst direct marker delay within a burst was 94.2 ms. Final bulk update p95 was 352.4 ms and maximum 413.0 ms. The harness checks final timestamps, selected IDs and masks.

## Ten-minute run

The [soak](results/final/soak.json) ran 600.5 s at 100k and 60×, with 120 samples, 30 selections and ten cycles of follow, jumps, altitude, catalog, layers and home. There were at most 2 workers. Per-frame queue depths peaked at 1 for population and 3 for analysis.

- The probe recorded 69,589 callbacks, 0 stale or missing selected times, 0 callbacks at the wrong rate and 0 rate reductions. Bulk buffers were unavailable for 1,255 callbacks. 30 waits followed seeks, p95 351.5 ms. An additional 12 playback waits occurred, maximum 181.8 ms. LEO to GEO displays a recomputation notice while waiting.
- After collection the page heap was 69.91 → 70.09 MiB and population heap 147.93 → 148.41 MiB. Backing storage was 14.58 → 15.80 and 6.90 → 6.90 MiB respectively. DOM nodes 481 → 481, listeners 262 → 253, geometries 5 → 5, textures 4 → 4. The page reported 3 long tasks (63, 52, 50 ms). This window excludes driver memory and transient analysis worker heaps and cannot establish long-term stability.

## Rankings and Field guide

[144 local panel openings](results/study-timing.json) measured the new views in a separate Chromium run without network throttling. Each row uses three fresh browser contexts. After the globe and population were ready, each context opened each panel once, then five more times, returning to the atlas between openings. The two views share a dialog module and their opening order alternated. The probe timed a click to one animation callback after the first visible rank count or orbit readout. It does not measure completed image decoding or physical presentation.

| Profile · loaded objects | Rankings · first median / repeat median / repeat p95 | Field guide · first median / repeat median / repeat p95 |
| --- | ---: | ---: |
| Desktop · 19,701 | 393.4 / 61.6 / 67.9 | 371.2 / 86.4 / 91.2 |
| Desktop · 100,000 | 386.4 / 70.4 / 89.9 | 370.1 / 108.7 / 118.6 |
| Emulated phone · 19,701 | 367.5 / 42.0 / 69.0 | 359.0 / 84.6 / 119.9 |
| Emulated phone · 100,000 | 348.6 / 34.6 / 37.8 | 353.6 / 84.2 / 96.1 |

The public catalog ranks countries first. The synthetic stress test uses fictional source codes. The phone test found a 44 × 44 px help target extending 8 px into the header padding. Its right edge remained 8 px inside the screen. The probe checked the dialog and scrolling containers for horizontal overflow and checked control bounds against the viewport.

## Reproduce

`npm run build` then `npm run bench` and `npm run report:bench`. Install Playwright Chromium first. Runs use local data only and skip the real profile without a cache. The [raw results](results/final/) include individual intervals and samples. Full traces stay in ignored `.cache/traces`. Use `npm run bench:propagation` for the JS/WASM comparison, or `npm run bench -- --only=wire --gzip` to repeat the transfer miss in `.cache/trial`. The archived first build is local and excluded from distribution. Here, `npm run bench:baseline` replays it using the ignored `.cache/baseline` files. Its raw results remain in [baseline](results/baseline/).

### On another device

After the build, run **`npm run bench:device`**. Open [the loopback probe](http://127.0.0.1:4193/?bench=30000) on a native 60 Hz display, or on a physical phone with trusted USB loopback forwarding for 4193. An authorized Android test device can use [USB reverse forwarding](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server) with `adb reverse tcp:4193 tcp:4193`. Keep the tab visible and unchanged for about 100 seconds. Save the JSON locally and note the device model, OS, display rate and power mode. The probe uses a disposable copy of the production build and does not expose a LAN port. The exact 60 Hz desktop and midrange phone remain unverified.
