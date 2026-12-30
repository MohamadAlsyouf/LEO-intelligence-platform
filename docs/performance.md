# Production measurements

**All 12 lab checks passed on this machine.** The cold 30,000-object snapshot became pickable in 2.13 s. Desktop p95 was 6.2 ms. The phone result uses desktop emulation. A physical phone, a native 60 Hz desktop run and field web vitals remain unverified.

[Machine-readable summary](results/summary.json) · [full run](results/final/run.json) · [first build](results/baseline/) · [experiments](results/experiments/)

Measured locally on 2026-12-26 with an Intel Core i7-13620H, 16 logical CPUs, 15.7 GiB RAM, Intel UHD Graphics via ANGLE D3D11, Windows 11 Home 10.0.26300, Node 22.12.0 and Playwright Chromium 161.0.8219.4 headless. The first and final builds used the same [hardware and launch options](results/final/environment.json). [Windows](results/display.json) reported 1920 × 1080 at **144 Hz** on Intel. The 60 Hz override had no effect. Both headless desktop timing distributions centered on **165 Hz**. These are lab measurements. Timings are in milliseconds unless specified.

## Entry and transfer

[Three cold contexts and three warm reloads](results/final/entry-wire-br.json) per dataset. The local test proxy shared a 20 Mbps response budget across the document and workers, in 8 KiB blocks with a 40 ms request delay. Medians start at navigation. The first pick on the public path is in the **synthetic demo**. On that path the catalog column measures when the CelesTrak positions became usable.

| Path | Globe | First pick | Catalog | Body bytes to pick | Body bytes to catalog |
|---|---:|---:|---:|---:|---:|
| 30k CSV · cold | 572.9 | 2,129.3 | 2,129.3 | 2,069,069 | 2,069,069 |
| 30k CSV · warm | 268.2 | 1,394.9 | 1,394.9 | 0 | 0 |
| [17,110 public](results/final/entry-public.json) · cold | 567.7 | 733.4 | 2,102.5 | 576,857 | 2,011,262 |
| 17,110 public · warm | 261.1 | 445.0 | 1,138.6 | 464 | 464 |

- **Cold 30k budget.** Targets were 2,000 / 2,500 / 5,000 ms and 2 MiB to first pick. Two checks apply the same 2 MiB ceiling to the body and to the estimated transfer including response headers. The latter reached 2,073,492 B to 30k. These estimates use Resource Timing and worker response sizes. Uploads, TLS and upstream ingestion are excluded. A warm request may still revalidate even with zero body bytes.
- **Critical path.** 278,710 B gzip JS including Three and the catalog worker (500 KiB budget), 50,536 B fonts, 8,925 B CSS, 808 B document and icon, 223,944 B small maps, 13,470 B legend artwork, plus 1,492,676 B CSV. Later detail maps add 1,869,236 B. Optional panels and analysis worker add 26,113 B gzip JS plus panel CSS.
- **Lab web vitals.** Cold 30k LCP p75 2044 ms, CLS 0.003. Public p75 788 ms and 0.003. Three starts per profile. No field data or INP claim.

## First build and final build

The first compiled files were preserved locally and measured again on this hardware. The [original recording](results/experiments/first-measurement/) at 17:42 UTC measured 494.0 ms for the cold globe, 839.6 ms for first pick and 6.6 / 7.0 ms for desktop p95 / p99. The third desktop sweep and early phone-sized sweeps slowed sharply during the replay. The cause was not established. Neither comparison isolates the effect of the code changes.

For comparison, the [first production build](results/baseline/entry.json) and [current build](results/final/entry.json) generated the same 30k LEO fixture inside the worker. CDP throttled the page at 20 Mbps and 40 ms. This case excludes the CSV download. Cold globe / pick changed from 632.8 / 1,213.4 to 585.3 / 1,179.0 ms. Warm values were 265.7 / 745.2 and 252.1 / 800.0. Initial JS changed from 269,283 to 278,710 B. Across six starts, this case logged 10 long tasks up to 127 ms. Small changes in time can reflect run noise.

