# Object artwork

LEO to GEO uses the same [hardware classification](../src/scene/hardware.ts) for markers and interface illustrations. The catalog supplies orbit data and object categories. The images illustrate recognizable types of hardware. Their size, surface materials and orientation are illustrative. The marker center remains the computed position.

| Catalog evidence | Symbol and artwork |
| --- | --- |
| Payload with no more specific match | [Satellite with a dish and two solar wings](../src/scene/art/satellite.webp) |
| Payload with a numbered Starlink name | [Flat-panel satellite with a single solar wing](../src/scene/art/constellation.webp) |
| Payload with NORAD ID 25544 | [International Space Station](../src/scene/art/station.webp) |
| Payload with NORAD ID 20580 | [Hubble Space Telescope](../src/scene/art/telescope.webp) |
| Rocket body | [Spent stage with an exposed engine bell](../src/scene/art/rocket.webp) |
| Debris | [Torn fragment of hardware](../src/scene/art/debris.webp) |
| Unknown | [Hollow hexagon with a question mark in detailed views](../src/scene/art/unknown.svg) |

Only payloads receive a more specific spacecraft illustration. A fragment named after a mission keeps the fragment symbol. Dense views use [compact silhouettes](../src/scene/symbols.ts) that remain distinct when the color layer changes. The globe blends into detailed artwork with increasing screen space. The tilt of the satellite symbols on the globe hints at northbound or southbound motion. Pointing at or selecting an object brings up a larger illustration on both the globe and the map.

## Artwork source

The six original spacecraft and fragment illustrations were made for LEO to GEO with the built-in OpenAI image generation tool. The transparent atlas was split into individual 320 × 320 WebP assets. The unknown marker is a custom SVG. All artwork is bundled locally.

## Generation prompt

```text
Use case: scientific-educational. Create ONE production sprite atlas for a space tracking app. Transparent RGBA PNG, landscape 3:2 canvas, THREE COLUMNS by TWO ROWS grid of SIX individual hyper-realistic 3D space hardware cutouts. Every grid cell is square with NO visible grid. Each isolated object is centered in its own square, fully contained, no cropping or overlap, filling about 85% of that cell's width or height. Leave a clear empty gutter between cells. Keep all hardware completely opaque, including reflective panels. No floor, NO glow, no backdrop, no drop shadows. Hard space sunlight from upper left, bright white/silver highlights, cool earth bounce, subtle rim highlights, rich dark cobalt photovoltaic arrays with sharp silver grid lines, gold crinkled foil, tiny cables, brackets, rivets, immaculate mechanical detail. Crisp silhouettes still readable as small sprites on a black background. Almost orthographic three-quarter views.
Top row, left to right:
1. Classic working satellite, compact chunky gold thermal blanket box bus with a bright white communication dish facing viewer, TWO symmetric broad solar wings, one to left and one to right, on a shallow diagonal rising to right. 
2. Flat low Earth orbit internet satellite, one long single rectangular blue solar wing projecting up behind a wide thin silver flat panel bus at the bottom, like a deployed first generation Starlink. Broad wing viewed face on, slight diagonal.
3. The International Space Station, silvery truss, multiple paired rectangular gold and indigo solar arrays, complex white pressurized modules. Show whole station.
Bottom row, left to right:
4. Spent white cylindrical orbital upper stage tilted DIAGONALLY from lower left to upper right, black bands, exposed dark metallic engine bell at lower left, white tank, open shiny docking ring at upper right. No nose cone, fins, exhaust or flames.
5. One compact, highly irregular jagged fragment of broken space hardware, torn and twisted silver aluminum honeycomb sheet metal with crumpled gold foil edges and dangling wires. Strong asymmetric chunky silhouette. No separate shards.
6. A recognizable Hubble-style space telescope, long silver foil cylindrical tube, deep black open aperture and lid, twin short stubby blue solar arrays, pointed toward the upper right.
No labels, letters, badges, numbers, logos, flags or watermark. No planets, stars, or surrounding light. All six objects isolated against true transparency, equal spacing.
```
