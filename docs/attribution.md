# Reading the LEO to GEO rankings

Each row counts objects linked to a single group in the chosen scope. The [Parents view](gallery/catalog-parents.webp) compares counts by original spacecraft or rocket stage within Debris. The [default profile](providers.md) combines public USSPACECOM orbital elements via SatTrack with CelesTrak GP and the full satellite catalog. Counts describe the selected public edition. Small fragments, missing orbital data and restricted objects limit coverage.

To inspect a group, open **Rankings**, choose a type, then select a country, company, agency, organization or source code. **Browse objects** opens the underlying entries. **Show on atlas** applies that group to the globe and map. The details for each object give the evidence behind its links. A mission or launcher match cannot establish ownership or responsibility for an event.

**Tracked orbits** includes every initialized orbit, including those outside the model's time window. **Globe matches** uses the active filters and instant, including a pending altitude preview. The coverage percentage divides the number matched to a group by the full count in the selected scope, orbit and category. Unassigned records are accessible below the ranked list. Ranks follow competition scoring. Two groups tied in first place are followed by third place.

Run `npm run verify:catalog` to audit the local publication. With no cache or with `-- --demo` the same checks use the synthetic catalog. The [audit](../scripts/catalog-check.ts) checks 840 combinations of scope, type, orbit and grouping. It compares exact object indices and tied ranks with a separate grouping pass, then hands the largest available group in each modeled query to the display filter. [Expanded public results](results/world-catalog.json) and [demo results](results/catalog-demo.json) include totals and no raw orbital elements.

**Payloads** adds Active, Inactive and Unknown to the type selector. The active group includes partial service, spares, backup and extended missions. Only an explicit nonoperational status counts as inactive for tracked payloads. Missing mission status stays unknown. A fragment, spent stage or unidentified object has no payload status. Open **Directory** for historical records, objects without elements and other catalog entries. These stay outside all rankings and globe filters.

When GP and SATCAT names differ and both identifiers match, LEO to GEO keeps the second name searchable. The catalog's more specific name can replace a generic label or distinguish rocket stage variants. Model parameters always come from the winning element set.

## What each group measures

