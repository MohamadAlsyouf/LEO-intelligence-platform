# Catalog sources and recovery

APSE is an independent educational viewer. CelesTrak supplies general perturbations (GP) mean elements. Positions, velocities, shadows and passes are model results. An element epoch can differ from its file update, the time APSE received it and the current simulation time. Visual proximity cannot establish collision risk.

## What the local service loads

By default the server starts with [CelesTrak’s Active, Iridium 33 debris, Cosmos 2251 debris and Fengyun 1C debris groups](https://celestrak.org/NORAD/elements/). Active spans several orbital regimes. These groups cover a subset of tracked objects. Both group-specific GP queries and matching SATCAT queries request compressed CSV. No GP query targets individual objects. Public snapshot reads and local searches never call CelesTrak.

| Setting | Default | Effect |
|---|---|---|
| `APSE_CACHE_DIR` | `.cache/catalog` | One persistent cache for all processes on this host |
| `APSE_DEBRIS` | `1` | `1` loads all three debris groups, `iridium` loads just the Iridium 33 group with Active, and `0` loads Active alone |
| `APSE_SATCAT` | `1` | Set `0` to omit owner and type enrichment |
| `APSE_CACHE_ONLY` | unset | Set `1` to serve the last local publication without ingestion |
| `APSE_OFFLINE` | unset | Set `1` to disable the server provider |

The [CelesTrak GP format](https://celestrak.org/NORAD/documentation/gp-data-formats.php) defines the query and the omitted Earth, TEME, UTC and SGP4 fields. [SATCAT CSV](https://celestrak.org/satcat/satcat-format.php) supplies only `OWNER` and `OBJECT_TYPE`, joined by NORAD ID. [Owner codes](https://celestrak.org/satcat/sources.php) can denote countries, organizations or joint programs. An owner code does not identify a launch country or necessarily an operator. Missing data, `UNK` and `TBD` appear as Unknown. A group can contain several object types. Each SATCAT file must overlap its GP group. Joins use only matching NORAD IDs within the group. If more than one file covers the same ID, a later record fills missing fields without overwriting a known value.

The public snapshot manifest records the earliest GP transfer start (`fetched`), SATCAT transfer start (`metadataTime`), assembly time, element epoch span, count totals and uncompressed UTF-8 size. New snapshots also report the source directories’ `FILE_MTIME` in `gpUpdated` and `metadataUpdated`. Each time is UTC in Unix milliseconds. Retained older snapshots may lack these two fields. A directory timestamp indicates when the provider updated that family of files. Each object's mean elements carry their own epoch.

### Changing coverage

The ordered group list is part of the local cache configuration. Upgrading a recent two-group cache reuses each eligible directory and verified file. The first check requests just the missing files if the other entries remain fresh. Every enabled group has separate GP and SATCAT timestamps. If only some groups have metadata on a new installation, the coverage text names which ones. The age of a mixed publication reflects the oldest contributing transfer in each family.

Keep all APSE processes using a single directory on the same server version. A server built before the new groups were defined cannot validate the new request keys. To use only the original groups with the current release, set `APSE_DEBRIS=iridium`. This preserves the other groups’ stored attempt times. Never discard the ledger to change coverage.

## Local GP import

Load a UTF-8 CelesTrak CSV, a JSON array of GP objects or a single GP object. The [tiny synthetic CSV](../tests/fixtures/tiny.csv) shows the expected fields. Files stay in the browser worker. APSE limits them to 32 MiB and 125,000 rows. Labels can be absent. Use decimal NORAD IDs of 1–9 digits. Numeric strings must represent finite decimal numbers. Use UTC calendar epochs with optional fractions and an optional `Z`. The parser retains the original fraction in `EPOCH` and carries fractional milliseconds to the SGP4 boundary.

Only the compact GP profile can omit the four model fields. Full OMM records identifying their producer must explicitly declare them. Only ephemeris type 0 is accepted. Any contradictory body, reference frame, time system or model is rejected. The importer does not offer raw TLE upload. Embedded legacy TLE pairs must pass line width, matching ID and modulo-10 checksum checks. GP data goes directly to the OMM initializer.

The latest epoch for a repeated ID wins. At equal epochs, the first source wins. All group memberships survive the merge. Superseded rows count as duplicate rejections. Ambiguous quoting and structural errors reject the file. Invalid individual rows otherwise count against the import, which needs at least one usable record. The application separately tests propagation and its time span.

## Operating the cache

No manual cleanup is needed after a normal restart. A second APSE process sharing the cache sees an active writer in the manifest response. The browser polls the local service briefly while publication is in progress. If that publication finishes during the read, the next poll picks up the new edition. Browser polling never triggers upstream downloads.

On launch the browser compares the service’s publication time with the locally retained public edition. A newer stored snapshot must pass the same worker validation as a download. A damaged copy cannot displace the verified server fallback. Once that fallback is stored, a later offline restart can reuse it. Deliberate scene links still require the exact requested edition.

Run `npm run verify:restart` for a [two-process recovery test](../scripts/restart-check.ts). It terminates its own fixture writer during a request and observes recovery on the next startup. It uses a temporary cache and a simulated clock and makes no upstream requests. [Browser regression tests](../tests/browser/recovery.spec.ts) cover an older service response, broken local bytes, fresh arrivals, manual retries and a subsequent offline reload.

The [usage policy](https://celestrak.org/usage-policy.php), checked 2026-12-30, calls for compressed transfers once per update and stopping on non-200 responses. APSE checks the GP directory no more often than every two hours and the SATCAT directory no more often than every twelve hours. Both exceed the one-hour minimum between directory queries. A dataset needs a newer publication marker and its own minimum interval. The GP directory entry `gp-data.csv` represents the entire family. `satcat.csv` signals metadata updates. Their listed sizes apply to the directory entries. Each requested group has its own transfer size.

The two schedules run independently. A late GP refresh, for example after the computer wakes, cannot push the SATCAT check back another two hours. When a new metadata release arrives, groups added more recently may still need to wait. APSE applies the eligible files, then checks the remaining groups at their own deadlines using the saved directory. On upgrade it corrects a saved GP-only deadline without clearing the previous attempts or shortening a recovery hold. [Ingestion tests](../tests/catalog/ingest.test.ts) reproduce both cases with a local clock.

1. Start APSE with `npm start` or `npm run preview`. The server checks the local ledger at startup, at the next eligible update and at least once an hour. It requests only eligible data and keeps serving the previous verified snapshot during a refresh. `npm run ingest` performs one check with the same limits. Offline mode, cache-only mode and CI disable upstream traffic. Browser reloads only check the APSE origin.
2. On failure inspect the terminal, the manifest status and the private `updates.json` ledger. Redirects are never followed. Every non-200 stops all CelesTrak activity until review. Network and response-validation failures also stop the job. Raw error pages and credentials are excluded from diagnostics. A saved HTTP 200 directory can be reprocessed from its cached `<hash>.data` after a format fix.
3. For a recorded provider stop, resolve the cause before running `npm run resume`. This only acknowledges the stop. HTTP 500 and 503 enforce at least 15 minutes before acknowledgement. Use the next scheduled check or `npm run ingest`. APSE never redownloads the same marker to retry a failed dataset. A new update may therefore be necessary.
4. An interrupted writer recovers automatically. At startup or the next scheduled check, APSE verifies the recorded PID with the local OS. Only a confirmed missing process allows reclamation. Legacy PID files and current token directories are supported. APSE checks the token with `lstat` so a synced Windows file can pass even when its directory listing calls it a link. A genuine symbolic link or a nested directory fails the check. Competing starters can remove only the abandoned token they saw. An in-flight request with no recorded outcome gets a one-minute timeout plus a 15-minute hold from the attempt time. Its update marker, per-source cadence and existing pauses survive recovery. The service wakes after the hold and waits for an eligible publication if necessary. No manual resume is needed for an interruption alone.
5. A running, reused, unreadable or malformed PID blocks takeover. Check the writer and filesystem permissions. A damaged ledger stops ingestion. Restore the cache from backup before proceeding. Keep one persistent local cache in one PID namespace per network egress. Preserve the ledger across restarts and upgrades and never erase it to bypass a wait.

The writer stages validated data and replaces its manifest pointer atomically. Brief Windows sharing conflicts (`EPERM`, `EACCES`, `EBUSY`) can block a read or file replacement. For these errors APSE retries the same local operation with delays of 20 to 1,280 milliseconds, up to 2.54 seconds per operation. The [file tests](../tests/catalog/cache-files.test.ts) exercise a busy destination, a persistent denial and a full disk. The previous ledger stays available during replacement. These retries never send a new HTTP request.

A [Windows sharing test](results/file-contention.json) opened two disposable ledgers from another process using read and write sharing without delete sharing. With one staged copy still waiting, the previous ledger remained readable. Releasing the first handle 401 ms after observing the staged file allowed the save to complete in 673 ms. Holding the other handle for the entire operation returned a busy-file diagnostic in 2,625 ms. The old ledger was intact. Neither directory contained a temporary file after the attempt.

Invalid CSV, incomplete transfers, excessive row loss and unexpectedly small feeds cannot replace the last good publication. As a local sanity check, each group must retain at least 90% of its previous row count, with floors of 1,000 for Active and 10 for each debris group. An optional dataset failure on a first install can still yield the successful GP subset with its actual coverage.

For a publication with rejected GP rows, the service status includes counts by reason, including duplicate NORAD IDs across groups. The private ledger associates these counts with each retained content ID so a fallback publication gets its own diagnostics. Only fixed labels and counts appear in the summary. Less frequent reasons may be grouped to leave room for recovery instructions. Older publications still work and show the original rejected total if the breakdown is unavailable.

The server keeps the latest three public snapshot versions and the last staged response per dataset. If a publication is damaged, the service uses an earlier intact version when available. A `ct-` ID carries the first 128 bits of the SHA-256 digest of the serialized body following the fixed ID field. Both server and worker check the bytes. This detects changed content without certifying upstream authorship. IndexedDB may hold one validated public snapshot locally. No imported or licensed records enter this cache.

The provider allows local display and caching. It does not grant redistribution rights. Keep the ignored cache out of source control, shared CDNs and static builds. An operator must separately establish display, retention and redistribution rights before making any deployment public.

## LeoLabs remains unconfigured

The [APIs.io MCP listing](https://apis.io/servers/leo-labs/leo-labs/) describes a proposed descriptor. The [APIs.io catalog specification](https://apis.io/apis/leo-labs/leo-labs-catalog-api/) identifies its schema as derived. The [official platform](https://leolabs.space/platform/) describes commercial API capabilities. The [website terms](https://leolabs.space/terms-of-use/) direct licensees to their specific order and data license. Review on 2026-12-26 found no configured trusted connector or verified customer contract here.

The [server-only reader](../server/providers/leolabs.ts) has no transport, credentials or enabled capabilities. Metadata, radar observations, instruments and alerts are unavailable. The tests exercise a synthetic internal contract only.

Before enabling any capability, the operator must establish all of the following.

- Verify the applicable license, authorized tenants, attribution, retention, display, export and redistribution limits in writing.
- Confirm the official API base, authentication, credential rotation, schema version, pagination, quotas and error handling directly with the provider. Keep keys server-side and redact logs.
- Require tenant authorization before every read. Isolate storage from guests, service caches, public links, preference exports and browser persistence. Verify deletion and tenant separation with tests.
- Prefer an authorized bulk feed or delta. Never fan out a catalog into one state request per object. Keep provider keys separate from NORAD IDs. Catalog identity alone cannot animate an object.
- Verify body, coordinate frame, units, time scale, epoch, validity, sampling semantics and every supported transformation against official examples. State samples are separate from SGP4 mean elements. Reject unsupported frames and out-of-span requests.

## Reproduce checks

`npm test -- tests/catalog` runs the deterministic tests without a provider. To check restart, lock handling, rate limits, retained editions and rejection diagnostics alone, run `npm test -- tests/catalog/ingest.test.ts --maxWorkers=1`. These tests use temporary directories and a simulated provider.

`node --import tsx tests/catalog/cache-audit.ts` checks an existing local snapshot at its frozen generation epoch. It makes no network requests. The [aggregate audit](../tests/catalog/cache-audit.json) records one real local run. The snapshot itself stays private.

On 2026-12-26 the verified GP groups contributed 17,110 unique rows. SGP4 initialized every row. Five epochs fell outside the application’s 14-day window in either direction. 17,105 states were valid at assembly time, including 16,313 in the default LEO scope. The figures are specific to that snapshot and time.

### Recovery on this machine

A later GP directory check at 20:24 UTC stopped with a network or cache error. APSE kept the original edition. Repeating the offline audit reproduced the counts and orbital results. The old publication predated embedded directory timestamps, and its latest directory attempt had no response. The [retention check](results/retained.json) verified the directory timestamps recorded at publication against all four saved group markers and matched the four staged files to their recorded hashes. No raw catalog records appear in these reports.

The cache was readable and writable. A separate resolver check returned `ENOTFOUND` inside the sandbox and succeeded with network permission. The earlier diagnostic cannot identify the precise cause of the failed request. The December 26 captures and measurements used the intact original snapshot throughout.

At 23:39 UTC, after checking the failed request, pause, cache integrity and cadence, I resumed the job and ran one ingestion. The GP directory had advanced to 22:05:32 UTC. APSE fetched the two GP files and reused both unchanged SATCAT files from 17:29 UTC. The [new edition](results/public-refresh.json) passed the same offline audit, again with 17,110 unique IDs and 16,313 valid LEO objects. The previous edition remained available by ID.

A [local replay check](results/edition-replay.json) used the production preview with network ingestion disabled. I shared a paused ISS view with Ground track on and opened its fragment in fresh desktop and phone browser contexts. For the earlier edition I changed only the snapshot ID using the [scene codec](../src/core/preferences.ts) and repeated the check. Each of the four views requested exactly one public edition and restored the station at the same UTC millisecond. The earlier edition showed its age and offered the newer data without loading it.

The [offline restart check](results/offline-restart.json) used a separate instance on the same origin before and after restart. With the latest public edition already open, I closed the tab, restarted the server with `APSE_OFFLINE=1` and reopened the home page in the same browser profile. It loaded the public edition from IndexedDB. Search, selection, ground track and sharing worked, and the generated ISS link contained the original snapshot ID. A clean profile on the phone layout went straight to the synthetic demo and could switch to the 2014 ISS. Neither offline page requested a snapshot. The local server continued to serve the app files.

## Automatic refresh on December 30

The local server started at 08:34 UTC with a verified 06:58 publication. Since that edition was still fresh, the startup check kept the existing request timestamps. When the GP window opened at 08:58:15 UTC, the server checked the directory, fetched both GP groups and reused the SATCAT data. The GP directory timestamp advanced from 06:05:25 to 08:05:26 UTC. APSE published a new edition at 08:58:18 UTC and retained the previous edition. The two-group audit found 17,125 unique objects, zero rejections and 17,116 available positions at publication.

A [phone-size Chromium session](results/automatic-refresh.json) opened the local app before this check. The two immediate local manifest reads came from the development remount. The browser fetched the earlier edition once and then picked up the new snapshot automatically on the five-minute poll at 08:59:09 UTC. The test compared content IDs because the two editions had the same total count. An explicit selection or shared scene keeps its chosen edition until the user switches. No scheduled task or external monitor is required. The APSE server needs to be running for background checks.

### Adding the two debris groups

The [four-group upgrade](results/public-expansion.json) reused all six fresh directory and group responses. It needed two new GP transfers and two new SATCAT transfers. During this change the Cosmos 2251 request returned HTTP 200. Its response and a staged ledger were present when the local update stopped. The exact cause of the incomplete file replacement was not recorded. After checking the saved CSV and all 580 rows, I acknowledged the stop and added the bounded local file retries described above. On restart the service reused the same Cosmos 2251 response, including its original request time and hash.

At 09:25 UTC the service published [19,701 distinct IDs](results/catalog.json), rejected zero rows, retained the 08:58 edition and released the lock. The three debris groups each contained their original spacecraft as a payload. The [parent ranking](attribution.md) counts the 2,682 fragments separately. A group’s total record count can therefore exceed its fragment count.

### Following the expanded catalog

The [next two automatic publications](results/expanded-refresh.json) contained 19,724 objects at 14:00 UTC and 19,719 at 18:38 UTC. These are the times the host produced the snapshots. The clock advanced past the expected check times on both occasions. All five GP request times advanced while the five SATCAT attempts stayed unchanged. The [18:38 audit](results/catalog-refresh.json) counted 19,664 modeled positions at publication, 55 unavailable positions and zero rejected rows. The earlier 09:25 publication remains the reference for the gallery and benchmark.

The [independent SATCAT check](results/metadata-schedule.json) was due at 18:58:15 UTC, about 100 minutes before the next GP check. The service checked the directory at 18:58:16 and retrieved the eligible Active and Iridium 33 files. The Cosmos 2251 and Fengyun 1C files had later deadlines because they were added at 09:24. This is why the combined manifest still shows the older SATCAT release time. APSE preserved all GP elements and [classified 27 previously unknown objects](results/metadata-refresh.json). The total stayed at 19,719. An untouched 390 × 844 Chromium tab polled the local service at 18:59:25, switched to the updated publication and showed the correct three debris parent totals.