| 30k · p95 | Selection | Camera settled | Filter | Seek |
|---|---:|---:|---:|---:|
| First · original | 17.1 | 519.1 | 15.3 | 60.7 |
| First · replay | 59.1 | 534.2 | 47.9 | 119.3 |
| [Final](results/final/interactions.json) | 53.7 | 516.8 | 26.7 | 93.7 |
| Target | ≤100 | Separate | ≤150 | ≤500 |

Each run used 30 visible targets. Selection starts at the Enter key event on an exact search result. Filters and seeks start at controller commit. The harness waits for the updated marker, membership or matching position buffers and an additional animation callback. Camera settling is timed from the original input.

## Camera, graphics and stress

Three 30 s camera sweeps after warmup per row, Auto quality. Desktop used 1440 × 900 at DPR 1. Phone emulation used 390 × 844 at DPR 2 with drawing DPR capped at 1.8 on the **same desktop GPU**. Seed 11095699 produces distinct shells and IDs. The public row uses the [locally cached edition](../tests/catalog/cache-audit.json). At 100k the benchmark includes high and eccentric orbits.

| Population · rate | Submitted | Visible range | Draws | p50 / p95 / p99 / max | FPS | Est. missed | >25 ms / long tasks | Buffer p95 (n) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| [First · original](results/experiments/first-measurement/camera-desktop.json) | 30,000 | 17,060–19,227 | 4 | 6.1 / 6.6 / 7.0 / 12.6 | 165.0 | 1 (0.01%) | 0 / 0 | — |
| [First · replay](results/baseline/camera-desktop.json) | 30,000 | 17,036–19,228 | 4 | 6.1 / 18.2 / 30.4 / 127.0 | 132.9 | 2895 (19.49%) | 218 / 2 | — |
| [30k · 1×](results/final/camera-desktop.json) | 30,000 | 17,061–19,226 | 4 | 6.1 / 6.2 / 6.5 / 78.9 | 164.5 | 52 (0.35%) | 3 / 0 | 44.9 (4) |
| [Emulated · 1×](results/final/camera-mobile.json) | 30,000 | 14,295–20,127 | 4 | 6.1 / 6.2 / 6.4 / 12.1 | 165.0 | 6 (0.04%) | 0 / 0 | 43.8 (4) |
| [Public · 1×](results/final/camera-public.json) | 17,110 | 9,121–10,377 | 4 | 6.1 / 6.2 / 6.6 / 12.2 | 164.8 | 17 (0.11%) | 0 / 0 | 31.5 (4) |
| [100k · 1×](results/final/stress-1.json) | 100,000 | 46,448–75,484 | 4 | 6.1 / 6.3 / 12.0 / 24.4 | 162.7 | 207 (1.39%) | 0 / 0 | 180.4 (3) |
| [100k · 60×](results/final/stress-60.json) | 100,000 | 46,511–75,401 | 4 | 6.1 / 6.3 / 12.2 / 24.2 | 159.7 | 481 (3.24%) | 0 / 0 | 188.8 (180) |

Each sweep lasted 30 s. Auto scales the drawing buffer relative to its initial DPR cap. All objects stay submitted.

| 30k | Sweep 1 | Sweep 2 | Sweep 3 | Auto scale |
|---|---:|---:|---:|---:|
| First desktop · original | 6.7 | 6.7 | 6.5 | 1.00–1.00 |
| First desktop · replay | 6.3 | 6.3 | 30.5 | 0.70–1.00 |
| Final desktop | 6.2 | 6.2 | 6.2 | 1.00–1.00 |
| First phone-sized · original | 6.7 | 6.7 | 6.7 | 1.00–1.00 |
| [First phone-sized · replay](results/baseline/camera-mobile.json) | 48.2 | 24.2 | 6.3 | 0.70–1.00 |
| Final phone-sized | 6.2 | 6.2 | 6.2 | 1.00–1.00 |

