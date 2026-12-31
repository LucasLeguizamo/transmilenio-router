# MCP server

Built on version 2 of the official TypeScript SDK. The same server runs over stdio (`npx -y transmilenio mcp`) and over Streamable HTTP (`/api/mcp` in `apps/web`).

## Tools

All are read-only and return `structuredContent` that matches their output schema, plus Spanish text that works without a UI.

| Tool | Input | View |
|---|---|---|
| `plan_trip` | `origin`, `destination`, `date?`, `time?`, `maxTransfers?`, `trunkOnly?` | `ui://transmilenio/trip.html` |
| `search_places` | `query`, `limit?` | |
| `stop_arrivals` | `stop`, `route?`, `limit?` | `ui://transmilenio/arrivals.html` |
| `live_buses` | `route?` or `near?`, `limit?` | |
| `service_alerts` | `route?`, `stop?` | |

**Ambiguous places.** `plan_trip` answers with its best reading and lists the others in `originAlternatives` and `destinationAlternatives`, each with an id to ask again. The server instructions tell the agent to ask the rider when the words do not settle it.

**Size.** `structuredContent` leaves out geometry and intermediate stops, so a trip costs the model about 7 KB. The full plan and the buses on its routes travel in `_meta`, which only the view reads.

**Errors.** What the rider can fix comes back as `isError` with a message in Spanish. Anything else is logged to stderr and answered with a generic message.

## Views

Each view is one HTML file with no external requests, following the [MCP Apps spec](https://modelcontextprotocol.io/extensions/apps/overview) `2026-01-26`. The source is in `packages/transmilenio/src/ui`.

- `bridge.js` is the client: handshake, theme, size changes, tool calls through the host and teardown. It is about 100 lines instead of the 265 KB SDK bundle.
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
