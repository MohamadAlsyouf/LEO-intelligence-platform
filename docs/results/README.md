# Reading the evidence

## Historical labels

During the name change, 20 historical JSON reports adopted the current spelling of the app, performance marks, configuration flags and file paths. A structural comparison against revision `8fdc425bed2f208533b438ab64033d6b9d7df328` found 528 renamed keys or string values, all brand substitutions, and zero numeric changes. Use that revision for original spellings.

These reports still describe the original measurements. In particular, the time, lockfile digest, file digests and package versions in [installation.json](installation.json) are from the 19:05 UTC installation. The normalized SVG path and offline flag there do not identify a new build.

| Folder | Reports with normalized labels |
|---|---|
| Here | `expanded-refresh.json`, `installation.json`, `offline-restart.json`, `public-expansion.json` |
| `baseline/` | `entry.json` |
| `final/` | `entry.json`, `entry-public.json`, `entry-wire-br.json` |
| `experiments/` | `browser-gap.json`, `entry-after-legend.json`, `entry-before-legend.json`, `entry-public.json`, `entry-wire-gzip.json`, `texture-upload.json` |
| `experiments/first-measurement/` | `entry.json` |
| `experiments/graphics-load/` | `probe-art.json`, `probe-before-art.json`, `probe-latest.json`, `updated-entry.json`, `utilization.json` |

The [provider guide](../providers.md) explains the public input sets. Only summaries and test evidence belong here. Raw provider exports, traces and the persistent local cache stay out of the distribution.
