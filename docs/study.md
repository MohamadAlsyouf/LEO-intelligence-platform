# Study Space 101 in APSE

Try one question before opening a lesson. **If a satellite circles Earth once a day, can I aim a dish at it and leave the dish alone?**

Read **GSO and GEO**, then inspect a synchronous orbit. Check the period, inclination and eccentricity. One sidereal day gives the right period. A satellite also needs a circular, eastbound orbit over the equator to hold one spot in the sky. Compare your example with [NASA’s diagrams of Earth satellite orbits](https://science.nasa.gov/earth/earth-observatory/catalog-of-earth-satellite-orbits/).

## Find a topic in the briefing book

The lessons accompany Space Foundation’s *The Space Briefing Book* (2019). The supplied PDF puts two printed pages on each interior spread. The app uses the PDF reader’s page number. Pages 1 and 15 are the covers.

| PDF page | Printed pages | Starting points in APSE |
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

## Three short investigations

1. **Time a low orbit.** Open the ISS and find its period in minutes. Divide 1,440 by that number. After one lap the station returns near its starting point in space while Earth turns under it. Expect the ground track to shift. Compare your answer with the two daily laps of a [GPS satellite](https://www.gps.gov/space-segment).
2. **Try to see a pass.** Keep the same observer and time window. Raise the minimum elevation from 10° to 30°. A peak at 24° now falls below the cutoff. Even a high pass needs good lighting for a bright sighting. [NASA’s observing guide](https://www.nasa.gov/missions/station/spot-the-station-frequently-asked-questions/) explains why twilight often helps.
3. **Read a catalog critically.** Compare the download time with the range of element epochs. Check a debris entry, a rocket body and a payload. The debris count omits untracked fragments, and intact objects may keep their original class after retirement. [ESA’s debris guide](https://www.esa.int/articles/space-debris-faq-frequently-asked-questions) explains the limits of observation.

## How to interpret an example

- The selected catalog determines which objects are available. An empty result can mean the source lacks that population. Simulated records illustrate geometry. Historical records illustrate conditions near their own epochs.
- Tags describe properties that can overlap. An Earth imager can simultaneously be low, nearly polar and Sun-synchronous. APSE uses a narrower near-polar range than the 2019 booklet. See [the orbit criteria](orbit-regimes.md) for the thresholds and the distinction between ideal orbits and candidates.
- Historical examples carry dates. The guide predates the [first Artemis I flight in 2022](https://www.nasa.gov/reference/artemis-i-mission-timeline/) and [Ariane 6’s first launch in 2024](https://www.esa.int/Enabling_Support/Space_Transportation/Ariane/Europe_s_new_Ariane_6_rocket_powers_into_space). Catalog counts change with the source and filters. Economic estimates also depend on the activities included, as the [U.S. Bureau of Economic Analysis](https://www.bea.gov/data/special-topics/space-economy) explains.
- Agency and treaty summaries are introductory. [U.S. launch licensing](https://www.faa.gov/space/licenses), [remote sensing](https://space.commerce.gov/regulations/commercial-remote-sensing-regulatory-affairs/licensing/) and [radio station authorization](https://www.law.cornell.edu/cfr/text/47/25.102) address different activities. An owner code alone cannot establish the state of registry, responsibility or liability.

## Maintaining the course

The [lesson index](../src/study/lessons.ts) assembles the [chapter files and glossary](../src/study/content/). Keep lesson IDs stable for navigation. Use physical PDF page numbers and a zero-based correct answer. Search indexes the lessons and glossary, excluding quiz choices that present common mistakes. An exact acronym takes priority over partial word matches.

Run `npm test -- tests/study.test.ts` for offline checks of chapter ordering, coverage, references, topic links, glossary routing, answer keys and search. These checks validate link structure without contacting external sites.
