# Performance investigations

These observations give context for the [production measurements](performance.md). The performance report covers the current production build. The investigations below describe earlier trials and have their own data.

## Study and rankings trial on December 30

The [first full trial with the lesson and ranking views](results/experiments/study-sample.json) used a 17,125-object public edition before the two additional debris groups were enabled. On the fixed 30,000-object fixture, cold first pick took 2,253.7 ms. Desktop and emulated phone camera intervals measured 6.4 and 6.3 ms at p95. During the 100,000-object soak, 80,501 callbacks included 1,210 without bulk positions, 30 seek waits and three playback waits, the longest 54.5 ms. The selected marker stayed current and there were no speed reductions. Other local development work was in progress. The trial gives a point of comparison under load. It cannot isolate the cost of a particular feature.

## December 26 trials

### Network and texture work

- **Measured miss.** The [30k CSV at gzip level 5](results/experiments/entry-wire-gzip.json) used 2,362,499 B through first pick. Precompressing the identical benchmark file with Brotli quality 10 brought it under budget. This is a fixture served only by the test proxy. The public service uses gzip JSON. It served 1,434,405 B for the [benchmark edition](../tests/catalog/cache-audit.json) and the [subsequent edition](results/public-refresh.json) measured 1,442,972 B with the same compression settings. Deferring detail maps cut [time to public data](results/experiments/entry-public.json) from 2,337.7 ms and 3,858,951 B to 2,102.5 ms and 2,011,262 B.
- **Legend change.** The [first illustrated build](results/experiments/entry-before-legend.json) missed at 2,153,467 B and 2,638.2 ms to pick. Serving three 96 px versions in the legend reduced their total from 98,472 to 13,470 B. The [repeat](results/experiments/entry-after-legend.json) used 2,068,529 B in 2,304.2 ms. A cold run reached 3,195.4 ms. Detailed local illustrations remain available on selection or closer zoom.
- **Texture stalls.** The [upload diagnostic](results/experiments/texture-upload.json) found up to 141.1 ms in one WebGL texture upload. Awaiting element decoding still took up to 102.4 ms. With asynchronous bitmaps and one detail upgrade per frame, the maximum was 31.4 ms. Those diagnostic runs were instrumented. Across the 12 network starts in the release benchmark, 22 long tasks were reported. The longest was 93 ms.
- **Cold startup.** In a [separate instrumented run](results/experiments/graphics-load/probe-latest.json) of the release, Chromium reported four long tasks during the cold 30k start and none on reload. A 106 ms task included a 68.2 ms WebGL extension call. A 57 ms task included 55.2 ms uploading a texture. One cold and one warm start locate possible bottlenecks but cannot estimate their usual cost.

### Frame gaps and competing graphics load

A 54.6 ms interval occurred in the [preceding](results/experiments/before-receipt.json) and [pre-index](results/experiments/before-index.json) desktop runs. A [separate Chromium diagnostic](results/experiments/browser-gap.json) found a 90.3 ms `CollectDawnInfo` GPU task overlapping a 91 ms gap at two minutes. An otherwise blank page clearing a WebGL canvas recorded an 82.8 ms GPU task and a 78.7 ms gap. Neither trace reported a main-thread long task there. The measured gaps stay in the results. An [earlier 100k test](results/experiments/stress-60.json) had a 72.7 ms gap.

One [illustrated build under heavy graphics load](results/experiments/graphics-load/README.md) recorded 48.6 ms p95 with 30,000 objects. Turning off hardware multisampling improved frame intervals in alternating comparisons. The shader still smooths the artwork and line edges. The new Auto setting waits for two clean timing windows before restoring resolution. Windows also recorded large changes in competing graphics load, so the improvement in the full rerun cannot be attributed to these changes alone.

### Workers, memory and playback

An [interrupted run](results/experiments/soak-interrupted.json) had 34 intervals over 25 ms in its third desktop sweep, six over 50 ms. Chromium reported no main-thread long task in those sweeps. The cause of that cluster is unknown. The first sample of its 100k soak also caught playback at 10×. [Controlled timing tests](../tests/backpressure.test.ts) reproduced early reductions with partial intervals and recycled buffers. Fresh requests now use the current simulation time and the scheduler excludes previously displayed buffers when counting missed replies. The exact triggering sequence in that run was not recorded.

A [two-minute diagnostic](results/experiments/membership.json) repeated the same 100k transitions. Reusing static masks and moving the name sort and legends into the worker cut the median main-thread membership update from 18.7 to 3.7 ms. The p95 fell from 26.9 to 14.0 ms across 44 timed calls in each run. The probe logged only calls over 2 ms. The [previous full soak](results/experiments/before-index.json) recorded 16 long tasks up to 158 ms.

The [next 10-minute run](results/experiments/before-resume.json) stayed at 60×, with no stale selection or queue overrun. It measured 30 initial seek waits and 31 brief interruptions during the following second. The 20 s buffers left only 333 ms at 60× to compute two new endpoints and prefetch a third. Increasing the span for populations above 60,000 to 30 s gives the worker 500 ms. The [GPU readback](accuracy.md#vertex-readback-and-replay) tests both spans. The release recorded 30 initial seek waits and one additional 24.3 ms interruption. Host load varied between runs, so this comparison cannot isolate the effect of the interval change.

A separate [controlled pause test](../tests/backpressure.test.ts) exposed an [unneeded drop](results/experiments/paused-delivery.json) from 60× to 10× in either direction. A seek started while paused could leave almost no playback time in its first interval. LEO to GEO now cancels unfinished paused requests on resume, reuses completed ones when in range and excludes paused replies from the count of late deliveries.

The [propagation test](results/propagation.json) used five warmups and 30 alternating trials in a dedicated Chromium worker. Median JS / WASM time was 12.8 / 8.8 ms for 30k, 56.2 / 35.0 for 100k. WASM added 165 / 546 ms setup. The JS version can stop between chunks. At 60× it has a 333 ms budget for 30k or 500 ms for 100k. Above 60k objects LEO to GEO caps playback at 120× and slows playback if replies repeatedly arrive late.
