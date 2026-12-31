# LEO to GEO controls

## Move between the atlas, rankings and lessons

The header opens **Rankings** and **Field guide**. On narrow screens use the bar chart and book icons. **Back to atlas**, the close button or Esc returns to the view you left. An explicit action such as **Show on atlas** changes the view. The globe stops drawing behind the workspace. A running clock advances when you return, so pause first for comparisons at a specific time.

1. In **Rankings**, choose **Tracked orbits** or **Globe matches**. Pick a type or orbit. Switch between countries, companies, agencies, other organizations and raw catalog codes. Searching for a name keeps the original ranks. The last row below the list opens unmatched objects.
2. Select a group for its category totals and altitude versus inclination diagram. Move over a point or tap it for details. **Browse objects** lets you search the group by name, number or international designator. An object marked **Reveal** is outside the current filters. Selecting a globe match from an altitude preview applies those bounds.
3. Under **Filters**, choose an orbit type. This searches every loaded altitude. Inspect an object and expand the tags to see the matching evidence. Expand the next line to see its recorded source, the evidence behind any organization match and links back to rankings.
4. In **Field guide**, use **Lessons** on small screens to reach the chapter list and search. A saved lesson or quiz answer stays in this browser. The example orbit has its own clock. Changing it cannot move a tracked satellite. The suggestions beside or below a lesson use the active catalog.

## Find a rocket, an inactive spacecraft or an unplaced record

- Open **Rankings → Rocket bodies → View rocket bodies on atlas**. The chart counts every tracked stage. The globe counts those with a valid model at your UTC. **Unplaced** opens the directory for additional records of the same type and status without usable orbits. Objects without elements cannot be filtered by orbit family. Choose **Earth** for low orbit, **GEO** for the synchronous belt or **Fit all** to include distant apogees.
- Use **Rankings → Payloads → Inactive** to isolate confirmed inactive satellites. Unknown includes both missing codes and explicit question marks. To explore mission dates independently, choose **Directory → Payload activity → End of contact**.
- Use **Rankings → Debris → Parents** to compare fragments. The icons distinguish spacecraft from stages. Choose a row and **Browse objects** to inspect the individual evidence. **Unknown parent** shows the records left out of the ranking.
- In **Directory**, select **Earth orbit**, **Tracked**, **Unplaced**, **Reentered**, **Other** or **All records**. Narrow the result by source, type or mission status. Expand a row for details. The arrow opens the inspector and clears globe filters only for records with orbital elements. A time-limited orbit can be inspected at its own epoch.
- Open the source label, then **Saved editions**, to compare the two latest local files. A newer epoch means the reference time advanced. It does not establish that the object maneuvered. Select an edition to pause at publication, or a changed object to inspect its orbit at epoch.
- From an **Unplaced** record with a designator, choose **Check earlier editions**. If its identity matches a retained orbit, **View earlier orbit** opens that earlier file. Use **Latest** in the time strip to return to current data. The oldest file may have rotated out by your next visit.
- When atlas search finds no orbit, press Enter to look for a directory record. Temporary numbers marked **Provisional** can be reassigned and cannot go on a persistent watchlist.

## Search, navigation and time

A shared link names an exact edition. If that edition is no longer available, the app opens a paused synthetic demo at the demo’s own time and explains the substitution. For current public data, open the source label and choose the public catalog. If a lookup in **Saved editions** fails, your existing view stays in place.

The header searches the loaded snapshot entirely in memory. Results rank exact NORAD IDs, exact international designators, curated aliases, names, then partial identifiers. Only loaded identities can match an alias. The station's alias resolves to 25544. Additional aliases include [Hubble](https://n2yo.com/satellite/?s=20580) and [Tianhe](https://www.n2yo.com/satellite/?s=48274). Ties keep catalog order. A filtered result requires an explicit **Reveal** action before filters clear.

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
