# LEO to GEO controls

## Move between the atlas, rankings, directory and lessons

Use browser Back and Forward to revisit pages. Reloading or bookmarking `/rankings`, `/directory` or `/guide` reopens that workspace. A lesson link such as `/guide/geo` opens the same lesson on another device. Searches, quiz answers and temporary panels stay out of the URL.

An object link such as `/object/25544` looks up the number in the available catalog. Use **Share** to include the exact catalog edition, simulation time and filters. Private file selections stay out of links.

The header opens **Rankings**, **Directory** and **Field guide** directly from the atlas. On narrow screens use the bar chart, list and book icons. **Back to atlas** (**Atlas** on phones) or Esc returns to the view you left. An explicit action such as **Show on atlas** changes the view. The globe stops drawing behind the workspace. A running clock advances when you return, so pause first for comparisons at a specific time.

1. In **Rankings**, choose **Tracked orbits** or **Globe matches**. Pick a type or orbit. Switch between countries, companies, agencies, other organizations and raw catalog codes. Searching for a name keeps the original ranks. The last row below the list opens unmatched objects.
2. Select a group for its category totals and altitude versus inclination diagram. Move over a point or tap it for details. **Browse objects** lets you search the group by name, number or international designator. An object marked **Reveal** is outside the current filters. Selecting a globe match from an altitude preview applies those bounds.
3. **Directory** lists the whole source, including objects hidden by atlas filters. Search by name, NORAD ID or international designator. This also works in the demo and with local files.
4. In **Field guide**, use **Lessons** on small screens to reach the chapter list and search. Pick an orbit above the diagram to open its lesson and update the highlighted menu entry. The example orbit has its own clock. Choose **[Acronyms](study.md#study-acronyms)** for searchable definitions and flashcards.

## Return to a menu

- Use the back arrow in a panel header or press Esc to return one level. For example, open **Catalog**, choose an object and open **Ground view**. Go back once for the object details and again for your place in **Catalog**. While picking an observer location, Esc cancels the pick first.
- **Catalog** remembers your search, sort order, list position or page, and sheet height on return. If a search has no results, **Clear search** keeps your atlas filters. **Clear filters** keeps the search text.
- Use **×** to dismiss the whole stack. Opening **Catalog** again starts a fresh list.

## Choose orbits, objects and stations

- Open **Orbits** above the object count for the full list. Its totals cover the loaded orbits before filters and time limits. An object can count toward several types. **Learn about orbit types** opens the relevant lesson.
- On desktop, choose **LEO**, **MEO**, **GSO**, **GEO**, **Polar**, **SSO**, **HEO** or **All** directly. These shortcuts and **Filters → Orbit type** stay in sync. **All** removes the orbit restriction while keeping your other filters.
- Select a row in the **Legend** to hide or show that object type. On phones use **Filters → Object type**. Each row shows how many objects match before the type selection. The total above the legend reflects the visible types. Selecting a non-payload type clears any payload status filter.
- Use **Reset** beside the total to clear filters. If you were in LEO, the atlas stays in LEO. Other orbit selections reset to **All**.
- Choose **ISS** or **Tiangong** to inspect a space station. Matching stations stay available while you inspect an object. A check mark identifies the selected station. Switching stations keeps your Follow and Ground track settings and the height of the phone sheet. Select the checked station again to go back. The shortcuts respect filters and time limits. Both stations use simulated orbits in the demo.
- In the inspector, expand the orbit tags to see the matching evidence. Expand the next line to see the recorded source, the evidence behind any organization match and links back to rankings.

## Find a rocket, an inactive spacecraft or an unplaced record

- Open **Rankings → Rocket bodies → View rocket bodies on atlas**. The chart counts every tracked stage. The globe counts those with a valid model at your UTC. **Unplaced** opens the directory for additional records of the same type and status without usable orbits. Objects without elements cannot be filtered by orbit family. Choose **Earth** for low orbit, **GEO view** for the synchronous belt or **Fit all** to include distant apogees. These buttons change the camera framing and keep the filters in place.
- Use **Rankings → Payloads → Inactive** to isolate confirmed inactive satellites. Unknown includes both missing codes and explicit question marks. To explore mission dates independently, choose **Directory → Payload activity → End of contact**.
- Use **Rankings → Debris → Parents** to compare fragments. The icons distinguish spacecraft from stages. Choose a row and **Browse objects** to inspect the individual evidence. **Unknown parent** shows the records left out of the ranking.
- In the full public catalog, open **Directory** and select **Earth orbit**, **Tracked**, **Unplaced**, **Reentered**, **Other** or **All records**. Narrow the result by source, type or mission status. Expand a row for details. The arrow opens the inspector and clears globe filters only for records with orbital elements. A time-limited orbit can be inspected at its own epoch.
- Open the source label and choose **Check for updates** to look for a newer catalog. The hosted atlas offers the current public edition.
- On a local server, open **Saved editions** to compare the two latest local files. A newer epoch means the reference time advanced. It does not establish that the object maneuvered. Select an edition to pause at publication, or a changed object to inspect its orbit at epoch.
- With local editions available, choose **Check earlier editions** from an **Unplaced** record with a designator. If its identity matches a retained orbit, **View earlier orbit** opens that earlier file. Use **Latest** in the time strip to return to current data. The oldest file may have rotated out by your next visit.
- When atlas search finds no orbit in the full public catalog, press Enter to look for a directory record. Temporary numbers marked **Provisional** can be reassigned and cannot go on a persistent watchlist.

## Search, navigation and time

A shared link names an exact edition. If that edition is no longer available, the app opens a paused synthetic demo at the demo’s own time and explains the substitution. For current public data, open the source label and choose the public catalog. If a lookup in **Saved editions** fails, your existing view stays in place.

The header searches the loaded snapshot entirely in memory. Results rank exact NORAD IDs, exact international designators, curated aliases, names, then partial identifiers. Only loaded identities can match an alias. Search for **space stations** to find the ISS (25544) and China’s Tiangong (48274). **Zarya** finds the ISS, while **CSS** and [Tianhe](https://www.n2yo.com/satellite/?s=48274) find Tiangong. Other aliases include [Hubble](https://n2yo.com/satellite/?s=20580). Ties keep catalog order. A filtered result requires an explicit **Reveal** action before filters clear.

| Context | Action | Keyboard |
| --- | --- | --- |
| Workspace | Focus search | /, Ctrl+K or ⌘K |
| Search | Move and select | ↑, ↓, Enter |
| Workspace | Pause or resume | Space |
| Workspace | Reset view, show shortcuts | Home, ? |
| Focused globe | Rotate, zoom, select near center | Arrow keys, + or −, Enter |
| Time ruler or altitude chart | Seek one minute | Arrow keys |
| Time ruler or altitude chart | Seek one second | Shift + arrow |
| Time ruler or altitude chart | Seek ten minutes | Page Up or Page Down |
| Time ruler or altitude chart | Jump to the edge of the current window | Home or End |
| Time ruler | Adjust span between 15 min and 48 h | + or − |
| Search, time editor or side panel | Dismiss one level | Esc |

The clock button opens a UTC editor. The date picker may use your locale's notation. The chosen fields always represent UTC. Both charts use the same instant as the readout. A drag holds the window under the pointer. The altitude line uses actual sample times and the highlighted value comes from direct propagation. The thin blue marks on the ruler show modeled eclipse with at least half of the Sun obscured. The timeline uses selected path samples while refined shadow intervals are pending.

If a selected marker slips behind Earth or the edge of the view clips its ring, choose **Reveal object** in the inspector header. This recenters the object without enabling Follow or changing the simulation time.

On phones, tap the clock for the full ruler and step controls. Drag the sheet header or use **Expand sheet** and **Collapse sheet**. Scroll within the sheet for more details. In short landscape layouts the sheet docks on the right. Buttons and keyboard actions provide alternatives to dragging. Set reduced motion in Settings or in the operating system.

Run the scoped unit checks with **npm test -- tests/controls**. They exercise search ranking, UTC edge cases, coordinate mapping on both charts, eclipses, invalid samples and gesture thresholds.
