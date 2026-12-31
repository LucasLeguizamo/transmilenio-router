import type { LonLat, System } from "transmilenio";

/** What the server sends, one download each. */
export const SOURCES = ["trunk", "feeder", "zonal", "cable", "stations", "stops"] as const;
export type MapSource = (typeof SOURCES)[number];

export type LayerId = "trunk" | "feeder" | "zonal" | "cable" | "portals" | "stations" | "stops" | "buses";
/** The switches of the map. `slug` goes in the address. */
export const LAYERS: { id: LayerId; slug: string; label: string; group: "Rutas" | "Paradas" | "En vivo"; source?: MapSource; systems?: System[]; on?: boolean }[] = [
	{ id: "trunk", slug: "transmilenio", label: "TransMilenio", group: "Rutas", source: "trunk", systems: ["trunk", "dual"], on: true },
	{ id: "zonal", slug: "sitp", label: "SITP", group: "Rutas", source: "zonal", systems: ["zonal"] },
	{ id: "feeder", slug: "alimentadores", label: "Alimentadores", group: "Rutas", source: "feeder", systems: ["feeder"] },
	{ id: "cable", slug: "cable", label: "TransMiCable", group: "Rutas", source: "cable", systems: ["cable"], on: true },
	{ id: "portals", slug: "portales", label: "Portales", group: "Paradas", source: "stations", on: true },
	{ id: "stations", slug: "estaciones", label: "Estaciones", group: "Paradas", source: "stations", on: true },
	{ id: "stops", slug: "paraderos", label: "Paraderos SITP", group: "Paradas", source: "stops" },
	{ id: "buses", slug: "buses", label: "Buses ahora", group: "En vivo" },
];
export const MAX_ROUTES = 10;

export interface Shape {
	type: "Feature";
	properties: { route: string; system: System; color: string; ink: string; headsign: string };
	geometry: { type: "LineString"; coordinates: LonLat[] };
}
export interface Point {
	type: "Feature";
	properties: { group: "portal" | "station" | "cable" | "stop" | "picked"; name: string; detail: string; href: string; area?: string; color?: string };
	geometry: { type: "Point"; coordinates: LonLat };
}
export interface Way {
	route: string;
	color: string;
	headsign: string;
	stops: number;
	google?: string;
}
export interface MapData {
	type: "FeatureCollection";
	features: (Shape | Point)[];
	ways?: Way[];
}

export interface MapView {
	on: LayerId[];
	routes: string[];
	area: string;
}

/** A shared link shows what its author saw. With routes and no layers, only those routes. */
export function parseMap(q: Record<string, string | string[] | undefined>, codes: string[], areas: string[]): MapView {
	const one = (k: string) => String((Array.isArray(q[k]) ? q[k][0] : q[k]) ?? "").slice(0, 300);
	const known = new Map(codes.map((c) => [c.toLowerCase(), c]));
	const routes = [...new Set(one("rutas").split(",").flatMap((c) => known.get(c.trim().toLowerCase()) ?? []))].slice(0, MAX_ROUTES);
	const slugs = one("capas").split(",");
	const on = LAYERS.filter((l) => (q.capas === undefined ? l.on && !routes.length : slugs.includes(l.slug))).map((l) => l.id);
	return { on, routes, area: areas.find((a) => a === one("localidad")) ?? "" };
}

export function mapHref({ on, routes, area }: MapView): string {
	const q = [
		routes.length && `rutas=${routes.map((r) => encodeURIComponent(r.toLowerCase())).join(",")}`,
		(on.length || !routes.length) && `capas=${LAYERS.filter((l) => on.includes(l.id)).map((l) => l.slug).join(",")}`,
		area && `localidad=${encodeURIComponent(area)}`,
	];
	return `/mapa?${q.filter(Boolean).join("&")}`;
}
