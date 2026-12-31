# transmilenio-router

**How do I get there by TransMilenio?** Trips on TransMilenio, SITP and TransMiCable (Bogotá, Colombia) with live buses, from the web, your terminal or your AI assistant. No API key.

[Español](README.es.md) · [MCP](docs/mcp.md) · [Command line](docs/cli.md) · [Engine](docs/engine.md) · [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/LucasLeguizamo/transmilenio-router/actions/workflows/ci.yml/badge.svg)](https://github.com/LucasLeguizamo/transmilenio-router/actions/workflows/ci.yml) [![MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)

![The web planner: a trip from San Felipe to the Santafé mall on route B11, with live buses on the map](docs/assets/web-trip-desktop-light.jpg)

> "Estoy en San Felipe y quiero llegar al centro comercial Santa Fe": walk 13 minutes to Héroes, take the B11 at car B, door 4 or 6, get off at Calle 187. The next one comes in 20 minutes.

## Use it

### In your AI assistant

```json
{ "mcpServers": { "transmilenio": { "command": "npx", "args": ["-y", "transmilenio", "mcp"] } } }
```

In Claude Code: `claude mcp add transmilenio -- npx -y transmilenio mcp`. Then ask how to get somewhere in Bogotá. Hosts with MCP Apps show the trip as an interactive view, and the others get clear text.

<img src="docs/assets/mcp-trip.jpg" width="480" alt="The trip view inside an assistant: three options, a map with live buses and the steps of the trip">

### In your terminal

```bash
npx transmilenio ruta "San Felipe" "Centro Comercial Santa Fe"
npx transmilenio llegadas "Avenida Chile" --ruta B16 --watch
```

<img src="docs/assets/cli.jpg" width="560" alt="Terminal output with the same trip and the next buses at Avenida Chile">

### On the web

```bash
git clone https://github.com/LucasLeguizamo/transmilenio-router
cd transmilenio-router && pnpm install && pnpm dev
```

Open http://localhost:3000. The same server has a [JSON API](http://localhost:3000/api/v1/openapi.json) and an MCP endpoint at `/api/mcp`.

### In your code

```ts
import { createTransmilenio } from "transmilenio";

const plan = await createTransmilenio().planTrip({ origin: "San Felipe", destination: "Centro Comercial Santa Fe" });
```

## Why you can trust an answer

- **It never invents data.** Live and scheduled times are always told apart. If the live feed is old or down, the answer says so and shows the timetable.
- **It asks when a place is ambiguous.** "Santa Fe" is a neighborhood downtown and a mall in the north. Every surface shows the other readings.
- **It keeps your trip private.** Places are searched locally and your trip is not stored or sent to a geocoder. On the web, the map loads its tiles from OpenFreeMap, which can see the area you look at.

## How it works

```mermaid
flowchart LR
  G[Official GTFS] --> E[packages/transmilenio]
  O[OpenStreetMap] --> E
  R[Live GTFS Realtime] --> E
  E --> C[CLI]
  E --> M[MCP server]
  E --> W[apps/web: site, API, hosted MCP]
```

One core does the work and every surface shows the same answer. [The engine page](docs/engine.md) explains the routing, how live arrivals are estimated, how accurate they are, and the limits.

## Data and licenses

| What | Source | License |
|---|---|---|
| Code | This repository | [MIT](LICENSE) |
| Schedules, stops, live buses | [TransMilenio S.A.](https://datosabiertos-transmilenio.hub.arcgis.com/) | CC-BY-SA-4.0 |
| Places and streets | [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | ODbL 1.0 |
| Map on the web | [OpenFreeMap](https://openfreemap.org), © OpenMapTiles, OpenStreetMap | See each source |
| Fonts on the web | Geist Sans, Geist Mono and Geist Pixel | OFL 1.1 |

[Croma](https://croma.run) is an optional paid fallback for live arrivals. Its data is not in this repository.

This is an independent project. It is not affiliated with TransMilenio S.A.
