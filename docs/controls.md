# APSE controls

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

On phones, tap the clock for the full ruler and step controls. Drag the sheet header or use **Expand sheet** and **Collapse sheet**. Scroll within the sheet for more details. In short landscape layouts the sheet docks on the right. Buttons and keyboard actions provide alternatives to dragging. Set reduced motion in Settings or in the operating system.

Run the scoped unit checks with **npm test -- tests/controls**. They exercise search ranking, UTC edge cases, coordinate mapping on both charts, eclipses, invalid samples and gesture thresholds.
