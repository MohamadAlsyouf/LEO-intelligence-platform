# Study Space 101 in LEO to GEO

Open **Field guide** in the header. The book icon does the same on a phone. The six chapters connect the briefing book to the current catalog, including the offline demo. The guide remembers your last lesson locally. When you choose a lesson, its ID appears in the URL so you can share it. Bookmarks and quiz answers stay in this browser. **Practice** revisits missed questions. **Glossary** offers 70 flashcards, and **Acronyms** has its own study deck.

Try one question before opening a lesson. **If a satellite circles Earth once a day, can I aim a dish at it and leave the dish alone?**

Read **GSO and GEO**, then inspect a synchronous orbit. Check the period, inclination and eccentricity. One sidereal day gives the right period. A satellite also needs a circular, eastbound orbit over the equator to hold one spot in the sky. Compare your example with [NASA’s diagrams of Earth satellite orbits](https://science.nasa.gov/earth/earth-observatory/catalog-of-earth-satellite-orbits/).

## Find a topic in the briefing book

The lessons accompany Space Foundation’s *The Space Briefing Book* (2019). The supplied PDF puts two printed pages on each interior spread. The app uses the PDF reader’s page number. Pages 1 and 15 are the covers.

| PDF page | Printed pages | Starting points in LEO to GEO |
| --- | --- | --- |
| 2 | 1–2 | Space economy, civil missions, commercial providers, national security |
| 3 | 3–4 | Agency roles, weather satellites, the history of Air Force Space Command |
| 4–6 | 5–10 | U.S. policy, authorization, funding and licensing |
| 7 | 11–12 | ISS partners, international agencies and exploration |
| 8 | 13–14 | Outer Space Treaty, rescue, liability, registration and the Moon Agreement |
| 9 | 15–16 | Orbit families, shape, tilt, height and timing |
| 10 | 17–18 | Spacecraft hardware, imaging, communications, navigation and ground passes |
| 11 | 19–20 | Tracking, debris, uncertainty and space weather |
| 12–13 | 21–24 | How rockets fly, launch vehicles and their missions |
| 14 | 25–26 | Spacecraft and acronyms |

Each of the 24 lessons includes a question with feedback, a local activity, related lessons and references. The glossary includes all 32 abbreviations from printed page 26. Try searching for **GPS**, **Sun-synchronous**, **Kibo**, **R/B** or **liability**. The course text and questions are bundled with the app. Following a reference to another website requires connectivity.

## Study acronyms

Open **Field guide → Acronyms** for 41 cards covering 45 meanings from the April 2024 LeoLabs handout *You Are Speaking My Language…*. Search for a short form or words in its meaning or explanation. Expand a row to read the context and find the handout page. **Multiple meanings** isolates CA, IC, OD and SDA. Try **OD** to compare orbital debris with orbit determination.

Choose **Study** to practice just the matching cards. Recall the meaning, select **Show answer**, then choose **Got it** or **Review later**. The bookmark beside a term also adds it to **To review**, which stays in this browser. **Got it** removes it from that list. At the end of a round, **Practice missed cards** repeats the terms you marked for review.

## Three short investigations

1. **Time a low orbit.** Choose **LEO** on the atlas, then **ISS** or **Tiangong**. Find its period in minutes and divide 1,440 by that number. After one lap the station returns near its starting point in space while Earth turns under it. Expect the ground track to shift. Compare your answer with the two daily laps of a [GPS satellite](https://www.gps.gov/space-segment).
2. **Try to see a pass.** Keep the same observer and time window. Raise the minimum elevation from 10° to 30°. A peak at 24° now falls below the cutoff. Even a high pass needs good lighting for a bright sighting. [NASA’s observing guide](https://www.nasa.gov/missions/station/spot-the-station-frequently-asked-questions/) explains why twilight often helps.
3. **Read a catalog critically.** Compare the download time with the range of element epochs. Check a debris entry, a rocket body and a payload. The debris count omits untracked fragments, and intact objects may keep their original class after retirement. [ESA’s debris guide](https://www.esa.int/articles/space-debris-faq-frequently-asked-questions) explains the limits of observation.

## Use the diagrams

- In the [orbit lab](gallery/study.webp), pick **LEO**, **MEO**, **GSO**, **GEO**, **Polar**, **SSO** or **HEO**. The lesson, highlighted menu entry and catalog example follow your choice. **GSO** and **GEO** share a lesson with separate examples and atlas filters.
- Switch between space and ground track, move the time slider, and compare altitude, speed and inclination. Changing orbits preserves the slider position and keeps the ground track open if you selected it. The ideal orbit completes in 24 playback seconds. The readout uses simulated elapsed time. Scale and viewpoint adapt to the example. A hollow marker on a dashed arc can be behind Earth.
- In [Inside a satellite](gallery/hardware.webp), choose a numbered part. Compare its job with a [launch vehicle](../src/study/Anatomy.tsx). The bus keeps the mission hardware powered, pointed and connected. These are annotated examples. The tracker has no data about deployed configuration or attitude.
- In the [observer diagram](gallery/link.webp), leave the spacecraft’s height fixed and change the elevation angle. Compare altitude, straight-line distance to the observer and one-way light time. The geometric horizon assumes a spherical Earth without terrain, atmosphere or obstructions.
- Try **Rankings → Debris → Parents**. Open **Cosmos 2251**, then **Browse objects**. Inspect a fragment and open **Study space debris**. Compare its original spacecraft with one from Iridium 33. [NASA describes the two breakups](https://orbitaldebris.jsc.nasa.gov/faq/) that produced the three debris groups. An identified parent can still lack a company match. [Attribution notes](attribution.md) describe those differences.

## Seven objects to look up

Press **/**, type a NORAD ID and choose the matching object. **Reveal** clears filters that hide it. Open the orbit tags in the inspector to see the measurements, then use a **Study** link to compare the object with an ideal orbit. The app keeps the selected object as its example when it fits the lesson. The [desktop and phone checks](results/orbit-study.json) followed all seven objects from search through the correct comparison, matched the lesson count to the catalog and reopened the same object.

| Look up | Tags to compare | Question to answer |
| --- | --- | --- |
| ISS · 25544 | LEO | How far does Earth turn during the station’s 92.9-minute orbit? |
| Landsat 8 · 39084 | LEO, SSO, Polar, Retrograde | How can one path fit four descriptions? |
| Iridium 33 fragment · 35806 | LEO, Polar | It circles Earth about as quickly as Landsat 8. Does it keep similar local solar time? |
| NAVSTAR 84 · 64202 | MEO | What fraction of a sidereal day does one orbit take? |
| GOES 18 · 51850 | GEO, GSO | How much does the subpoint move north or south? |
| QZS-1R · 49336 | GSO | What changes when a synchronous orbit is tilted by nearly 38°? |
| Meridian 7 · 40296 | Molniya, HEO, Crossing | Its period is close to NAVSTAR 84’s. Where does it spend most of that time? |

<details>
<summary>Compare your observations with the 30 December 2026 sample</summary>

- Earth turns roughly 23° during one ISS orbit. The orbit plane also drifts, so the ground track shifts on the next pass.
- Landsat 8 and the fragment both pass close to the poles. The low altitude, near-polar tilt and westward motion of Landsat 8 describe three properties. Its estimated orbital plane drift of 0.987° east per day also follows the mean Sun closely. The fragment’s plane drifts 0.443° west per day. Only Landsat 8 qualifies as an SSO candidate.
- Both synchronous examples take about 1,436 minutes. In this run, GOES 18 stayed within 0.09° of the equator. QZS-1R swept from 37.93° S to 37.92° N. Try the **GSO** and **GEO** ground tracks in turn. The ideal GEO point stays still.
- NAVSTAR 84 and Meridian 7 each take nearly 718 minutes, half a sidereal day. The former stayed close to 3.87 km/s. Meridian 7 slowed from about 8.54 km/s near perigee to 1.76 km/s near apogee. It spends longer on the northern part of the orbit, where it is farther from Earth.

These rounded observations use the [09:25 UTC edition](results/catalog.json). For each object the check sampled 1,441 evenly spaced SGP4 states across one mean period starting at publication. Speeds are inertial. Latitudes refer to the WGS84 subpoint. The [first-order plane drift](orbit-regimes.md) uses the mean elements at their epoch. New editions can change the values and availability of these examples.

</details>

## Try three catalog investigations

Open **Directory** from the atlas header with the public catalog loaded. Search by the NORAD number and check the exact number in the first row. Each case below uses the [30 December 2026 snapshot](results/world-catalog.json). Newer data can change the result.

1. **Can a satellite be tracked after contact ends?** Search for **573**, Telstar 2. Expand the row. [Compare the dates](gallery/catalog-phone-history.webp) for the orbital elements and the end of contact. GCAT dates the latter to 7 May 1965. The December 2026 elements still support a position. SATCAT supplied no operating status for this payload. That is why it appeared under **Unknown**. Find a second example with the **End of contact** filter. See PDF pages 10–11.
2. **Which stage is linked to this fragment?** Search for **54262**. Check the parent record, then find **54236**. One is a piece of debris and the other is a rocket stage. Open **Rankings → Debris → Parents** and find [CZ-6A Y2 Stage 2](gallery/catalog-fragment.webp). The 605 pieces in this group each count once. The parent stage belongs to a different object type. The count cannot tell you how many smaller fragments escaped detection. See PDF pages 11–13.
3. **Why can a rocket be listed without a dot on the globe?** Look up **2260**, a Delta stage. The [directory](gallery/catalog-unplaced.webp) has its launch and identity but lacks elements for its orbit. Compare **100608**, a GSLV stage. Its elements were too old for a position at publication. **Go to element epoch** could still show its earlier orbit. Which of these cases would changing the date fix? Only the second. See PDF pages 9 and 11.

## How to interpret an example

- The selected catalog determines which objects are available. An empty result can mean the source lacks that population. Simulated records illustrate geometry. Historical records illustrate conditions near their own epochs.
- Tags describe properties that can overlap. An Earth imager can simultaneously be low, nearly polar and Sun-synchronous. LEO to GEO uses a narrower near-polar range than the 2019 booklet. See [the orbit criteria](orbit-regimes.md) for the thresholds and the distinction between ideal orbits and candidates.
- Historical examples carry dates. The guide predates the [first Artemis I flight in 2022](https://www.nasa.gov/reference/artemis-i-mission-timeline/) and [Ariane 6’s first launch in 2024](https://www.esa.int/Enabling_Support/Space_Transportation/Ariane/Europe_s_new_Ariane_6_rocket_powers_into_space). Catalog counts change with the source and filters. Economic estimates also depend on the activities included, as the [U.S. Bureau of Economic Analysis](https://www.bea.gov/data/special-topics/space-economy) explains.
- Agency and treaty summaries are introductory. [U.S. launch licensing](https://www.faa.gov/space/licenses), [remote sensing](https://space.commerce.gov/regulations/commercial-remote-sensing-regulatory-affairs/licensing/) and [radio station authorization](https://www.law.cornell.edu/cfr/text/47/25.102) address different activities. An owner code alone cannot establish the state of registry, responsibility or liability.

## Maintaining the course

The [lesson index](../src/study/lessons.ts) assembles the [chapter files and glossary](../src/study/content/). Keep lesson IDs stable for navigation. Use physical PDF page numbers and a zero-based correct answer. Search indexes the lessons and glossary, excluding quiz choices that present common mistakes. An exact acronym takes priority over partial word matches.

Run `npm test -- tests/study.test.ts tests/acronyms.test.ts` for offline checks of chapter ordering, coverage, references, topic links, glossary routing, answer keys, acronym cards and search. These checks validate link structure without contacting external sites.
