# Web design

The rider is on the street, in the sun or at night, with one hand on a phone. The page answers one question: which bus, from where, and how long until it comes.

The visual language is [Geist](https://vercel.com/geist), Vercel's design system: neutral grays, thin borders and one typeface. Color belongs to the routes and to live data. The page does not use the logo of TransMilenio or Vercel and does not look official.

| Element | Where it comes from | Code |
|---|---|---|
| Black button, bordered inputs, 6 px controls and 12 px menus | Geist materials | `.go`, `.field`, `.options` |
| Route badge | The code painted on the bus | `Plate`, `routePaint` |
| Green badge in Geist Pixel | The display on the front of the bus. **Only live times** | `.led` |
| Printed time with a clock and "según horario" | A timetable on the wall. Scheduled times | `.printed` |
| Vertical line, one color per route, dots for walking | The line map inside the bus | `.line` |
| Vagón and Puerta tags | Door numbers in a station | `Door` |

## Rules

- Live and scheduled times differ by typeface, shape and words, never only by color. Green badges are reserved for live data.
- The times of a trip are a photo of the moment of the plan. After three minutes they stop saying "en vivo". The page never plans again on its own, because the rider may be on the way to that bus: a button does it.
- If a poll fails, live times disappear and the page says so. Old data is never shown as live.
- The route color comes from the core. `routePaint` picks white or dark text for a contrast of at least 4.5:1.
- The trip is complete without the map, without WebGL and without JavaScript.
- Geist Sans for text, Geist Mono for code and Geist Pixel for live times. Self-hosted, OFL.
- Colors are Geist tokens in `globals.css`: steps 100 to 300 for fills, 400 to 600 for borders, 900 and 1000 for text. Do not add other colors.
- Text for riders: short, tuteo, Colombian Spanish, no jargon.

## Map of the network

`/mapa` has a switch for each layer. The address always says what is on, so it can be shared: `capas` for the layers, `rutas` for up to 10 routes and `localidad` for one district.

- Each layer downloads when its switch is turned on. The routes of SITP are 500 KB compressed, so they start off.
- Stations are split by type and district, which are in the data. They are not split by trunk line: the codes of the stops do not say it reliably.
- Buses show only for the routes that are on, and only while the feed is live.
- A Google Maps link takes 9 points between the ends of a route. Google draws the streets in between, so the page says that it is approximate.

## Accessibility

- Suggestions use our own list (`PlaceField`, `RoutePicker`), not `<datalist>`: the browser draws that one out of place and in its own colors.
- When a button removes itself, move the focus. Say what changed in a `role="status"`.
- Routes share colors, so a picked route has its code on the line.
- Borders of fields and switches have 3:1 against the page (`--edge`).
- The map is not usable with a screen reader. Everything in it is also in `/rutas` and `/estaciones`.
- Check with axe in light and dark, at 1280 and 390 px, and that nothing overflows at 320 px.

## Privacy

"Usar mi ubicación" reads the position only on tap. That trip is planned with a `POST`, so the position never reaches the URL, the history, an access log or a shared link.
