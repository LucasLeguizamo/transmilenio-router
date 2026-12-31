# Web design

The rider is on the street, in the sun or at night, with one hand on a phone. The page answers one question: which bus, from where, and how long until it comes.

The visual language comes from Bogotá's bus signage. It does not use TransMilenio's logo and does not look official.

| Element | Where it comes from | Code |
|---|---|---|
| Blue form | The plate of a SITP stop | `.sign` |
| Route badge | The code painted on the bus | `Plate`, `routePaint` |
| Amber dots on black | The display on the front of the bus. **Only live times** | `.led` |
| Printed time with a clock and "según horario" | A timetable on the wall. Scheduled times | `.printed` |
| Vertical line, one color per route, dots for walking | The line map inside the bus | `.line` |
| Vagón and Puerta tags | Door numbers in a station | `Door` |

## Rules

- Live and scheduled times differ by typeface, shape and words, never only by color. Amber is reserved for live data.
- If a poll fails, live times disappear and the page says so. Old data is never shown as live.
- The route color comes from the core. `routePaint` picks white or dark text for a contrast of at least 4.5:1.
- The trip is complete without the map, without WebGL and without JavaScript.
- One family, Overpass (an open version of the typeface on road signs), plus Doto for the display. Both are self-hosted, OFL.
- Text for riders: short, tuteo, Colombian Spanish, no jargon.

## Privacy

"Usar mi ubicación" reads the position only on tap. That trip is planned with a `POST`, so the position never reaches the URL, the history, an access log or a shared link.
