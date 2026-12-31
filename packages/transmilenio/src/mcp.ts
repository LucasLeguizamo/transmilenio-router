import { readFileSync } from "node:fs";
import { type CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Transmilenio } from "./contract.ts";
import { TripError } from "./errors.ts";
import { routeSummary, tripSummary } from "./summary.ts";
import { alertsText, arrivalsText, placesText, routeText, tripText, vehiclesText } from "./text-output.ts";

const MIME = "text/html;profile=mcp-app";
const TRIP_VIEW = "ui://transmilenio/trip.html";
const ARRIVALS_VIEW = "ui://transmilenio/arrivals.html";
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

// --- Views: the official MCP Apps SDK and our code in one self-contained HTML file each, no network access ---
// The SDK is bundled by the build, so running from src reads it from dist too.
const sdk = () => readFileSync(new URL(/* turbopackIgnore: true */ "../dist/ui/sdk.js", import.meta.url), "utf8");
const asset = (name: string) => readFileSync(new URL(/* turbopackIgnore: true */ `./ui/${name}`, import.meta.url), "utf8");
const view = (title: string, script: string) => `<!doctype html>
<html lang="es-CO"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
<title>${title}</title><style>${asset("view.css")}</style></head>
<body><main id="app" aria-live="polite"><p class="note">Cargando…</p></main><script>${sdk()}</script><script>${asset("bridge.js")}
${asset(script)}</script></body></html>`;

// --- Schemas ---
const query = (description: string) => z.string().trim().min(1).max(200).describe(description);
const Place = z.object({ id: z.string(), name: z.string(), detail: z.string(), kind: z.enum(["station", "stop", "poi", "neighborhood", "address", "point"]), lat: z.number(), lon: z.number() });
const Stop = z.object({ id: z.string(), name: z.string(), code: z.string().optional(), car: z.string().optional(), door: z.string().optional(), lat: z.number(), lon: z.number() });
const Realtime = z.object({ status: z.enum(["live", "stale", "unavailable"]), at: z.string().optional(), source: z.enum(["transmilenio", "croma"]).optional() });
const System = z.enum(["trunk", "feeder", "dual", "zonal", "cable"]);
const Basis = z.enum(["live", "scheduled"]);
const Arrival = z.object({ routeId: z.string(), route: z.string(), system: System, color: z.string(), headsign: z.string(), at: z.string(), min: z.number(), basis: Basis, delayMin: z.number().optional(), vehicleId: z.string().optional() });
const StopRoute = z.object({ routeId: z.string(), route: z.string(), system: System, color: z.string(), headsign: z.string() });
const Alert = z.object({ id: z.string(), title: z.string(), text: z.string(), routes: z.array(z.string()), stopIds: z.array(z.string()), effect: z.string().optional(), until: z.string().optional() });
const Vehicle = z.object({
	id: z.string(), routeId: z.string(), route: z.string(), system: System, color: z.string(), headsign: z.string().optional(), lat: z.number(), lon: z.number(),
	bearing: z.number().optional(), speedKmh: z.number().optional(), at: z.string(), nextStopId: z.string().optional(),
});
const Walk = z.object({ type: z.literal("walk"), from: z.string(), to: z.string(), min: z.number(), meters: z.number(), transfer: z.boolean().optional() });
const Ride = z.object({
	type: z.literal("ride"), routeId: z.string(), route: z.string(), routeName: z.string(), system: System, color: z.string(), headsign: z.string(), board: Stop, alight: Stop,
	departs: z.string(), arrives: z.string(), basis: Basis, min: z.number(), waitMin: z.number(), stopCount: z.number(), live: z.array(Arrival).optional(), alerts: z.array(Alert).optional(),
});
const Option = z.object({
	id: z.string(), label: z.enum(["recommended", "fastest", "fewest_transfers", "least_walking", "alternative"]), recommended: z.boolean(), date: z.string().optional(), departs: z.string(), arrives: z.string(), basis: Basis,
	durationMin: z.number(), transfers: z.number(), walkMin: z.number(), waitMin: z.number(), legs: z.array(z.discriminatedUnion("type", [Walk, Ride])),
});
const Trip = z.object({
	origin: Place, destination: Place, originAlternatives: z.array(Place), destinationAlternatives: z.array(Place), date: z.string(), time: z.string(), options: z.array(Option),
	notices: z.array(z.string()), realtime: Realtime, feed: z.string(), attribution: z.array(z.string()),
});

