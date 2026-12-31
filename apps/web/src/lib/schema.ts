import { z } from "zod";
import { MAX_ROUTES, SOURCES } from "./map";

const place = z.string().trim().min(2).max(120);
const code = z.string().trim().min(1).max(40);
const flag = z.enum(["true", "false"]).transform((v) => v === "true");
const limit = (max: number, def: number) => z.coerce.number().int().min(1).max(max).default(def);
const date = z.iso.date();
const time = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

const bbox = z
	.string()
	.max(80)
	.transform((v) => v.split(",").map(Number))
	.refine(
		(v) => v.length === 4 && v.every(Number.isFinite) && v[0] < v[2] && v[1] < v[3] && v[2] - v[0] <= 0.5 && v[3] - v[1] <= 0.5,
		"Use west,south,east,north in degrees, at most 0.5 on each side",
	)
	.transform((v) => v as [number, number, number, number]);

const tripFields = {
	origin: place.describe("Place name, address, lat,lon or a place id from /places"),
	destination: place.describe("Place name, address, lat,lon or a place id from /places"),
	date: date.optional().describe("YYYY-MM-DD, Bogotá time. Default: today"),
	time: time.optional().describe("HH:MM, Bogotá time. Default: now"),
};

export const queries = {
	trips: z.object({ ...tripFields, live: flag.optional(), maxTransfers: z.coerce.number().int().min(0).max(3).optional(), trunkOnly: flag.optional() }),
	places: z.object({ q: place, limit: limit(10, 6) }),
	arrivals: z.object({ stop: place, route: code.optional(), limit: limit(30, 10) }),
	vehicles: z
		.object({
			routes: z.string().max(200).transform((v) => [...new Set(v.split(",").map((r) => r.trim()).filter(Boolean))]).pipe(z.array(code).min(1).max(6)).optional(),
			bbox: bbox.optional(),
			limit: limit(2000, 150),
		})
		.refine((v) => v.routes || v.bbox, "Send routes or bbox"),
	alerts: z.object({ route: code.optional(), stop: place.optional(), limit: limit(100, 30) }),
	map: z
		.object({
			layer: z.enum(SOURCES).optional(),
			routes: z.string().max(200).transform((v) => [...new Set(v.split(",").map((r) => r.trim()).filter(Boolean))]).pipe(z.array(code).min(1).max(MAX_ROUTES)).optional(),
		})
		.refine((v) => !v.layer !== !v.routes, "Send layer or routes"),
};

export const tripBody = z.object({ ...tripFields, live: z.boolean().optional(), maxTransfers: z.number().int().min(0).max(3).optional(), trunkOnly: z.boolean().optional() });

/** Query string of the home page. Anything malformed counts as absent: a shared link must never crash. */
const text = z.string().trim().max(120).catch("").default("");
const pageQuery = z.object({
	de: text,
	a: text,
	o: text,
	d: text,
	salida: z.enum(["ahora", "hora"]).catch("ahora").default("ahora"),
	fecha: date.optional().catch(undefined),
	hora: time.optional().catch(undefined),
});
export type PageQuery = z.infer<typeof pageQuery>;

export function parsePage(params: Record<string, string | string[] | undefined>): PageQuery {
	return pageQuery.parse(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])));
}

const describe: Record<keyof typeof queries, string> = {
	trips: "Plan a trip. Ambiguous places come back in originAlternatives and destinationAlternatives: show them.",
	places: "Search stations, stops, neighborhoods, landmarks and addresses.",
	arrivals: "Next buses at a stop. basis tells live from scheduled.",
	vehicles: "Buses on the street now, by route or by area.",
	alerts: "Service alerts in force.",
	map: "GeoJSON of a layer of the network, or of up to 10 routes with their stops.",
};

export function openApi(origin: string) {
	const error = { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
	const responses = {
		200: { description: "OK. The body follows the types in packages/transmilenio/src/contract.ts", content: { "application/json": { schema: { type: "object" } } } },
		400: error,
		404: error,
		503: error,
	};
	const paths = Object.fromEntries(
		Object.entries(queries).map(([name, schema]) => {
			const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as { properties: Record<string, { description?: string }>; required?: string[] };
			const parameters = Object.entries(json.properties).map(([key, { description, ...s }]) => ({
				name: key,
				in: "query",
				required: json.required?.includes(key) ?? false,
				...(description ? { description } : {}),
				schema: s,
			}));
			return [`/api/v1/${name}`, { get: { operationId: name, summary: describe[name as keyof typeof queries], parameters, responses } }];
		}),
	) as Record<string, Record<string, unknown>>;
	paths["/api/v1/trips"].post = {
		operationId: "tripsPrivate",
		summary: "Same as GET, with the places in the body so that a rider's location stays out of URLs and access logs.",
		requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(tripBody, { io: "input" }) } } },
		responses,
	};
	return {
		openapi: "3.1.0",
		info: {
			title: "transmilenio-router",
			version: "1",
			description: "Trips on TransMilenio and SITP (Bogotá) with live buses. Independent project, not official. Data: TransMilenio S.A. (CC-BY-SA-4.0) and OpenStreetMap (ODbL).",
		},
		servers: [{ url: origin }],
		paths,
		components: {
			schemas: {
				Error: {
					type: "object",
					required: ["error"],
					properties: { error: { type: "object", required: ["code", "message"], properties: { code: { enum: ["bad_request", "not_found", "unavailable"] }, message: { type: "string" } } } },
				},
			},
		},
	};
}
