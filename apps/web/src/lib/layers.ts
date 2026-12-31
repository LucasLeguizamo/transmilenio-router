import type { LonLat, StopRef } from "transmilenio";
import { tm } from "./core";
import { googleMapsRoute, routePaint, stopHref, stopId } from "./format";
import type { MapData, MapSource, Point, Shape } from "./map";

const point = (at: { lat: number; lon: number }, properties: Point["properties"]): Point => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: [at.lon, at.lat] } });
const stopPoint = (s: StopRef, group: Point["properties"]["group"], color?: string) => point(s, { group, name: s.name, detail: s.code && !s.car ? `Paradero ${s.code}` : "", href: stopHref(s), ...(color ? { color } : {}) });

async function route(code: string) {
	const r = await tm.route(code);
	const { bg, ink } = routePaint(r.color);
	const shapes = r.directions.map((d): Shape => ({ type: "Feature", properties: { route: r.route, system: r.system, color: bg, ink, headsign: d.headsign }, geometry: { type: "LineString", coordinates: d.geometry as LonLat[] } }));
	return { ...r, bg, shapes };
}

async function build(source: MapSource): Promise<MapData> {
	const { routes, stations } = await tm.network();
	const isCable = (id: string) => id.startsWith("stop:cable_");
	const stationPoints = (cable: boolean) =>
		stations
			.filter((s) => isCable(s.id) === cable)
			.map((s) => point(s, { group: cable ? "cable" : /^Portal /.test(s.name) ? "portal" : "station", name: s.name, detail: s.detail, area: s.detail.split(" · ")[1] ?? "", href: stopHref({ ...s, id: stopId(s.id) }) }));
	if (source === "stations") return { type: "FeatureCollection", features: stationPoints(false) };
	const all = await Promise.all(routes.filter((r) => source === "stops" || r.system === source || (source === "trunk" && r.system === "dual")).map((r) => route(r.route)));
	if (source === "stops") {
		const street = new Map(all.flatMap((r) => (r.system === "cable" ? [] : r.directions.flatMap((d) => d.stops.filter((s) => !s.car).map((s) => [s.id, s] as const)))));
		return { type: "FeatureCollection", features: [...street.values()].map((s) => stopPoint(s, "stop")) };
	}
	// Trunk routes go over the dual ones, which leave the busway.
	all.sort((a, b) => Number(a.system === "trunk") - Number(b.system === "trunk"));
	return { type: "FeatureCollection", features: [...all.flatMap((r) => r.shapes), ...(source === "cable" ? stationPoints(true) : [])] };
}

/** The timetable does not change while the process lives: each layer is built once. */
const built = new Map<MapSource, Promise<MapData>>();
export function mapLayer(source: MapSource): Promise<MapData> {
	const data = built.get(source) ?? build(source);
	built.set(source, data);
	data.catch(() => built.delete(source));
	return data;
}

/** Some routes with their stops, and a Google Maps link for each direction. */
export async function mapRoutes(codes: string[]): Promise<MapData> {
	const all = await Promise.all(codes.map(route));
	return {
		type: "FeatureCollection",
		features: all.flatMap((r) => [...r.shapes, ...r.directions.flatMap((d) => d.stops.map((s) => stopPoint(s, "picked", r.bg)))]),
		ways: all.flatMap((r) => r.directions.map((d) => ({ route: r.route, color: r.color, headsign: d.headsign, stops: d.stops.length, ...(r.system === "cable" ? {} : { google: googleMapsRoute(d.stops) }) }))),
	};
}
