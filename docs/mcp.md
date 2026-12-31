# MCP server

Built on version 2 of the official TypeScript SDK. The same server runs over stdio (`npx -y transmilenio mcp`) and over Streamable HTTP (`/api/mcp` in `apps/web`).

## Tools

All are read-only and return `structuredContent` that matches their output schema, plus Spanish text that works without a UI.

| Tool | Input | View |
|---|---|---|
| `plan_trip` | `origin`, `destination`, `date?`, `time?`, `maxTransfers?`, `trunkOnly?`, `live?` | `ui://transmilenio/trip.html` |
| `search_places` | `query`, `limit?` | |
| `stop_arrivals` | `stop`, `route?`, `limit?` | `ui://transmilenio/arrivals.html` |
| `live_buses` | `route?` or `near?`, `limit?` | |
| `service_alerts` | `route?`, `stop?` | |
| `route_info` | `route` | |

**Ambiguous places.** `plan_trip` answers with its best reading and lists the others in `originAlternatives` and `destinationAlternatives`, each with an id to ask again. The server instructions tell the agent to ask the rider when the words do not settle it.

**Route variants.** `route_info` lists the representative directions. Variants may serve additional stops. Use `stop_arrivals` for current service at a specific stop or `plan_trip` for a journey at a specific time.

**Routes of a stop.** `stop_arrivals` also returns `routes`: every route that stops there, running now or not.

**Size.** `structuredContent` leaves out geometry and intermediate stops, so a trip costs the model about 7 KB. The full plan and the buses on its routes travel in `_meta`, which only the view reads.

**Errors.** Domain errors that the rider can fix come back as `isError` with a stable error code in brackets and a message in Spanish. The MCP SDK handles input schema errors. Unexpected engine errors are logged to stderr and answered with a generic message.

## Views

Each view is one HTML file with no external requests, following the [MCP Apps spec](https://modelcontextprotocol.io/extensions/apps/overview) `2026-01-26`. The source is in `packages/transmilenio/src/ui`.

- `sdk.js` is the official SDK, `@modelcontextprotocol/ext-apps`. It handles the whole protocol; do not write protocol messages by hand. The build bundles it into `dist/ui` with its licenses, so a view weighs about 240 KB (60 KB compressed). The example host in `apps/web` uses the same SDK.
- `bridge.js` connects the view to the host and holds the helpers that both views share.
- Live times expire: after three minutes the view stops saying "En vivo", hides the buses and shows clock times instead of minutes left. Chats stay open for days.
- When the rider changes the trip inside the view, the view gives the new one to the assistant with `ui/update-model-context`, if the host supports it.
- The server writes `_meta.ui` itself. The SDK helper for that would add its client package, about 9 MB, to every `npx`. A test compares the result with the SDK.
- `trip.js` and `arrivals.js` draw the two views. The map is an SVG of the real geometry, without tiles.
- Everything is built with DOM nodes and text, never with HTML strings, so text from the feeds cannot inject markup. A test enforces it. The CSP blocks all network access.

## Host it yourself

```ts
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createTransmilenio } from "transmilenio";
import { createMcpServer } from "transmilenio/mcp";

const tm = createTransmilenio(); // one per process: it caches the live feeds
const handler = createMcpHandler(() => createMcpServer(tm));
export default { fetch: (request: Request) => handler.fetch(request) };
```

The handler does not check `Origin` or `Host`. Behind a public URL that is fine, because every tool is public and read-only. On localhost add the checks of the SDK.
