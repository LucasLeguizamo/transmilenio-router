# Engine

```mermaid
flowchart LR
  GTFS[Daily GTFS zip] -->|build-network.ts| Index[network.json + shapes.json]
  OSM[OpenStreetMap] -->|build-places.ts| Gazetteer[places.json + streets.json]
  Index --> Router[RAPTOR router]
  Gazetteer --> Places[Place search]
  Places --> Router
  RT[GTFS Realtime] --> Live[Bus tracking]
  Index --> Live
  Router --> API[createTransmilenio]
  Live --> API
```

## Data

| File | Size | Content |
|---|---|---|
| `network.json` | 3.2 MB | 8,327 stops, 1,045 routes and 1,299 patterns with the departures of 154,853 trips |
| `shapes.json` | 1.0 MB | Street geometry of each pattern, read on first use |
| `places.json` | 0.4 MB | 4,162 places and the limits of 20 localities |
| `streets.json` | 0.5 MB | 44,681 street corners, read on the first address |

Rebuild them with `pnpm --filter transmilenio data`. It downloads about 100 MB. [`update-data.yml`](../.github/workflows/update-data.yml) does it every Monday and opens a pull request; it fails if the feed is broken or 30% smaller.

A pattern is a sequence of stops. In the feed all trips of a pattern have the same running times, stretched by the traffic of the hour, so the index keeps one profile and the duration of each trip. That gives the published time back: across 984,758 stop times of 19,354 trips the largest difference was under 0.1 minutes. `build-network.ts` does not check this, so measure it again if the feed changes its format.

## Routing

RAPTOR over the timetable: each round allows one more bus. A rider can walk 1,200 m to a station and 500 m to a street stop, or 2,000 m when nothing is closer. The plan runs over all services and again over trunk services only. Options are ranked by time plus a cost for each transfer and each minute on foot, and options that lose on every count are dropped. Against an independent search (connection scan) on 149 random trips, the earliest arrival was the same in 148; the other was 0.6 minutes later because of the limit of four buses. A wait of more than 20 minutes between buses costs extra, and the plan looks for a later departure that arrives at the same time.

Holidays use the Sunday service of the feed. The feed lists them only some months ahead: for a later Colombian holiday the plan uses the service of the last listed one and says so. Before 4:00 the night trips of the day before still count. When service has ended, the plan offers the first trip of a later day and says so.

Trips the operator cancelled in the live feed are skipped. There were about 3,600 on 30 December 2026.

When the trip leaves within 90 minutes, the search runs over the buses on the street, so live data decides the times, the duration and the order of the options:

- Each bus in the feed joins the search as a trip of its pattern, from the next stop on, and replaces its trip in the timetable.
- On a route with buses in the feed, a trip that left more than 5 minutes ago and has no bus is dropped. On 30 December 2026 at 23:40 the feed had a bus for about 80% of the trips under way, and those without one almost never got it later. A route with no bus at all in the feed keeps its timetable.
- A bus can come early, so the trip leaves with 2 minutes to spare before a live bus.
- `basis` on each ride and option says `live` or `scheduled`. A trip can mix both.

## Live buses

The official feeds are cached for 15 seconds (positions) and 60 seconds (cancellations and alerts), and concurrent requests share one download.

- The feed's stop is the last one the bus served, not the next. Measured on 7,265 buses: 78% were past it, 17% at it, 0.5% before it.
- The feed's delay is almost always zero. The arrival estimate comes from the position of the bus and the running times of its pattern. Checked against where 2,979 buses were 9 minutes later: median error -0.3 min, and 90% between -6.0 and +5.4 min.
- A feed older than 3 minutes is `stale` and nothing in it is shown as live. A bus silent for 5 minutes is dropped.
- Every bus and every cancelled trip in two recordings matched the schedule index.
- `alerts()` returns only alerts in force. In a recording of 30 December 2026 all 47 alerts of the feed had already ended, so an empty answer is common.

[Croma](https://croma.run) is an optional paid fallback for arrivals and buses, used only while the official feed is down. Trip planning never uses it. Each call costs 10 credits; the limit is 30 paid calls a day per process. Equal questions share an answer for a minute, and when Croma has no live data either it is left alone for five minutes.

## Places

Names are compared without accents, with abbreviations expanded ("cc", "br", "cra") and one or two typos allowed. A word such as "centro comercial" or "barrio" favors that kind of place. Any other close reading is returned as an alternative.

An address resolves to its corner: "Cra 7 # 72-41" is Carrera 7 with Calle 72, plus 41 m along the block. OpenStreetMap lacks some corners, such as bridges between avenues and Avenida Caracas while the metro is built: those are placed between the nearest known crossings. The build drops corners far from their neighbors, because some streets of the south lack "Sur" on the map. Avenues whose number changes along the way, such as Avenida de las Américas, have their own crossings; where two avenues meet on a bridge, the build uses the point where their lines cross. "Sur" is offered as another reading, never as the only one.

## Limits

- Fares and card balance are not included.
- Walking distance is the straight line plus a margin, not a street route.
- A trip that starts before midnight does not see the next day's first departures. The feed has none before 2:30, so this only hides trips with hours of waiting.
