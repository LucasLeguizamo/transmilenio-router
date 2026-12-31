import { siteUrl } from "@/lib/site";

export async function GET() {
	const site = await siteUrl();
	const body = `# ¿Qué bus me sirve? (transmilenio-router)

> Trip planner for TransMilenio and SITP in Bogotá, Colombia, with live buses. Independent project, not official. No API key.

Ambiguous places return alternatives (originAlternatives, destinationAlternatives): show them, a wrong place gives a wrong trip.
Arrivals say basis "live" or "scheduled". Never present a scheduled time as live. realtime.status can be live, stale or unavailable.

## Use it
- [MCP server](${site}/api/mcp): Streamable HTTP
- [Trip as JSON](${site}/api/v1/trips?origin=San+Felipe&destination=Centro+Comercial+Santa+Fe): origin, destination, optional date (YYYY-MM-DD) and time (HH:MM)
- [OpenAPI](${site}/api/v1/openapi.json): trips, places, arrivals, vehicles, alerts
- [Trip as a page](${site}/?de=San+Felipe&a=Centro+Comercial+Santa+Fe): shareable link for a person; de is the origin, a is the destination

## Pages
- [Install guide](${site}/agentes): Claude, ChatGPT, Cursor, VS Code, terminal
- [Map](${site}/mapa?rutas=b11,291): every route and station with switches. rutas shows only those routes (up to 10)
- [Routes](${site}/rutas): every route. One route is /ruta/{code in lowercase}, for example ${site}/ruta/b11
- [Stations](${site}/estaciones): every station, with its routes and next buses
- [Sitemap](${site}/sitemap.xml): every station and route

## Data
Schedules and live buses: TransMilenio S.A. (CC-BY-SA-4.0). Places: OpenStreetMap contributors (ODbL).
`;
	return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
