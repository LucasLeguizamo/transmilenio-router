# Data

Generated files. Do not edit by hand: run `pnpm --filter transmilenio data`.

| File | Content | Source and license |
|---|---|---|
| `network.json` | Stops, routes, stop sequences, average running times and departures | [GTFS of TransMilenio S.A.](https://datosabiertos-transmilenio.hub.arcgis.com/), CC-BY-SA-4.0 |
| `shapes.json` | Simplified street geometry of each route | Same |
| `places.json` | Neighborhoods, malls, hospitals, universities, parks, landmarks and locality limits | [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0 |
| `streets.json` | Corners of the street grid | Same |

Changes made to the originals: stops, trips and places that are not used are removed, times are averaged per
route pattern and hour, and geometry is simplified. The databases keep the license of their source. The MIT
license of this repository covers the code only.

ODbL 1.0: https://opendatacommons.org/licenses/odbl/1-0/ · CC-BY-SA-4.0: https://creativecommons.org/licenses/by-sa/4.0/