The first table pools animation callback intervals. Misses estimate skipped refreshes from rounded multiples of the observed headless cadence (1,000 / 165 ms), recalculated for both builds. The next column separates gaps over 25 ms from Long Tasks API observations of at least 50 ms. [A separate five-second trace](results/final/trace.json) recorded 825 headless compositor FrameDisplayed events, 6.208 ms p95, 6.383 ms p99, 2 dropped-frame flags. The longest desktop callback interval was 78.9 ms. The sweeps recorded no main-thread long tasks. The cause of this gap is unknown. A headless trace cannot measure physical scanout. Desktop targets are p95 ≤20 and p99 ≤34 ms. The physical phone goal is p95 ≤40 ms with at least 30 fps.

Visible counts are sampled at about 1 Hz after masking, clipping and occlusion. A single point draw submits the entire catalog. Final camera runs held their initial quality. The camera workloads had positions at every callback. Buffer times cover worker request to main-thread receipt for newly accepted pairs. At 1×, a 30 s sweep covers very few 20 or 30 s intervals. At 100k and 60×, 180 pairs arrived in 188.8 ms p95 and 229.0 ms maximum against a 500 ms interval. The first build exposed worker computation time only. The final desktop p95 for worker computation was 43.6 ms, compared with 41.9 ms during the first-build replay. In the first build replay, phone-sized p95 / p99 was 30.3 / 42.6 ms and public was 6.3 / 6.4 ms.

- [Rapid seeks](results/final/stress-seeks.json) covered 36 bursts of nine seeks. Worst direct marker delay within a burst was 73.0 ms. The last bulk update took 303.8 ms p95 and 308.6 ms maximum. All final timestamps, selected IDs and masks matched.
- [Soak](results/final/soak.json) ran 600.6 s at 100k and 60×, with 120 samples and ten cycles of follow, jumps, altitude, catalog, layers and home. The 30 distinct selections used at most 2 workers. Per-frame queue depths peaked at 1 for population work and 3 for analysis. After GC the page heap was 69.95 → 69.92 MiB and population worker heap 148.24 → 148.55 MiB. Backing storage was 14.50 → 15.72 and 6.90 → 6.90 MiB respectively. DOM nodes 451 → 458, listeners 252 → 259, geometries 5 → 5, textures 4 → 4. The page reported 0 long tasks. These samples exclude driver memory and transient analysis worker heaps. A ten-minute trial can bound growth during that window only.
- The per-frame probe recorded 96,564 animation callbacks and 0 stale or missing selected times, with 0 callbacks at the wrong rate. Bulk buffers were unavailable for 1,402 callbacks. 30 waits followed explicit seeks, p95 321.2 ms. One additional wait during playback lasted 24.3 ms. APSE displays a recomputation notice while waiting for valid buffers.

[Diagnostics and fixes](performance-notes.md) cover slower runs, the earlier transfer misses, GPU stalls, the 10× slowdown and the JS versus WebAssembly experiment. The [graphics load comparison](results/experiments/graphics-load/README.md) includes a 48.6 ms desktop p95 miss and the effect of hardware multisampling under contention.

## Reproduce

`npm run build` then `npm run bench` and `npm run report:bench`. Install Playwright Chromium first. Runs use local data only and skip the real profile without a cache. The [raw results](results/final/) include individual intervals and samples. Full traces stay in ignored `.cache/traces`. Use `npm run bench:propagation` for the JS/WASM comparison, or `npm run bench -- --only=wire --gzip` to repeat the transfer miss in `.cache/trial`. The archived first build is local and excluded from distribution. Here, `npm run bench:baseline` replays it using the ignored `.cache/baseline` files. Its raw results remain in [baseline](results/baseline/).

### On another device

After the build, run **`npm run bench:device`**. Open [the loopback probe](http://127.0.0.1:4193/?bench=30000) on a native 60 Hz display, or on a physical phone with trusted USB loopback forwarding for 4193. An authorized Android test device can use [USB reverse forwarding](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server) with `adb reverse tcp:4193 tcp:4193`. Keep the tab visible and unchanged for about 100 seconds. Save the JSON locally and note the device model, OS, display rate and power mode. The probe uses a disposable copy of the production build and does not expose a LAN port. The exact 60 Hz desktop and midrange phone remain unverified.
