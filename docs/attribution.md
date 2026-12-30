# Reading the APSE rankings

Each row represents a tracked object in the loaded snapshot. The [default provider](providers.md) combines the Active and Iridium 33 debris groups. This limits what a ranking can tell you. For example, a large U.S. share of fragments in this sample says very little about the distribution of debris worldwide.

## What each group measures

| View | Evidence | Interpretation |
| --- | --- | --- |
| Source codes | The original [SATCAT owner field](https://celestrak.org/satcat/satcat-format.php) | A code can identify a country, an organization, multiple parties or a historical grouping. |
| Countries | A single geographic or explicitly historical [catalog source](https://celestrak.org/satcat/sources.php) | The code does not establish the launch site, launching state, state of registry or operator’s nationality. CIS includes former Soviet records. CZCH includes former Czechoslovak records. |
| Companies | A documented spacecraft family, named launch vehicle, parent mission or company source code | Includes commercial and state-owned companies. A platform can be sold, leased or used by different customers. |
| Agencies | A recognized program or agency code | Includes civil and defense agencies. An agency can sponsor a mission while a contractor manufactures the satellite. |
| Organizations | Institutions, intergovernmental bodies and joint programs | A partnership such as the [ISS](https://www.nasa.gov/international-space-station/space-station-facts-and-figures/) counts once. Joint source codes remain together. |

An object can contribute to both country and company counts. Within the organization categories APSE selects at most one association, so a partnership cannot add an object to every participant’s total. Missing values remain visible in the unmatched group. A company association does not imply current legal ownership, a verified operating role, or the size of a corporate group after mergers.

## Evidence in the object inspector

- **Catalog.** The source key directly names an entity. For example, ESA resolves to the European Space Agency and EUME to EUMETSAT. Neither contributes to a single-country count. Older institutional labels such as ITSO and IM are retained as catalog associations.
- **Identity.** The name, NORAD number and international designator agree. The [Hubble telescope](https://pds.nasa.gov/data/hst-j-wfpc2-3-sl9-impact-v1.0/sl9_0006/document/hstdesc.htm) and the ISS can be recognized even when an archival element set lacks a source code.
- **Family.** A payload name and compatible code support a documented mission or hardware association. A UK-coded OneWeb satellite links to [Eutelsat](https://www.eutelsat.com/satellite-network/oneweb-leo-constellation). KUIPER links to [Amazon Leo](https://www.aboutamazon.com/news/amazon-leo/project-kuiper-becomes-amazon-leo). The [ICEYE platform](https://www.iceye.com/newsroom/press-releases/three-new-iceye-satellites-including-one-for-mda-chorus-successfully-launched) can serve customers across several countries. Generic designations such as COSMOS and rideshare placeholders do not justify a company match.
- **Lineage.** The inspector distinguishes a fragment’s parent from the company behind a launch vehicle. The [Minotaur guide](https://www.northropgrumman.com/wp-content/uploads/Minotaur-IV-VI-User-Guide.pdf) and [Soyuz guide](https://courses.edx.org/asset-v1%3ADelftX%2BAEASM1x%2B1T2023%2Btype%40asset%2Bblock/Soyuz-Users-Manual-March-2012.pdf#page=31) identify vehicle families. Payloads sharing a launch receive no inherited company.
- **Unverified.** Imported files retain their own labels. APSE can interpret the supplied fields but cannot confirm them. Absent or unsupported owner codes have no inferred country.
- **Synthetic.** Demo and benchmark identifiers never establish a real affiliation. This remains true when a demonstration object uses a familiar NORAD number.

The [SATCAT boxscore](https://celestrak.org/satcat/boxscore.php) includes three codes absent from the separate source key in the edition reviewed. APSE recognizes them only when the exact payload name, code and independent mission evidence agree with the [UN country-code list](https://unstats.un.org/unsd/methodology/m49). These exceptions cover JOR for [JY1Sat](https://www.amsat.org/two-way-satellites/jo-97/), KWT for [KuwaitSat-1](https://www.ku.edu.kw/media-center/news/announcements/kuw290561) and [QMR-KWT-2](https://www.orbital-space.com/missions.html), and SVK for [GRBBeta](https://grbbeta.tuke.sk/) and [MARINA](https://spacemanic.com/announcing-marina-the-5th-slovak-satellite/). The object note states the exception. The source field has no general ISO fallback.

## How to read a debris label

On 10 February 2009, Iridium 33 and Cosmos 2251 collided. NASA describes the two parents in its [fragmentation history, p. 456 of the PDF](https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=456). APSE requires a debris category, an explicit fragment name and a matching launch designator. A conflicting owner, a parent identifier or an unrelated launch prevents a match. This avoids assigning every object from a shared launch to the same spacecraft.

An Iridium 33 fragment counts under Iridium as a **parent mission**. This identifies the original spacecraft and makes no judgment about liability or fault. A Cosmos 2251 fragment can have a known parent with no organization assigned. The same check supports [Cosmos 1408](https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=244) and [Fengyun 1C](https://orbitaldebris.jsc.nasa.gov/library/HOOSF_16e.pdf#page=472). Other debris keeps its catalog source when available.

## Local implementation and checks

The [attribution index](../src/attribution/index.ts) follows the original order of immutable catalog entries. A weak cache separates catalog arrays and source kinds. Time, camera and filter changes reuse the same index. The [source key](../src/attribution/sources.ts), [narrow exceptions](../src/attribution/corroborate.ts), [mission rules](../src/attribution/missions.ts) and [lineage rules](../src/attribution/lineage.ts) work offline. Evidence links open only on user request.

Run `npm test -- tests/catalog/attribution.test.ts` for the [focused tests](../tests/catalog/attribution.test.ts). When extending a rule, include a reference that connects the named family to its organization and a counterexample for a conflicting source, category or identity.

The local check on 30 December 2026 UTC used 17,125 records. These are aggregate observations for that snapshot. Live counts change as the catalog refreshes.

| Measure | Count |
| --- | ---: |
| Resolved catalog sources | 17,012 across 97 codes |
| No source supplied | 113 |
| Single-country or historical groups | 16,715 across 77 groups |
| Any organization association | 14,565 across 81 entities |
| Company, agency, other institution, joint | 14,054 / 391 / 94 / 26 |
| Payloads with an organization | 14,455 of 17,015 |
| Debris with a parent | 108 of 108 |
| Rocket bodies with a vehicle family | 2 of 2 |
| No organization match | 2,560 |

The sample contained no unclassified objects. Tests exercise the Unknown category independently. No private snapshot or provider record is needed by the tests.
