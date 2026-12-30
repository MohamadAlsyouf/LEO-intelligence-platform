# Graphics load and smoothing

During a [production run](environment.json) the [30k sweeps](camera-desktop.json) fell from 82 to 60 to 24 fps. Pooled p95 was 48.6 ms, above the 20 ms target. At 100k, [1×](stress-1.json) and [60×](stress-60.json) delivered about 10 and 11 fps. The simulation advanced at the requested rate and the [36 bursts](stress-seeks.json) returned matching selections, with the final seek at 294 ms p95. The renderer was visibly slow.

[Windows counters](utilization.json) sampled during the 100k runs attributed 86–90% of the same 3D engine to processes outside the project's test browser group. A later sample without a LEO to GEO browser showed 97%. These samples cannot establish the cause of individual long frames.

## Change one setting

[Two startup probes](probe-art.json) found slow context, extension and texture operations with the new art and also on the [earlier build](probe-before-art.json). These diagnostics timed individual calls with instrumentation. A [camera comparison](smoothing.json) used fresh contexts in the same Chromium process, a 2.7 s warmup and the same [30 s camera function](../../../../scripts/profile.ts). The only override on the illustrated build was the WebGL 2 context's antialias flag. All 30,000 records were submitted at 1440 × 900 DPR 1. The simulation ran at 1× with Auto quality.

| Order | Appearance | Hardware multisampling | Frames/s | p95 ms | p99 ms |
| --- | --- | --- | ---: | ---: | ---: |
| 1 | Illustrated | 4 samples | 22.8 | 72.9 | 97.0 |
| 2 | Illustrated | Off | 55.2 | 30.6 | 41.6 |
| 3 | Earlier round markers | 4 samples | 20.7 | 85.0 | 108.8 |
| 4 | Illustrated | Off | 57.0 | 31.0 | 36.5 |
| 5 | Illustrated | 4 samples | 23.2 | 78.6 | 90.9 |

None met the p95 target under these conditions. The cheaper configuration still uses filtered sprites and continuous edge opacity on the orbit lines. At the synthetic anchor, we compared an 870 × 755 region starting at (240, 65) in 1440 × 900 screenshots. In overview, 5,578 of 656,850 pixels differed by more than 12 out of 255 in any channel. With the ISS and ground path, 5,093 did. The marker, label and path stayed aligned on visual inspection.

The updated app uses the single-sample buffer and [two clean windows before raising resolution](../../../../src/scene/quality.ts). The [repeat](updated-camera.json) recorded p95 of 6.3 ms in each sweep, with one gap of 84.8 ms and no main-thread long tasks. Background load had also decreased. The [entry repeat](updated-entry.json) reached first pick in 2,124–2,268 ms. These measurements cannot isolate the total effect of the changes from outside load. See the [full production results](../../../performance.md) for the release benchmark.