const reply = (text: string, structuredContent: Record<string, unknown>, meta?: Record<string, unknown>): CallToolResult => ({ content: [{ type: "text", text }], structuredContent, ...(meta ? { _meta: meta } : {}) });

/** What the rider can fix goes back to the model. Anything else is logged, not leaked. */
async function guard(run: () => Promise<CallToolResult>): Promise<CallToolResult> {
	try {
		return await run();
	} catch (error) {
		const known = error instanceof TripError;
		if (!known) console.error("[transmilenio]", error);
		return { isError: true, content: [{ type: "text", text: known ? `[${error.code}] ${error.message}` : "[internal_error] Algo falló de nuestro lado. Intenta de nuevo en un momento." }] };
	}
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const ui = (resourceUri: string) => ({ ui: { resourceUri }, "ui/resourceUri": resourceUri });

/** The MCP server over any Transmilenio engine. Stateless: safe to build one per request. */
export function createMcpServer(tm: Transmilenio): McpServer {
	const server = new McpServer(
		{ name: "transmilenio", title: "TransMilenio and SITP", version, websiteUrl: "https://github.com/LucasLeguizamo/transmilenio-router" },
		{
			instructions:
				"Public transport in Bogotá: TransMilenio, SITP and TransMiCable, with live buses. For \"how do I get from A to B\" call plan_trip directly with what the user said. " +
				"When a result has originAlternatives or destinationAlternatives and the user's words do not settle which one it is, ask before giving directions: a wrong place gives a wrong trip. " +
				"Times with basis: live come from the position of the bus; times with basis: scheduled come from the timetable. Say which one you give. Reuse the selected place ids when refining a trip, and keep the original date and time unless the user changes them. Answer in the user's language. Unofficial project; data by TransMilenio S.A. and OpenStreetMap contributors.",
		},
	);

	server.registerTool("plan_trip", {
		title: "Plan a trip",
		description: "Plans a public transport trip in Bogotá between two places: which TransMilenio or SITP buses to take, where to board (car and door), transfers, walking and the next live buses. Use it for any \"how do I get to\" question in Bogotá. Accepts neighborhoods, stations, malls, landmarks, addresses (\"Calle 76 con Carrera 20\"), \"lat,lon\" or a place id.",
		inputSchema: z.object({
			origin: query("Where the trip starts, as the user said it, or a place id"),
			destination: query("Where the trip ends, as the user said it, or a place id"),
			date: z.string().max(10).optional().describe("YYYY-MM-DD in Bogotá. Default: today"),
			time: z.string().max(5).optional().describe("Departure time, HH:MM in 24 hours, Bogotá. Default: now"),
			maxTransfers: z.number().int().min(0).max(3).optional().describe("Default 3"),
			live: z.boolean().optional().describe("Set false for schedules only; default is live for nearby departure times"),
			trunkOnly: z.boolean().optional().describe("Only TransMilenio stations, no street buses"),
		}),
		outputSchema: Trip,
		annotations: READ_ONLY,
		_meta: ui(TRIP_VIEW),
	}, (args) => guard(async () => {
		const plan = await tm.planTrip(args);
		const routes = new Set(plan.options.flatMap((o) => o.legs.flatMap((l) => (l.type === "ride" ? [l.routeId] : []))));
		const buses = plan.realtime.status === "live" && routes.size ? (await tm.vehicles()).vehicles.filter((v) => routes.has(v.routeId)) : [];
		return reply(tripText(plan), tripSummary(plan), { "transmilenio/plan": plan, "transmilenio/buses": buses });
	}));

	server.registerTool("search_places", {
		title: "Search places",
		description: "Finds places in Bogotá by name or address: neighborhoods, stations, stops, malls, hospitals, universities, parks. Use it to settle an ambiguous place; plan_trip already searches on its own.",
		inputSchema: z.object({ query: query("Name or address, in Spanish"), limit: z.number().int().min(1).max(20).optional().describe("Default 8") }),
		outputSchema: z.object({ places: z.array(Place) }),
		annotations: READ_ONLY,
	}, (args) => guard(async () => {
		const places = await tm.searchPlaces(args.query, args.limit);
		return reply(placesText(args.query, places), { places });
	}));

	server.registerTool("stop_arrivals", {
		title: "Next buses",
		description: "Next buses at a TransMilenio station or SITP stop in the next 90 minutes. Each one says if it is live or scheduled. Also lists every route that stops there. Check alternatives if the stop name is ambiguous.",
		inputSchema: z.object({
			stop: query("Station or stop name, stop code (\"002A00\") or place id"),
			route: z.string().trim().min(1).max(40).optional().describe("Only this route, e.g. \"B16\""),
			limit: z.number().int().min(1).max(50).optional().describe("Default 10"),
		}),
		outputSchema: z.object({ stop: Stop, arrivals: z.array(Arrival), routes: z.array(StopRoute), realtime: Realtime, alternatives: z.array(Place), notice: z.string().optional() }),
		annotations: READ_ONLY,
		_meta: ui(ARRIVALS_VIEW),
	}, ({ stop, ...options }) => guard(async () => {
		const result = await tm.arrivals(stop, options);
		return reply(arrivalsText(result), result);
	}));

	server.registerTool("live_buses", {
		title: "Live buses",
		description: "Current position of the buses of a route, or of all buses around a point in Bogotá.",
		inputSchema: z.object({
			route: z.string().trim().min(1).max(40).optional().describe("Route code, e.g. \"B16\""),
			near: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), radiusM: z.number().min(50).max(5000).default(800) }).optional().describe("Buses around a point"),
			limit: z.number().int().min(1).max(100).optional().describe("Default 30"),
		}),
		outputSchema: z.object({ vehicles: z.array(Vehicle), total: z.number(), realtime: Realtime }),
		annotations: READ_ONLY,
	}, ({ limit = 30, route, near }) => guard(async () => {
		if (!route && !near) throw new TripError("invalid_input", "Dime una ruta (por ejemplo B16) o un punto para buscar buses cerca.");
		const { vehicles: all, realtime } = await tm.vehicles({ route, near });
		const vehicles = all.slice(0, limit);
		return reply(vehiclesText(vehicles, realtime, all.length), { vehicles, total: all.length, realtime });
	}));

	server.registerTool("service_alerts", {
		title: "Service alerts",
		description: "Detours and service alerts in force now for TransMilenio and SITP, optionally for one route or stop.",
		inputSchema: z.object({ route: z.string().trim().min(1).max(40).optional().describe("Route code"), stop: z.string().trim().min(1).max(200).optional().describe("Station or stop") }),
		outputSchema: z.object({ alerts: z.array(Alert), realtime: Realtime }),
		annotations: READ_ONLY,
	}, (args) => guard(async () => {
		const { alerts, realtime } = await tm.alerts(args);
		return reply(alertsText(alerts, realtime), { alerts, realtime });
	}));

	server.registerTool("route_info", {
		title: "Route information",
		description: "Lists the representative directions and ordered stops of a TransMilenio or SITP route, including terminal destinations. Use for questions about typical stops and terminals. Variants may serve additional stops; use stop_arrivals for current service at a stop or plan_trip for a journey at a specific time. This is scheduled route information.",
		inputSchema: z.object({ route: z.string().trim().min(1).max(40).describe("Route code, e.g. B16") }),
		outputSchema: z.object({ routeId: z.string(), route: z.string(), name: z.string(), system: System, color: z.string(), directions: z.array(z.object({ routeId: z.string(), headsign: z.string(), stops: z.array(Stop) })) }),
		annotations: READ_ONLY,
	}, ({ route }) => guard(async () => {
		const result = routeSummary(await tm.route(route));
		return reply(routeText(result), result);
	}));

	for (const [name, uri, title, heading, script] of [["trip-view", TRIP_VIEW, "Trip", "Tu viaje", "trip.js"], ["arrivals-view", ARRIVALS_VIEW, "Next buses", "Próximos buses", "arrivals.js"]] as const) {
		const meta = { ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: true } };
		server.registerResource(name, uri, { title, mimeType: MIME, _meta: meta }, async () => ({ contents: [{ uri, mimeType: MIME, text: view(heading, script), _meta: meta }] }));
	}
	return server;
}
