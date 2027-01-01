# Catalog sources and recovery

LEO to GEO is an independent educational viewer. The public catalog combines general perturbations (GP) mean elements from CelesTrak and the SatTrack bulk export. Positions, velocities, shadows and passes are model results. An element epoch can differ from its file update, the time LEO to GEO received it and the current simulation time. Visual proximity cannot establish collision risk.

## What the local service loads

The default **Public** profile combines three inputs on the local server. It needs no account, API key or per-object queries. The browser talks only to LEO to GEO. Searching, zooming, changing the time and opening the directory make no provider requests.

1. [SatTrack Objects](https://www.sattrackapp.com/data/api) provides an independently published bulk set of USSPACECOM orbital data via Space-Track.org. This covers inactive payloads as well as satellites in service, spent stages, debris and unknown objects. LEO to GEO imports validated mean elements, object IDs, names and reported object types. It ignores inferred activity, country and operator fields. The [field dictionary](https://www.sattrackapp.com/data/dictionary/objects) and [source notes](https://www.sattrackapp.com/sources) describe the export.
2. [CelesTrak GP](https://celestrak.org/NORAD/elements/) supplies Active and Analyst groups plus the [documented partial-name queries](https://celestrak.org/NORAD/documentation/gp-data-formats.php) for `R/B`, `DEB`, `COSMOS`, `WESTFORD` and `VELA`. LEO to GEO requests compressed CSV. Search results overlap, and a name is never definitive evidence of a type. The newest accepted epoch wins for each decimal NORAD ID, with CelesTrak preferred on a tie. The groups contributing a record survive this merge. If both identifiers agree and names differ, LEO to GEO keeps both names for lookup. It can use the catalog label for a stage variant or to replace a generic label. Only the descriptive name in the normalized OMM changes. The inspector identifies which elements won.
3. The [full CelesTrak satellite catalog](https://celestrak.org/satcat/) supplies metadata, including objects that lack public elements. The server accepts a static CSV attachment and checks the header, rows, unique identities and overlap with the staged orbit set before publication. A catalog record alone cannot supply a position. Name, period and mean altitude are insufficient to reconstruct a track.

**Reading the counts.** Rankings and Tracked in the directory count unique initialized orbits. Some have no model at the selected UTC due to the ±14 day window or a failed propagation. The globe count also respects scope and filters. The directory separates objects listed in Earth orbit without usable elements, historical records and other records such as docked spacecraft. Searches can span all of these. No synthetic entry fills a gap. Objects with new elements may precede their first satellite catalog entry. Restricted, lost and undetected objects preclude a complete census.

**Mission status.** LEO to GEO uses the [SATCAT operational status](https://celestrak.org/satcat/status.php) only on payloads. Active includes `+`, `P`, `B`, `S` and `X`. A minus sign means inactive. An explicit question mark or an absent status stays unknown. A decay date or `D` excludes the object from the current orbit set. Status is independent of element age and spacecraft health at the simulated time.

## What changed on 30 December 2026

The earlier [four-group publication](results/metadata-refresh.json) contained two rocket bodies. Its inputs were the Active list and three named breakup groups. A stage appeared only if one of those groups happened to include it. The broader profile joins a full public GP export, seven CelesTrak batches and the full SATCAT file. Source rows can overlap. Each object counts once.

The following [frozen publication](results/world-catalog.json) was assembled at 21:09:31 UTC. Its GP directory marker was 20:05:27 UTC. The SATCAT release was 16:57:20 UTC. The SatTrack run was [2026-12-30T1518Z](https://www.sattrackapp.com/data/v1/objects/runs/2026-12-30T1518Z.json).

| Type | With orbital elements | Modeled at assembly | Listed in Earth orbit without elements |
|---|---:|---:|---:|
| Payload | 19,870 | 19,863 | 810 |
| Rocket body | 2,228 | 2,227 | 87 |
| Debris | 10,453 | 10,323 | 2,071 |
| Unknown | 587 | 574 | 1 |
| **Total** | **33,138** | **32,987** | **2,969** |

The 151 unavailable tracks were outside the model window. There were no other propagation failures. For the one unavailable rocket body, search for GSLV R/B (NORAD 100608). Its elements were dated 3 December 2026. **Go to element epoch** opens the historical model. The [87 additional stages](gallery/catalog-unplaced.webp) have no usable elements in this edition, so there is no position to replay.

CelesTrak contributed the winning elements for 31,258 orbits and Space-Track via SatTrack supplied 1,880. SATCAT removed 31 overlapping GP rows that no longer qualified. The 19,870 tracked payloads comprised 17,016 active, 1,444 explicitly inactive and 1,410 with unknown status.

The [independent source audit](results/public-coverage.json) accounted for all 71,843 SATCAT IDs and 580 additional provisional tracks. The 72,423 searchable records include 36,107 Earth-orbit entries, 35,885 reentries and 431 other entries. Other entries include lunar and planetary missions and docked objects. A search can match either published name on 3,695 records.

- [SATCAT](https://celestrak.org/satcat/satcat-format.php) marked 1,022 orbiting objects with `NEA` (no elements available). All 1,947 other orbiting objects without GP appeared on the [Lost List](https://celestrak.org/satcat/lost.php) at the same release time. One more number on that list, NORAD 39547, already had a reentry record. This was a one-time check. The app never presents an unexplained absence in another release as a confirmed lost object.
- A separate [GP export](https://satellitedata.dev/) dated 03:24:26 UTC had 32,879 identities. Of these, 32,848 were already tracked and SATCAT excluded the remaining 31. The comparison added no new IDs. It checks coverage of published elements only. It cannot count pieces below detection thresholds or infer withheld tracks.
- [Space-Track analyst IDs](https://www.space-track.org/documentation) can be reassigned. The inspector flags provisional numbers and the watchlist requires a permanent ID. A saved scene links to one snapshot while that snapshot is retained.

Run `npm run verify:catalog` to check the current edition. For an expanded public catalog the command replaces `docs/results/world-catalog.json` with the local result. Save the previous report first if you want to compare editions. `node --import tsx scripts/coverage.ts` compares the edition against its original, locally cached SATCAT bytes. With a saved CelesTrak Lost List HTML file and a GP CSV you can add `--lost path/to/lost.html --gp path/to/gp.csv`. The [audit](../scripts/coverage.ts) reads local files only and reports aggregate results, source hashes and any additional IDs. Raw catalogs stay out of the project distribution.

### The next automatic update

The [running service](results/public-turnover.json) checked for data at 22:44:31 UTC, 1.7 seconds after its scheduled time. All seven GP batches respected the two-hour interval. CelesTrak's GP marker moved from 20:05:27 to 22:05:23 UTC. The service reused the same SATCAT and SatTrack releases. It published the [new catalog](results/world-refresh.json) at 22:44:38 with zero rejected rows. An untouched tab requested its manifest at 22:45:17 and had adopted the new records by 22:45:32. No manual request, restart, clock change or lock removal was needed.

The [ID comparison](results/public-orbit-changes.json) found a newer epoch for 21,370 objects and an unchanged epoch for 11,768. No ID was removed or moved to an earlier epoch. Three objects formerly listed without elements gained published orbits. Search for **32210** (Fengyun 1C debris), **35521** (SL-14 debris) and **37996** (Cosmos 2251 debris).

| Type | With orbital elements | Modeled at 22:44:38 | Listed in Earth orbit without elements |
|---|---:|---:|---:|
| Payload | 19,870 | 19,863 | 810 |
| Rocket body | 2,228 | 2,227 | 87 |
| Debris | 10,456 | 10,331 | 2,068 |
| Unknown | 587 | 577 | 1 |
| **Total** | **33,141** | **32,998** | **2,966** |

The [source comparison](results/public-coverage-refresh.json) still accounts for 72,423 unique records. The earlier Lost List includes the three objects with new elements. The remaining gaps include 1,022 entries marked `NEA` plus 1,944 more on that list. This is why a historical lost designation cannot permanently suppress a newer, verified orbit. The number of tracked debris records with a supported parent rose to 7,346. The number of tracked payloads marked inactive stayed at 1,444.

The initial observation ended just after the catalog changed. The app was still computing positions, so the last sample showed zero matches. A [production replay](results/public-exchange-before.json) reproduced this transient gap for 333 ms in Chromium, 138 ms in Firefox and 118 ms in WebKit.

The updated controller keeps the previous catalog available until the replacement has positions for the current UTC with at least one second left in the interval. A reply at the exact end of an interval triggers a new calculation. This reserve applies only to an automatic live switch. It leaves the simulation time and interpolation limits unchanged. In the [same replay after the fix](results/public-exchange.json), all three engines went directly from 28,437 to 28,445 LEO matches with no empty sample. [Three propagation times](results/public-membership-times.json) explain why the count can change within one publication. The replay used the original catalog files and called the normal refresh handler early. It then searched for the three new numbers and compared each selected height with direct propagation. A [delayed worker test](../tests/browser/handoff.spec.ts) verifies that a pause takes precedence and that a late response outside the current interval cannot displace a usable scene.

The [desktop and mobile checks](results/public-refresh-journeys.json) also exercised inactive payloads, rocket stages, missing orbits and debris parents. [All three browsers](results/public-refresh-reopen.json) reopened the complete directory from IndexedDB with no additional snapshot request.

## Live check on 31 December 2026

The server started its CelesTrak check 1.62 seconds after the scheduled 00:44:36.357 UTC deadline. An [open Chromium tab](results/public-turnover-latest.json) picked up the new edition at 00:45:17.863 UTC on its normal polling interval. It sampled 48,331 animation frames. Every sample had matches and the active interval covered the displayed UTC. No manual refresh, clock override or change to the update ledger was used.

All 33,141 NORAD IDs remained in the catalog. The [element comparison](results/public-orbit-changes-latest.json) found 42 payloads with later epochs and 33,098 unchanged element sets. The latest CelesTrak entry for SHIJIAN-31 (NORAD 69570) moved its epoch back 864 microseconds and changed its eccentricity from 0.69396892 to 0.69396890. The app uses the current publication and compares duplicate rows within that publication.

At 00:44:46.681 UTC the [public catalog](results/world-latest.json) had 33,141 tracks. The ±14-day limit excluded 144. SGP4 could not return a valid state for one other payload. That left 32,996 modeled positions, including 2,227 rocket bodies. The [source audit](results/public-coverage-latest.json) counted 72,423 searchable IDs.

| Type | With elements | Modeled at publication | Earth orbit without elements |
|---|---:|---:|---:|
| Payload | 19,870 | 19,862 | 810 |
| Rocket body | 2,228 | 2,227 | 87 |
| Debris | 10,456 | 10,330 | 2,068 |
| Unknown | 587 | 577 | 1 |
| **Total** | **33,141** | **32,996** | **2,966** |

The payload figures include 17,016 marked active, 1,444 explicitly inactive and 1,410 with other or unknown status. Supported parent links cover 7,346 of 10,456 tracked debris records. Of the 2,966 Earth-orbit records without usable elements, SATCAT marked 1,022 as having no elements available. The Lost List from the same SATCAT release accounted for the other 1,944. A separate 32,879-ID GP comparison yielded no additional eligible identity. The directory also includes 35,885 reentered objects and 431 other records.

A [second check of the same publication](results/public-latest-journeys.json) at 01:32 UTC showed 28,444 LEO positions and 32,995 positions in all. Provisional analyst ID 270253 crossed its 14-day cutoff at about 01:13:35 UTC. It remained in the directory. Direct propagation and the time limit reproduced the new counts on both layouts. The number of modeled rocket bodies stayed at 2,227.

### Why the rocket-body count changed

The [02:05:25 UTC edition](results/world-bulk.json) on 31 December used the next SatTrack release, `2026-12-31T0114Z`. The old Active and breakup feeds had just **two** rocket bodies. The expanded service found **2,227** in the orbit files and another **88** in the Earth-orbit directory. It matched 2,034 tracked stages to vehicle families. A stage name or rocket family alone cannot establish who operates the object today.

| Object type | With elements | Modeled at publication | Outside 14 days | Failed in SGP4 | Listed without elements |
|---|---:|---:|---:|---:|---:|
| Payload | 19,872 | 19,864 | 7 | 1 | 810 |
| Rocket body | 2,227 | 2,226 | 1 | 0 | 88 |
| Debris | 10,456 | 10,329 | 127 | 0 | 2,068 |
| Unknown | 587 | 576 | 11 | 0 | 1 |
| **Total** | **33,142** | **32,995** | **146** | **1** | **2,967** |

Of the payloads with elements, 17,016 were marked active, 1,444 inactive and 1,412 had unknown status. A usable orbit cannot establish that the payload is functioning. SATCAT supplied status for records it included. The [source comparison](results/public-coverage-bulk.json) counts 1,410 unknown payloads from that list. The assembled edition has two more payloads outside it. The full directory contains 72,425 distinct IDs, including 35,885 reentry records and 431 other entries.

The [comparison with the previous edition](results/public-orbit-changes-bulk.json) found 33,139 shared numbers, three additions and two removals. NORAD 101779, an Electron stage, still appeared in SATCAT without elements. Temporary number 270205 no longer appeared in either part of the catalog. A separate GP export had both numbers, but its elements for the stage were older and the temporary record had the same epoch. The software keeps these earlier orbits out of current totals. Neither a withdrawn record nor the ability to extrapolate an old orbit can establish reentry.

Of the 2,967 unplaced records, 1,022 had the SATCAT code `NEA` and 1,944 more appeared on the corresponding CelesTrak Lost List. The remaining record was the Electron stage. A loss of current elements can happen between catalog publications.

### Checking a newer file against its predecessor

During the [02:44 UTC automatic update](results/public-history-update.json) the local server began checking CelesTrak 749 ms after its deadline. An open page had paused the Electron stage at its earlier element epoch. The normal manifest poll detected the new edition without moving the time or dropping the selection. Choosing **Latest** restored the new publication at 1× with 28,442 LEO positions.

The [02:44:51 UTC catalog](results/world-followup.json) retained all 33,142 tracks. At publication 32,994 positions were available. Fengyun 1C fragment 37439 had crossed its 14-day cutoff at 02:35:30 UTC. That left 10,328 modeled debris records and 147 records across all types outside the validity window. One payload failed propagation. The [directory audit](results/public-coverage-followup.json) still found 72,425 unique IDs and 2,967 Earth-orbit objects without current elements. The two additional numbers in the independent GP export were still the withdrawn stage and the temporary record described above.

[Comparing individual orbits](results/public-orbit-changes-followup.json) is more informative than comparing file dates. Among confirmed identities, two epochs advanced, 6,586 moved back and 25,975 were unchanged. Every backward shift and one forward shift were smaller than a second. The one larger change was Starlink-4268 (53183), which advanced about 5 h 51 min. Another 5,216 matched records kept their epoch while at least one numerical GP field changed. A new file can revise small details without substantially advancing observation times.

### Reading saved editions

Open the source label and choose **Saved editions**. The local service keeps the latest three public files. The dates show when the local service assembled each file. The newest two intact files supply the comparison. Gains and losses count tracking numbers. Each list shows at most 12 examples. Every tracked record in an available edition remains searchable by opening that edition.

A directory event is only attributed to a track after checking its identity. A reused number can otherwise produce a misleading reentry label. The epoch comparison requires a matching NORAD number, complete international designator and object type. It omits provisional tracks. At 02:05 UTC, 1,610 matched orbits had later epochs, 90 earlier epochs and 30,860 the same epoch. The other 579 shared numbers did not meet the match rules. Counting numbers alone would have shown 1,613 later epochs. The view calls out changes smaller than a second as a subset of the exact totals. Reissued elements can change even if their epoch is unchanged.

Choosing a date pauses the globe at publication. Choosing a specific gain or loss opens its own edition at the element epoch. **Directory → Unplaced → Check earlier editions** looks for an older match on this computer. It only offers records with a stable identity. An individual ID lookup can find a match outside the 12 examples. **Latest** on the time strip returns to the latest available public catalog and the live clock. File rotation can retire a link.

The optional read-only `GET /api/editions` route works on loopback only. Configuring an additional production origin disables history on that service. The optional `object` parameter takes one canonical decimal tracking number. A lookup sends no request to the upstream providers. No local import, profile, location or credential enters the response. The service checks file sizes, digests and records on demand. Concurrent lookups share the scan. A changed file or publication invalidates the two-minute in-memory index. Large scans run in a short-lived [worker](../server/providers/edition-worker.mjs). The browser checks the chosen edition and object against the actual file and stages the first position interval before switching. A failed open leaves the active population intact.

The [production service test](results/public-history-service.json) read three retained files in 3.57 seconds. Two later lookups on the same index took 7 and 5 ms. A [desktop and phone replay](results/public-history-ui.json) took 2.36 and 2.27 seconds respectively to load the archived orbit after selecting it. See [the gallery](gallery/README.md#inspect-an-earlier-orbit) for the exact controls.

### Refresh at 04:44 UTC on 31 December

The [unattended check](results/public-rollover.json) started 941 ms after the scheduled time. The seven GP datasets each met the two-hour minimum, and the existing SATCAT file remained in use. The [04:44:55 UTC publication](results/world-release.json) added three previously unplaced debris objects. CelesTrak supplied the winning elements for 29,233 tracks and Space-Track via SatTrack for 3,912. No tracked ID disappeared. The [independent directory audit](results/public-coverage-release.json) reconciled every one of the 71,843 SATCAT IDs and all 582 additional element IDs.

| Object type | With elements | Modeled at publication | Outside 14 days | Unavailable in SGP4 | Listed without elements |
|---|---:|---:|---:|---:|---:|
| Payload | 19,872 | 19,863 | 7 | 2 | 810 |
| Rocket body | 2,227 | 2,226 | 1 | 0 | 88 |
| Debris | 10,459 | 10,330 | 129 | 0 | 2,065 |
| Unknown | 587 | 576 | 11 | 0 | 1 |
| **Total** | **33,145** | **32,995** | **148** | **2** | **2,964** |

For the full rocket-body inventory, add 2,227 with elements and 88 without them. This gives **2,315 listed in Earth orbit**. The globe showed 2,226 at publication because one element epoch was too far away. The default LEO filter narrows the result further. The payloads included 17,016 marked active, 1,444 inactive and 1,412 with unresolved status. The 36,109 Earth-orbit entries plus 35,885 reentries and 431 other records account for the entire 72,425-record directory.

The [edition comparison](results/public-orbit-changes-release.json) identifies the new tracks as Cosmos 1823 debris 39825, Titan 3C Transtage debris 43515 and SL-8 debris 56999. The first two gained links to a specific parent, bringing the total to 7,348 of the 10,459 tracked fragments. An SL-8 family name alone does not identify the particular stage. The public directory still lists 1,022 records marked `NEA`, 1,941 other unplaced objects on the dated Lost List and the Electron stage 101779. The only saved edition with an orbit for that stage fell outside the three-file history during this update. Its entry now offers no earlier orbit. The [gallery](gallery/README.md#inspect-an-earlier-orbit) preserves the earlier demonstration.

For matching permanent objects, 15,154 epochs advanced, 17,408 were unchanged and one moved earlier by 2.592 ms. The comparison excluded 579 temporary numbers. Four records crossed the 14-day cutoff and three returned inside it. Both Starlink payloads 52634 and 59350 yielded valid states at their own epochs but failed propagation at publication. The app withholds those positions. A failed model evaluation does not establish a reentry.

## Dated mission and debris evidence

The two reference files adapt the [General Catalog of Artificial Space Objects](https://planet4589.org/space/gcat/), © Jonathan McDowell, 2020–2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This build uses the 29 December 2026 release. These tables are historical evidence. They supply no live positions, alerts or changes to SATCAT activity.

- The [mission reference](../src/catalog/mission-ends.json) retains 814 dated payload records. Its builder validates matching JCAT numbers, catalog numbers, launches and pieces. It keeps free Earth-orbit payloads with exact, ordered day-level dates and no uncertainty flag. See the [payload columns](https://planet4589.org/space/gcat/web/cat/pcols.html). The UI looks for an exact piece and ID and omits provisional tracks, active-list entries, conflicting status, past missions outside Earth orbit and future dates. End of regular operations and end of contact can differ. The [21:09 edition](results/world-catalog.json) matched 712 tracked and six unplaced records. Of these, 273 tracked and five unplaced records had no SATCAT status code. They stay in Unknown.
- The [lineage reference](../server/providers/gcat-evidence.json) condenses [object types](https://planet4589.org/space/gcat/web/intro/type.html), [parent links](https://planet4589.org/space/gcat/web/cat/cols.html), stage names, piece suffixes and explicit cautions. The service verifies identities and code agreement against the entire SATCAT directory, including historical parents. It checks any winning GP designators before adding evidence to a snapshot. See [the attribution rules](attribution.md) for examples.

To reproduce both adaptations, place `satcat.tsv`, `satcat100k.tsv`, `psatcat.tsv` and `psatcat100k.tsv` from a single [GCAT release](https://planet4589.org/space/gcat/tsv/cat/) in `.cache/gcat-ref/`. The generated files include input hashes.

```sh
node scripts/mission-history.mjs .cache/gcat-ref --check
node scripts/fragment-evidence.mjs .cache/gcat-ref --check
```

To adopt a newer release, omit `--check`, review the differences and rerun the catalog tests and audits. The browser loads the mission dates on demand. The larger lineage reference stays on the local server.

## Server settings

If you already configured the service, update the application settings in your `.env` file or process environment to the `LEO_TO_GEO_` names in [the example file](../server/.env.example). Keep the same cache path and offline settings when upgrading.

| Setting | Default | Effect |
|---|---|---|
| `LEO_TO_GEO_CACHE_DIR` | `.cache/catalog` | One persistent cache for all processes on this host |
| `LEO_TO_GEO_CATALOG` | `public` | Set `groups` for the smaller CelesTrak-only profile with Active, Iridium 33, Cosmos 2251 and Fengyun 1C debris |
| `LEO_TO_GEO_DEBRIS` | `1` | Set `iridium` for Active plus Iridium 33 debris or `0` for Active alone. Both select the groups profile |
| `LEO_TO_GEO_SATCAT` | `1` | Set `0` to use only CelesTrak group GP without SATCAT enrichment |
| `LEO_TO_GEO_CACHE_ONLY` | unset | Set `1` to serve the last local publication without ingestion |
| `LEO_TO_GEO_OFFLINE` | unset | Set `1` to disable the server provider |

The [CelesTrak GP format](https://celestrak.org/NORAD/documentation/gp-data-formats.php) defines the query and the omitted Earth, TEME, UTC and SGP4 fields. [SATCAT CSV](https://celestrak.org/satcat/satcat-format.php) supplies `OWNER`, `OBJECT_TYPE`, status and directory fields, joined by NORAD ID. [Owner codes](https://celestrak.org/satcat/sources.php) can denote countries, organizations or joint programs. An owner code does not identify a launch country or necessarily an operator. Missing data, `UNK` and `TBD` appear as Unknown. A group can contain several object types. For the smaller groups profile each SATCAT file must overlap its GP group. Joins use only matching NORAD IDs within the group. If more than one file covers the same ID, a later record fills missing fields without overwriting a known value.

The public snapshot manifest records the earliest GP transfer start (`fetched`), SATCAT transfer start (`metadataTime`), assembly time, element epoch span, count totals and uncompressed UTF-8 size. New snapshots also report the source directories’ `FILE_MTIME` in `gpUpdated` and `metadataUpdated`. Each time is UTC in Unix milliseconds. Retained older snapshots may lack these two fields. A directory timestamp indicates when the provider updated that family of files. Each object's mean elements carry their own epoch.

For mixed releases, `catalog.gpFetched` and `catalog.satTrack.fetched` separately identify the retrieval times. The overall age is the oldest GP retrieval. A SatTrack update check uses a six-hour minimum and a verified local ETag. A 304 preserves the original retrieval time. Errors or an older export leave the previous valid release in use. A longer Retry-After takes priority. If only one provider succeeds on first installation, LEO to GEO identifies the reduced coverage. The SatTrack export is bounded independently at 128 MiB before normalization.

Cite each SatTrack release using the run shown under Data sources. For example, SatTrack (2026). *objects, run 2026-12-30T1518Z* [data set]. [Release](https://www.sattrackapp.com/data/v1/objects/runs/2026-12-30T1518Z.json). Orbital data from USSPACECOM via Space-Track.org. SatTrack credits GCAT by Jonathan McDowell, CC BY 4.0, for launch, owner and mission information and CelesTrak by T. S. Kelso for constellation groups. LEO to GEO derives its own group and attribution views. Public element sets must not be used for conjunction assessment.

### Changing coverage

The ordered group list is part of the local cache configuration. Upgrading a recent two-group cache reuses each eligible directory and verified file. The first check requests just the missing files if the other entries remain fresh. The groups profile tracks GP and SATCAT for each group. The public profile uses the single full SATCAT release. A warm upgrade may reuse the previous verified GP groups until the next directory check. Group-specific filters refer to the groups in that edition. If only some groups have metadata on a new installation, the coverage text names which ones. The age of a mixed publication reflects the oldest contributing transfer in each family.

A recent cached GP directory can lag a release boundary. Newly selected groups wait for a fresh directory check in that case. The same protection applies when SatTrack is temporarily unavailable or SATCAT wakes the service first. A failed group retains its attempt record across upgrades. Ingestion checks the retained files when deciding whether a partial edition is safe. An intact predecessor wins. If every saved edition is missing or damaged, the service can publish the verified surviving groups. It also looks for a previously accepted, intact full SATCAT file and preserves its original date when reused. No recovery action shortens the provider’s cooldown.

Keep all LEO to GEO processes using a single directory on the same server version. A server built before the new groups were defined cannot validate the new request keys. To use only the original groups with the current release, set `LEO_TO_GEO_DEBRIS=iridium`. This preserves the other groups’ stored attempt times. Never discard the ledger to change coverage.

## Local GP import

Load a UTF-8 CelesTrak CSV, a JSON array of GP objects or a single GP object. The [tiny synthetic CSV](../tests/fixtures/tiny.csv) shows the expected fields. The browser reads files locally in a worker. A CSV row can span several blocks, even inside a quoted name. A JSON file is parsed as one document. The worker checks the entire input before replacing the catalog. Limits are 32 MiB and 125,000 rows. Labels can be absent. Use decimal NORAD IDs of 1–9 digits. Numeric strings must represent finite decimal numbers. Use UTC calendar epochs with optional fractions and an optional `Z`. The parser retains the original fraction in `EPOCH` and carries fractional milliseconds to the SGP4 boundary.

Only the compact GP profile can omit the four model fields. Full OMM records identifying their producer must explicitly declare them. Only ephemeris type 0 is accepted. Any contradictory body, reference frame, time system or model is rejected. The importer does not offer raw TLE upload. Embedded legacy TLE pairs must pass line width, matching ID and modulo-10 checksum checks. GP data goes directly to the OMM initializer.

The latest epoch for a repeated ID wins. At equal epochs, the first source wins. All group memberships survive the merge. Superseded rows count as duplicate rejections. Ambiguous quoting and structural errors reject the file. Invalid individual rows otherwise count against the import, which needs at least one usable record. The application separately tests propagation and its time span.

## Operating the cache

No manual cleanup is needed after a normal restart. A second LEO to GEO process sharing the cache sees an active writer in the manifest response. The browser polls the local service briefly while publication is in progress. If that publication finishes during the read, the next poll picks up the new edition. Browser polling never triggers upstream downloads.

On launch the browser compares the service’s publication time with the locally retained public edition. If they identify the same retained snapshot, a worker checks the local bytes against the requested ID and validates the contents. A missing or damaged copy sends the worker back to the service for that exact edition. A newer saved edition goes through the same validation. When the app saves a verified fallback, it checks the existing header and body together inside one IndexedDB transaction. This protects newer data from another tab while allowing the app to replace an orphaned header.

The public worker can run alongside the initial demo. A repeated poll for the same ID leaves that work in progress, and an older response cannot supersede a newer incoming edition. If you start using an existing scene, you decide when to switch. If the demo cannot start, the first usable catalog opens with the current search and time controls. A failed download can still fall back to a verified stored edition. A scene link requires the exact requested edition.

Run `npm run verify:restart` for a [two-process recovery test](../scripts/restart-check.ts). It terminates its own fixture writer during a request and observes recovery on the next startup. It uses a temporary cache and a simulated clock and makes no upstream requests. [Browser regression tests](../tests/browser/recovery.spec.ts) cover an older service response, broken local bytes, fresh arrivals, manual retries and a subsequent offline reload.

The [usage policy](https://celestrak.org/usage-policy.php), checked 2026-12-30, calls for compressed transfers once per update and stopping on non-200 responses. LEO to GEO checks the GP directory no more often than every two hours and the SATCAT directory no more often than every twelve hours. Both exceed the one-hour minimum between directory queries. A dataset needs a newer publication marker and its own minimum interval. The GP directory entry `gp-data.csv` represents the entire family. `satcat.csv` signals metadata updates. Their listed sizes apply to the directory entries. Each requested group has its own transfer size.

The two schedules run independently. A late GP refresh, for example after the computer wakes, cannot push the SATCAT check back another two hours. When a new metadata release arrives, groups added more recently may still need to wait. LEO to GEO applies the eligible files, then checks the remaining groups at their own deadlines using the saved directory. On upgrade it corrects a saved GP-only deadline without clearing the previous attempts or shortening a recovery hold. [Ingestion tests](../tests/catalog/ingest.test.ts) reproduce both cases with a local clock.

1. Start LEO to GEO with `npm start` or `npm run preview`. The server checks the local ledger at startup, at the next eligible update and at least once an hour. It requests only eligible data and keeps serving the previous verified snapshot during a refresh. `npm run ingest` performs one check with the same limits. Offline mode, cache-only mode and CI disable upstream traffic. Browser reloads only check the LEO to GEO origin.
2. On failure inspect the terminal, the manifest status and the private `updates.json` ledger. Redirects are never followed. Every non-200 stops all CelesTrak activity until review. If a directory connection fails before any HTTP response, the next scheduled check can recover after the full directory interval. Dataset download, storage and validation failures still require review. Raw error pages and credentials are excluded from diagnostics. A saved HTTP 200 directory can be reprocessed from its cached `<hash>.data` after a format fix.
3. For a recorded provider stop, resolve the cause before running `npm run resume`. This only acknowledges the stop. HTTP 500 and 503 enforce at least 15 minutes before acknowledgement. Use the next scheduled check or `npm run ingest`. LEO to GEO never redownloads the same marker to retry a failed dataset. A new update may therefore be necessary.
4. An interrupted writer recovers automatically. At startup or the next scheduled check, LEO to GEO verifies the recorded PID with the local OS. Only a confirmed missing process allows reclamation. Legacy PID files and current token directories are supported. LEO to GEO checks the token with `lstat` so a synced Windows file can pass even when its directory listing calls it a link. A genuine symbolic link or a nested directory fails the check. Competing starters can remove only the abandoned token they saw. An in-flight request with no recorded outcome gets a one-minute timeout plus a 15-minute hold from the attempt time. Its update marker, per-source cadence and existing pauses survive recovery. The service wakes after the hold and waits for an eligible publication if necessary. No manual resume is needed for an interruption alone.
5. A running, reused, unreadable or malformed PID blocks takeover. Check the writer and filesystem permissions. A damaged ledger stops ingestion. Restore the cache from backup before proceeding. Keep one persistent local cache in one PID namespace per network egress. Preserve the ledger across restarts and upgrades and never erase it to bypass a wait.

The writer stages validated data and replaces its manifest pointer atomically. Brief Windows sharing conflicts (`EPERM`, `EACCES`, `EBUSY`) can block a read or file replacement. For these errors LEO to GEO retries the same local operation with delays of 20 to 1,280 milliseconds, up to 2.54 seconds per operation. The [file tests](../tests/catalog/cache-files.test.ts) exercise a busy destination, a persistent denial and a full disk. The previous ledger stays available during replacement. These retries never send a new HTTP request.

A [Windows sharing test](results/file-contention.json) opened two disposable ledgers from another process using read and write sharing without delete sharing. With one staged copy still waiting, the previous ledger remained readable. Releasing the first handle 401 ms after observing the staged file allowed the save to complete in 673 ms. Holding the other handle for the entire operation returned a busy-file diagnostic in 2,625 ms. The old ledger was intact. Neither directory contained a temporary file after the attempt.

Invalid CSV, incomplete transfers, excessive row loss and unexpectedly small feeds cannot replace the last good publication. As a local sanity check, each group must retain at least 90% of its previous row count, with floors of 1,000 for Active and 10 for each debris group. An optional dataset failure on a first install can still yield the successful GP subset with its actual coverage.

For a publication with rejected GP rows, the service status includes counts by reason. The Public profile counts overlapping NORAD IDs as merges. The smaller Groups profile counts duplicates across groups as rejections. The private ledger associates these counts with each retained content ID so a fallback publication gets its own diagnostics. Only fixed labels and counts appear in the summary. Less frequent reasons may be grouped to leave room for recovery instructions. Older publications still work and show the original rejected total if the breakdown is unavailable.

The server keeps the latest three public snapshot versions and the last staged response per dataset. If a publication is damaged, the service uses an earlier intact version when available. A `ct-` ID carries the first 128 bits of the SHA-256 digest of the serialized body following the fixed ID field. Both server and worker check the bytes. This detects changed content without certifying upstream authorship. IndexedDB may hold one validated public snapshot locally. No imported or licensed records enter this cache.

The provider allows local display and caching. It does not grant redistribution rights. Keep the ignored cache out of source control, shared CDNs and static builds. An operator must separately establish display, retention and redistribution rights before making any deployment public.

## LeoLabs remains unconfigured

The [APIs.io MCP listing](https://apis.io/servers/leo-labs/leo-labs/) describes a proposed descriptor. The [APIs.io catalog specification](https://apis.io/apis/leo-labs/leo-labs-catalog-api/) identifies its schema as derived. The [official platform](https://leolabs.space/platform/) describes commercial API capabilities. The [website terms](https://leolabs.space/terms-of-use/) direct licensees to their specific order and data license. Review on 2026-12-26 found no configured trusted connector or verified customer contract here.

To request access, contact LeoLabs through the [official platform](https://leolabs.space/platform/) and describe the intended use. Ask which catalog, state and observation products are available, which may be shown to a guest, and whether local caching is allowed. Request official API documentation and credentials for the licensed product. Adding a key alone cannot enable this integration.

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

A later GP directory check at 20:24 UTC stopped with a network or cache error. LEO to GEO kept the original edition. Repeating the offline audit reproduced the counts and orbital results. The old publication predated embedded directory timestamps, and its latest directory attempt had no response. The [retention check](results/retained.json) verified the directory timestamps recorded at publication against all four saved group markers and matched the four staged files to their recorded hashes. No raw catalog records appear in these reports.

The cache was readable and writable. A separate resolver check returned `ENOTFOUND` inside the sandbox and succeeded with network permission. The earlier diagnostic cannot identify the precise cause of the failed request. The December 26 captures and measurements used the intact original snapshot throughout.

At 23:39 UTC, after checking the failed request, pause, cache integrity and cadence, I resumed the job and ran one ingestion. The GP directory had advanced to 22:05:32 UTC. LEO to GEO fetched the two GP files and reused both unchanged SATCAT files from 17:29 UTC. The [new edition](results/public-refresh.json) passed the same offline audit, again with 17,110 unique IDs and 16,313 valid LEO objects. The previous edition remained available by ID.

A [local replay check](results/edition-replay.json) used the production preview with network ingestion disabled. I shared a paused ISS view with Ground track on and opened its fragment in fresh desktop and phone browser contexts. For the earlier edition I changed only the snapshot ID using the [scene codec](../src/core/preferences.ts) and repeated the check. Each of the four views requested exactly one public edition and restored the station at the same UTC millisecond. The earlier edition showed its age and offered the newer data without loading it.

The [offline restart check](results/offline-restart.json) used a separate instance on the same origin before and after restart. With the latest public edition already open, I closed the tab, restarted the server with `LEO_TO_GEO_OFFLINE=1` and reopened the home page in the same browser profile. It loaded the public edition from IndexedDB. Search, selection, ground track and sharing worked, and the generated ISS link contained the original snapshot ID. A clean profile on the phone layout went straight to the synthetic demo and could switch to the 2014 ISS. Neither offline page requested a snapshot. The local server continued to serve the app files.

## Earlier refresh measurements on December 30

The local server started at 08:34 UTC with a verified 06:58 publication. Since that edition was still fresh, the startup check kept the existing request timestamps. When the GP window opened at 08:58:15 UTC, the server checked the directory, fetched both GP groups and reused the SATCAT data. The GP directory timestamp advanced from 06:05:25 to 08:05:26 UTC. LEO to GEO published a new edition at 08:58:18 UTC and retained the previous edition. The two-group audit found 17,125 unique objects, zero rejections and 17,116 available positions at publication.

A [phone-size Chromium session](results/automatic-refresh.json) opened the local app before this check. The two immediate local manifest reads came from the development remount. The browser fetched the earlier edition once and then picked up the new snapshot automatically on the five-minute poll at 08:59:09 UTC. The test compared content IDs because the two editions had the same total count. An explicit selection or shared scene keeps its chosen edition until the user switches. No scheduled task or external monitor is required. The LEO to GEO server needs to be running for background checks.

### Adding the two debris groups

The [four-group upgrade](results/public-expansion.json) reused all six fresh directory and group responses. It needed two new GP transfers and two new SATCAT transfers. During this change the Cosmos 2251 request returned HTTP 200. Its response and a staged ledger were present when the local update stopped. The exact cause of the incomplete file replacement was not recorded. After checking the saved CSV and all 580 rows, I acknowledged the stop and added the bounded local file retries described above. On restart the service reused the same Cosmos 2251 response, including its original request time and hash.

At 09:25 UTC the service published [19,701 distinct IDs](results/catalog.json), rejected zero rows, retained the 08:58 edition and released the lock. The three debris groups each contained their original spacecraft as a payload. The [parent ranking](attribution.md) counts the 2,682 fragments separately. A group’s total record count can therefore exceed its fragment count.

### Following the expanded catalog

The [next two automatic publications](results/expanded-refresh.json) contained 19,724 objects at 14:00 UTC and 19,719 at 18:38 UTC. These are the times the host produced the snapshots. The clock advanced past the expected check times on both occasions. All five GP request times advanced while the five SATCAT attempts stayed unchanged. The [18:38 audit](results/catalog-refresh.json) counted 19,664 modeled positions at publication, 55 unavailable positions and zero rejected rows. The benchmark used the earlier 09:25 publication. The [gallery log](gallery/index.json) identifies the snapshot for each view.

The [independent SATCAT check](results/metadata-schedule.json) was due at 18:58:15 UTC, about 100 minutes before the next GP check. The service checked the directory at 18:58:16 and retrieved the eligible Active and Iridium 33 files. The Cosmos 2251 and Fengyun 1C files had later deadlines because they were added at 09:24. This is why the combined manifest still shows the older SATCAT release time. LEO to GEO preserved all GP elements and [classified 27 previously unknown objects](results/metadata-refresh.json). The total stayed at 19,719. An untouched 390 × 844 Chromium tab polled the local service at 18:59:25, switched to the updated publication and showed the correct three debris parent totals.
