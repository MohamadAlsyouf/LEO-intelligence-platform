# Catalog sources and recovery

APSE is an independent educational viewer. CelesTrak supplies general perturbations (GP) mean elements. Positions, velocities, shadows and passes are model results. An element epoch can differ from its file update, the time APSE received it and the current simulation time. Visual proximity cannot establish collision risk.

## What the local service loads

The server starts with [Active and IRIDIUM 33 debris](https://celestrak.org/NORAD/elements/). Active spans several orbital regimes. These groups cover a subset of tracked objects. Both group-specific GP queries and matching SATCAT queries request compressed CSV. No GP query targets individual objects. Public snapshot reads and local searches never call CelesTrak.

| Setting | Default | Effect |
|---|---|---|
| `APSE_CACHE_DIR` | `.cache/catalog` | One persistent cache for all processes on this host |
| `APSE_DEBRIS` | `1` | Set `0` to request only Active |
| `APSE_SATCAT` | `1` | Set `0` to omit owner and type enrichment |
| `APSE_CACHE_ONLY` | unset | Set `1` to serve the last local publication without ingestion |
| `APSE_OFFLINE` | unset | Set `1` to disable the server provider |

The [CelesTrak GP format](https://celestrak.org/NORAD/documentation/gp-data-formats.php) defines the query and the omitted Earth, TEME, UTC and SGP4 fields. [SATCAT CSV](https://celestrak.org/satcat/satcat-format.php) supplies only `OWNER` and `OBJECT_TYPE`, joined by NORAD ID. [Owner codes](https://celestrak.org/satcat/sources.php) can denote countries, organizations or joint programs. An owner code does not identify a launch country or necessarily an operator. Missing data, `UNK` and `TBD` appear as Unknown. A group can contain several object types.

The public snapshot manifest records the earliest GP transfer start (`fetched`), SATCAT transfer start (`metadataTime`), assembly time, element epoch span, count totals and uncompressed UTF-8 size. New snapshots also report the source directories’ `FILE_MTIME` in `gpUpdated` and `metadataUpdated`. Each time is UTC in Unix milliseconds. Retained older snapshots may lack these two fields. A directory timestamp indicates when the provider updated that family of files. Each object's mean elements carry their own epoch.

## Local GP import

Load a UTF-8 CelesTrak CSV, a JSON array of GP objects or a single GP object. The [tiny synthetic CSV](../tests/fixtures/tiny.csv) shows the expected fields. Files stay in the browser worker. APSE limits them to 32 MiB and 125,000 rows. Labels can be absent. Use decimal NORAD IDs of 1–9 digits. Numeric strings must represent finite decimal numbers. Use UTC calendar epochs with optional fractions and an optional `Z`. The parser retains the original fraction in `EPOCH` and carries fractional milliseconds to the SGP4 boundary.

Only the compact GP profile can omit the four model fields. Full OMM records identifying their producer must explicitly declare them. Only ephemeris type 0 is accepted. Any contradictory body, reference frame, time system or model is rejected. The importer does not offer raw TLE upload. Embedded legacy TLE pairs must pass line width, matching ID and modulo-10 checksum checks. GP data goes directly to the OMM initializer.

The latest epoch for a repeated ID wins. At equal epochs, the first source wins. All group memberships survive the merge. Superseded rows count as duplicate rejections. Ambiguous quoting and structural errors reject the file. Invalid individual rows otherwise count against the import, which needs at least one usable record. The application separately tests propagation and its time span.

## Operating the cache

The [usage policy](https://celestrak.org/usage-policy.php), checked 2026-12-30, calls for compressed transfers once per update and stopping on non-200 responses. APSE checks the GP directory no more often than every two hours and the SATCAT directory no more often than every twelve hours. Both exceed the one-hour minimum between directory queries. A dataset needs a newer publication marker and its own minimum interval. The GP directory entry `gp-data.csv` represents the entire family. `satcat.csv` signals metadata updates. Their listed sizes apply to the directory entries. Each requested group has its own transfer size.

1. Start APSE with `npm start` or `npm run preview`. The server checks the local ledger at startup, at the next eligible update and at least once an hour. It requests only eligible data and keeps serving the previous verified snapshot during a refresh. `npm run ingest` performs one check with the same limits. Offline mode, cache-only mode and CI disable upstream traffic. Browser reloads only check the APSE origin.
2. On failure inspect the terminal, the manifest status and the private `updates.json` ledger. Redirects are never followed. Every non-200 stops all CelesTrak activity until review. Network and response-validation failures also stop the job. Raw error pages and credentials are excluded from diagnostics. A saved HTTP 200 directory can be reprocessed from its cached `<hash>.data` after a format fix.
3. For a recorded provider stop, resolve the cause before running `npm run resume`. This only acknowledges the stop. HTTP 500 and 503 enforce at least 15 minutes before acknowledgement. Use the next scheduled check or `npm run ingest`. APSE never redownloads the same marker to retry a failed dataset. A new update may therefore be necessary.
4. An interrupted writer recovers automatically. At startup or the next scheduled check, APSE verifies the recorded PID with the local OS. Only a confirmed missing process allows reclamation. Legacy PID files and current token directories are supported. Competing starters can remove only the abandoned token they saw. An in-flight request with no recorded outcome gets a one-minute timeout plus a 15-minute hold from the attempt time. Its update marker, per-source cadence and existing pauses survive recovery. The service wakes after the hold and waits for an eligible publication if necessary. No manual resume is needed for an interruption alone.
5. A running, reused, unreadable or malformed PID blocks takeover. Check the writer and filesystem permissions. A damaged ledger stops ingestion. Restore the cache from backup before proceeding. Keep one persistent local cache in one PID namespace per network egress. Preserve the ledger across restarts and upgrades and never erase it to bypass a wait.

The writer stages validated data and replaces its manifest pointer atomically. Invalid CSV, incomplete transfers, excessive row loss and unexpectedly small feeds cannot replace the last good publication. As a local sanity check, each group must retain at least 90% of its previous row count, with floors of 1,000 for Active and 10 for IRIDIUM 33 debris. An optional dataset failure on a first install can still yield the successful GP subset with its actual coverage.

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

The cache was readable and writable. A separate resolver check returned `ENOTFOUND` inside the sandbox and succeeded with network permission. The earlier diagnostic cannot identify the precise cause of the failed request. The gallery and matched performance runs used the intact original snapshot throughout.

At 23:39 UTC, after checking the failed request, pause, cache integrity and cadence, I resumed the job and ran one ingestion. The GP directory had advanced to 22:05:32 UTC. APSE fetched the two GP files and reused both unchanged SATCAT files from 17:29 UTC. The [new edition](results/public-refresh.json) passed the same offline audit, again with 17,110 unique IDs and 16,313 valid LEO objects. The previous edition remained available by ID.

A [local replay check](results/edition-replay.json) used the production preview with network ingestion disabled. I shared a paused ISS view with Ground track on and opened its fragment in fresh desktop and phone browser contexts. For the earlier edition I changed only the snapshot ID using the [scene codec](../src/core/preferences.ts) and repeated the check. Each of the four views requested exactly one public edition and restored the station at the same UTC millisecond. The earlier edition showed its age and offered the newer data without loading it.

The [offline restart check](results/offline-restart.json) used a separate instance on the same origin before and after restart. With the latest public edition already open, I closed the tab, restarted the server with `APSE_OFFLINE=1` and reopened the home page in the same browser profile. It loaded the public edition from IndexedDB. Search, selection, ground track and sharing worked, and the generated ISS link contained the original snapshot ID. A clean profile on the phone layout went straight to the synthetic demo and could switch to the 2014 ISS. Neither offline page requested a snapshot. The local server continued to serve the app files.
