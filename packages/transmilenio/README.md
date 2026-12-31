# transmilenio

Trip planner for TransMilenio, SITP and TransMiCable (Bogotá, Colombia) with live buses. One package: a command line tool, an MCP server with an interactive UI, and a TypeScript library. No API key.

Planea viajes en TransMilenio y SITP con buses en vivo, desde la terminal, desde tu asistente de IA o desde tu código.

```bash
npx transmilenio ruta "San Felipe" "Centro Comercial Santa Fe"
```

```
Br. San Felipe → Centro Comercial Santafé
Centro comercial · Calle 185 con Carrera 49, Suba
● En vivo, datos de las 21:07

▸ 1  Recomendada   39 min  21:07 a 21:46  17 min a pie  [B11]
  2  Camina menos  46 min  21:10 a 21:56  11 min a pie  [8]
  3  Otra opción   41 min  21:10 a 21:51  14 min a pie  [8] [B16]

 21:07  ○  Br. San Felipe
        ┊  Camina 13 min (942 m)
 21:20  ●  Héroes  vagón B, puerta 4 ó 6
        ┃  [B11] hacia Terminal
        ┃  En vivo: en 12 min, en 23 min, en 27 min
        ┃  6 paradas, 22 min
 21:42  ●  Calle 187  vagón A, puerta 3 ó 6
        ┊  Camina 4 min (287 m)
 21:46  ◉  Centro Comercial Santafé
```

Needs Node 22 or later.

## Command line

| Command | What it does |
|---|---|
| `transmilenio ruta "<origen>" "<destino>"` | Plans a trip |
| `transmilenio llegadas "<estación>" [--ruta B16] [--watch]` | Next buses at a station or stop |
| `transmilenio buses <ruta> [--watch]` | Where the buses of a route are |
| `transmilenio recorrido <ruta>` | Ordered stops and representative directions |
| `transmilenio alertas` | Service alerts in force |
| `transmilenio lugares "<texto>"` | Finds a place and its id |
| `transmilenio mcp` | MCP server over stdio |

Installed globally it is also `tm`. Data commands take `--json`. For agent and script use, `tm ruta "San Felipe" "Centro Comercial Santa Fe" --json --resumen` returns the compact MCP itinerary. Add `--sin-en-vivo` for schedules only. [All options](https://github.com/LucasLeguizamo/transmilenio-router/blob/main/docs/cli.md).

## MCP server

```json
{ "mcpServers": { "transmilenio": { "command": "npx", "args": ["-y", "transmilenio", "mcp"] } } }
```

Then ask: "Estoy en San Felipe y quiero llegar al centro comercial Santa Fe". Hosts with MCP Apps show the trip as an interactive view; the others get clear text. [Tools and views](https://github.com/LucasLeguizamo/transmilenio-router/blob/main/docs/mcp.md).

## Library

```ts
import { createTransmilenio } from "transmilenio";

const tm = createTransmilenio();
const plan = await tm.planTrip({ origin: "San Felipe", destination: "Centro Comercial Santa Fe" });
if (plan.destinationAlternatives.length) console.log("Did you mean", plan.destinationAlternatives);
```

Create one instance per process: it holds the schedule in memory and caches the live feeds. Errors a rider can fix are `TripError`, with a `code` and a message in Spanish. The types are the documentation: [`contract.ts`](https://github.com/LucasLeguizamo/transmilenio-router/blob/main/packages/transmilenio/src/contract.ts).

To serve MCP over HTTP, `import { createMcpServer } from "transmilenio/mcp"` and mount it with `createMcpHandler` of `@modelcontextprotocol/server`.

## Good to know

- The schedule ships inside the package. Update the package to update it.
- Live times are estimates from the position of each bus. Anything that is not live says so.
- Places are searched on your machine. The only network requests are downloads of the public TransMilenio feeds, with nothing about your trip in them.
- `CROMA_API_KEY` is optional. It turns on [Croma](https://croma.run), a paid source, for arrivals and buses while the official feed is down, with a limit of 30 calls a day. A call sends the stop or route you asked about.

## License

Code: MIT. Data in `data/`: schedules by TransMilenio S.A. under CC-BY-SA-4.0; places and streets © OpenStreetMap contributors under ODbL 1.0. See [`data/README.md`](data/README.md). Not an official TransMilenio product.