| View | Evidence | Interpretation |
| --- | --- | --- |
| Parents | A matching fragment name and launch designator, with no conflicting source | Ranks original spacecraft and stages by identified pieces. The denominator includes debris with unknown parents and excludes all other object types. |
| Source codes | The original [SATCAT owner field](https://celestrak.org/satcat/satcat-format.php) | A code can identify a country, an organization, multiple parties or a historical grouping. |
| Countries | A single geographic or explicitly historical [catalog source](https://celestrak.org/satcat/sources.php) | The code does not establish the launch site, launching state, state of registry or operator’s nationality. CIS includes former Soviet records. CZCH includes former Czechoslovak records. |
| Companies | A documented spacecraft family, named launch vehicle, parent mission or company source code | Includes commercial and state-owned companies. A platform can be sold, leased or used by different customers. |
| Agencies | A recognized program or agency code | Includes civil and defense agencies. An agency can sponsor a mission while a contractor manufactures the satellite. |
| Organizations | Institutions, intergovernmental bodies and joint programs | A partnership such as the [ISS](https://www.nasa.gov/international-space-station/space-station-facts-and-figures/) counts once. Joint source codes remain together. |

An object can contribute to both country and company counts. Within the organization categories LEO to GEO selects at most one association, so a partnership cannot add an object to every participant’s total. Missing values remain visible in the unmatched group. A company association does not imply current legal ownership, a verified operating role, or the size of a corporate group after mergers.

## Evidence in the object inspector

- **Catalog.** The source key directly names an entity. For example, ESA resolves to the European Space Agency and EUME to EUMETSAT. Neither contributes to a single-country count. Older institutional labels such as ITSO and IM are retained as catalog associations.
- **Identity.** The name, NORAD number and international designator agree. The [Hubble telescope](https://pds.nasa.gov/data/hst-j-wfpc2-3-sl9-impact-v1.0/sl9_0006/document/hstdesc.htm) and the ISS can be recognized even when an archival element set lacks a source code.
- **Family.** A payload name and compatible code support a documented mission or hardware association. A UK-coded OneWeb satellite links to [Eutelsat](https://www.eutelsat.com/satellite-network/oneweb-leo-constellation). KUIPER links to [Amazon Leo](https://www.aboutamazon.com/news/amazon-leo/project-kuiper-becomes-amazon-leo). The [ICEYE platform](https://www.iceye.com/newsroom/press-releases/three-new-iceye-satellites-including-one-for-mda-chorus-successfully-launched) can serve customers across several countries. Generic designations such as COSMOS and rideshare placeholders do not justify a company match.
- **Lineage.** The inspector distinguishes a fragment’s parent from the company behind a launch vehicle. The [Minotaur guide](https://www.northropgrumman.com/wp-content/uploads/Minotaur-IV-VI-User-Guide.pdf) and [Soyuz guide](https://courses.edx.org/asset-v1%3ADelftX%2BAEASM1x%2B1T2023%2Btype%40asset%2Bblock/Soyuz-Users-Manual-March-2012.pdf#page=31) identify vehicle families. Payloads sharing a launch receive no inherited company.
- **Unverified.** Imported files retain their own labels. LEO to GEO can interpret the supplied fields but cannot confirm them. Absent or unsupported owner codes have no inferred country.
- **Synthetic.** Demo and benchmark identifiers never establish a real affiliation. This remains true when a demonstration object uses a familiar NORAD number.

The [SATCAT boxscore](https://celestrak.org/satcat/boxscore.php) includes three codes absent from the separate source key in the edition reviewed. LEO to GEO recognizes them only when the exact payload name, code and independent mission evidence agree with the [UN country-code list](https://unstats.un.org/unsd/methodology/m49). These exceptions cover JOR for [JY1Sat](https://www.amsat.org/two-way-satellites/jo-97/), KWT for [KuwaitSat-1](https://www.ku.edu.kw/media-center/news/announcements/kuw290561) and [QMR-KWT-2](https://www.orbital-space.com/missions.html), and SVK for [GRBBeta](https://grbbeta.tuke.sk/) and [MARINA](https://spacemanic.com/announcing-marina-the-5th-slovak-satellite/). The object note states the exception. The source field has no general ISO fallback.

The Source codes tab keeps these labels stable across all records. For example, if a file contains KuwaitSat-1 and an unidentified object both coded KWT, both count under **Unlisted code · KWT**. Only KuwaitSat-1 contributes to Kuwait in the Countries tab. Both remain unverified file records.

## A tracked catalog on 30 December 2026

The [21:09 UTC audit](results/world-catalog.json) checked 33,138 tracked objects. The 10,453 objects cataloged as debris included 4,746 with a supported spacecraft parent, 2,598 with a supported stage parent and 3,109 with no confident parent. The latter stay in the denominator. Of 2,228 rocket bodies, 2,035 have a family or stage identification. Vehicle evidence connects 654 to an organization. A further 37 have a direct institutional source code, giving 691 organization links for rocket bodies. This separates a catalog association from a manufacturer claim. Across all types, 16,378 objects have a supported company, agency, joint or other institutional link.

The [GCAT reference](providers.md#dated-mission-and-debris-evidence) provides 1,888 individual stage identities and direct links for 2,598 debris records associated with stages and 1,926 associated with spacecraft. Some repeat an independently documented match. In this edition, 864 debris records carry a caution indicating uncertain parentage or conflicting evidence. The cross-check withheld 69 labels that the simpler rules would have assigned. See the [offline builder](../scripts/fragment-evidence.mjs), [catalog join](../server/providers/fragmentEvidence.ts) and [conflict tests](../tests/catalog/fragment-evidence.test.ts).

## How to read a debris label

Take **CZ-6A DEB**. Several launches used the same rocket family. Open **Rankings → Debris → Parents** and inspect **CZ-6A Y2 Stage 2**. The [example](gallery/catalog-fragment.webp) associates 605 pieces with the stage cataloged as NORAD 54236, piece 2022-151B. Another row, **CZ-6A Y21 Stage 2**, has a different ID and 564 pieces. Search the directory for 54262 to see the first relationship. The source checks require a distinct piece, a matching launch and source code, compatible names and a supported parent record. A link does not identify a responsible party or a breakup mechanism.

On 10 February 2009, Iridium 33 and Cosmos 2251 collided. NASA describes the two parents in its [fragmentation history, p. 456 of the PDF](https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=456). LEO to GEO requires a debris category, an explicit fragment name and a matching launch designator. A conflicting owner, a parent identifier or an unrelated launch prevents a match. This avoids assigning every object from a shared launch to the same spacecraft.

An Iridium 33 fragment appears under **Iridium 33** (NORAD 24946) in Parents and under **Iridium** in Companies. A Cosmos 2251 fragment can have a known parent (NORAD 22675) with no organization assigned. Keeping these relationships separate avoids assigning the fragments of both spacecraft to one company. Neither establishes liability or fault. The same check supports [Cosmos 1408](https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=244) and [Fengyun 1C](https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=472). Other debris keeps its catalog source when available.

## Local implementation and checks

The [attribution index](../src/attribution/index.ts) follows the original order of immutable catalog entries. A weak cache separates catalog arrays and source kinds. Time, camera and filter changes reuse the same index. The [source key](../src/attribution/sources.ts), [narrow exceptions](../src/attribution/corroborate.ts), [mission rules](../src/attribution/missions.ts) and [lineage rules](../src/attribution/lineage.ts) work offline. Evidence links open only on user request.

Run `npm test -- tests/catalog/attribution.test.ts` for the [focused tests](../tests/catalog/attribution.test.ts). When extending a rule, include a reference that connects the named family to its organization and a counterexample for a conflicting source, category or identity.

### Earlier, narrower profile

The [publication at 09:25 UTC on 30 December 2026](results/catalog.json) has 19,701 entries and 19,646 modeled positions at publication. The table describes the full catalog. The 81 identified entities include 50 companies, 12 agencies and 19 other or joint institutions. Live counts change as the catalog refreshes.

| Measure | Count |
| --- | ---: |
| Source code supplied | 19,588 across 97 codes |
| Code listed in the SATCAT source key | 19,583 across 94 codes |
| Unlisted code with a corroborated country | 5 across 3 codes |
| No source supplied | 113 |
| Single-country or historical groups | 19,291 across 77 groups |
| Any organization association | 14,565 across 81 entities |
| Company, agency, other institution, joint | 14,054 / 391 / 94 / 26 |
| Payloads with an organization | 14,455 of 17,017 |
| Debris with a parent | 2,682 of 2,682 |
| Rocket bodies with a vehicle family | 2 of 2 |
| No organization match | 5,136 |

Three original spacecraft account for the fragments in this sample. The [desktop and phone checks](results/parent-views.json) verified the counts in the ranking, opened a fragment and its study example, returned to the parent, then checked every modeled match on the atlas. The sample draws from selected breakup groups, so these percentages cannot describe the global debris population.

| Parent | NORAD ID | Fragments | Share of sampled debris | Shown at the test time |
| --- | ---: | ---: | ---: | ---: |
| Fengyun 1C | 25730 | 1,995 | 74.4% | 1,953 |
| Cosmos 2251 | 22675 | 579 | 21.6% | 575 |
| Iridium 33 | 24946 | 108 | 4.0% | 107 |

The 09:25 UTC sample had no unclassified objects. By 14:00 UTC, [27 new Active records](results/expanded-refresh.json) had arrived in GP ahead of the cached SATCAT file. The [18:38 UTC audit](results/catalog-refresh.json) still found 27 objects without a catalog type. On [desktop and phone](results/latest-parents.json), each remained available under **Unknown** and **No source code**. None counted toward a country. The same checks verified the three parent rankings and red markers after the update. The automated suite uses local fixtures and needs no private records.

At 18:58 UTC, [the next metadata check](results/metadata-schedule.json) supplied a payload classification and owner code for all 27. The [new rankings](results/metadata-refresh.json) contained 17,035 payloads, two rocket bodies and 2,682 fragments. There were still 113 objects without a source code. The number of records with a supported company, agency or other organizational link rose from 14,559 to 14,586. The ranking denominator stayed at 19,719 throughout.

**Why did the company count change when the number of objects stayed the same?** The 27 entries already had Starlink names. The updated SATCAT records supplied the supporting US code and payload type. The United States row increased from 12,755 to 12,782, and SpaceX rose from 11,141 to 11,168. These are the same 27 spacecraft counted along two dimensions. [Desktop and phone checks](results/refreshed-rankings.json) confirmed each new association, followed an inspector link into the company ranking and verified the leading row and group count in all five general rankings.
