import { readFileSync } from "node:fs";
import type { LonLat, StopRef, System } from "./contract.ts";
import { decodePolyline, metersBetween } from "./geo.ts";
import { canon } from "./text.ts";
import { serviceDay } from "./time.ts";

export interface Service {
	/** "1111100", Monday first. */
	days: string;
	start: string;
	end: string;
	added: string[];
	removed: string[];
}

export interface Pattern {
	/** Route index. */
	r: number;
	/** Stop indices. */
	s: number[];
	/** Average seconds from the first stop. */
	t: number[];
	/** Departures per service, seconds of the day (can pass 24 h). */
	v: Record<string, number[]>;
	/** Seconds from the first stop to the last of each departure in `v`: the same trip takes longer at rush hour. */
	d: Record<string, number[]>;
	/** Headway service: [start, end, headway] per service. */
	fq?: Record<string, number[][]>;
	/** [from position, code on the bus sign], when it is not the route code. */
	h?: [number, string][];
}

type StopRow = [id: string, name: string, lat: number, lon: number, parent: number, code: string, type: number];
type RouteRow = [id: string, code: string, name: string, agency: string, type: number];

/** Shape of data/network.json, written by scripts/build-network.ts. */
export interface NetworkFile {
	publisher: string;
	license: string;
	source: string;
	generated: string;
	feed: { version: string; start: string; end: string };
	totals: { stops: number; routes: number; patterns: number; trips: number };
	services: Record<string, Service>;
	routes: RouteRow[];
	stops: StopRow[];
	patterns: Pattern[];
}

export interface Stop {
	id: string;
	/** Rider-facing name, without the station sponsor. */
	name: string;
	fullName: string;
	lat: number;
	lon: number;
	/** Index of the station this platform belongs to, or -1. */
	parent: number;
	code?: string;
	isStation: boolean;
	car?: string;
	door?: string;
	/** [pattern, position] of every bus that stops here. */
	at: [pattern: number, position: number][];
}

export interface Route {
	id: string;
	/** What riders read on the bus. A route that changes its sign has both: "A124-C124". */
	code: string;
	/** Every code that finds this route. */
	codes: string[];
	name: string;
	system: System;
	color: string;
	patterns: number[];
}

export interface Neighbor {
	stop: number;
	/** Seconds, street crossing or platform change included. */
	seconds: number;
	meters: number;
}

export const WALK_MPS = 1.2;
/** Streets are not straight lines. */
export const DETOUR = 1.25;
const TRANSFER_RADIUS_M = 400;
const PLATFORM_CHANGE_S = 120;
const STREET_CROSSING_S = 90;
const CELL = 0.004;

export const walkSeconds = (meters: number) => Math.round((meters * DETOUR) / WALK_MPS);

const SYSTEMS: Record<string, System> = { 1: "trunk", 2: "feeder", 3: "zonal", 4: "zonal", 5: "zonal", 6: "dual", 7: "cable" };
/** Signage colors. The feed only has raw red, green and blue per agency. */
const SYSTEM_COLORS: Record<System, string> = { trunk: "#d6001c", feeder: "#00843d", dual: "#7a5c00", zonal: "#0057b8", cable: "#c8102e" };
/** Trunk codes start with the letter of the zone they go to, and each zone has a color on signs and maps. */
const ZONE_COLORS: Record<string, string> = { A: "#1d3f94", B: "#6cb33f", C: "#ffc20e", D: "#7b3f98", E: "#8a5a2b", F: "#e4002b", G: "#00a3e0", H: "#f58220", J: "#ec6ea5", K: "#c9a876", L: "#00a59b", M: "#a3195b" };

const isLayover = (name: string) => /regulaci/i.test(name);

/** "Portal Sur - JFK Coop. Financiera" -> "Portal Sur", only when the platforms confirm the rest is a sponsor. */
function stationName(name: string, platform: string | undefined): string {
	if (!platform) return name;
	const own = canon(platform.replace(/\s[A-Z]\s*-.*$/, "").replace(/\s(T-?\d.*|Alim.*|Plat.*)$/i, ""));
	if (!own) return name;
	const [first] = name.split(/ [-–] /);
	if (first !== name && (canon(first) === own || canon(first).endsWith(` ${own}`))) return first;
	const words = name.split(" ");
	const count = own.split(" ").length;
	return count < words.length && canon(words.slice(0, count).join(" ")) === own ? words.slice(0, count).join(" ") : name;
}

const file = (name: string) => readFileSync(new URL(/* turbopackIgnore: true */ `../data/${name}`, import.meta.url), "utf8");

export class Network {
	readonly stops: Stop[];
	readonly routes: Route[];
	readonly patterns: Pattern[];
	readonly services: Record<string, Service>;
	readonly feed: NetworkFile["feed"] & { source: string };
	readonly attribution: string;
	private stopIds: Map<string, number>;
	private routeIds: Map<string, number>;
	private grid = new Map<string, number[]>();
	private near = new Map<number, Neighbor[]>();
	private days = new Map<string, string[]>();
	private shapes?: [string, number[]][];

	constructor(data: NetworkFile) {
		this.patterns = data.patterns;
		this.services = data.services;
		this.feed = { ...data.feed, source: data.source };
		this.attribution = `Horarios y tiempo real: ${data.publisher} (${data.license})`;
		this.routes = data.routes.map(([id, code, name, agency]) => {
			const system = SYSTEMS[agency] ?? "zonal";
			return { id, code: system === "cable" ? "TransMiCable" : code, codes: [code], name: name.replace(/\s*\|\|\s*/g, " - "), system, color: (system === "trunk" && ZONE_COLORS[code[0]]) || SYSTEM_COLORS[system], patterns: [] };
		});
		this.stops = data.stops.map(([id, name, lat, lon, parent, code, type]) => {
			const door = /\s([A-Z])\s*-\s*(\d+(?:\s*ó\s*\d+)?)\.?$/.exec(name);
			return {
				id, name, fullName: name, lat, lon, parent, isStation: type === 1, at: [],
				...(code && code !== name ? { code: code.replace(/_TM$/, "") } : {}),
				...(parent >= 0 && door ? { car: door[1], door: door[2].replace(/\s+/g, " ") } : {}),
			};
		});
		data.patterns.forEach((p, i) => {
			const route = this.routes[p.r];
			route.patterns.push(i);
			for (const h of p.h ?? []) if (h[1] === route.code[0] + route.code) h[1] = route.code; // the feed has "EE25" for E25
			for (const [, sign] of p.h ?? []) if (!route.codes.includes(sign)) route.codes.push(sign);
			p.s.forEach((s, position) => { this.stops[s].at.push([i, position]); });
		});
		for (const r of this.routes) {
			const signs = r.codes.slice(1);
			if (signs.length && !signs.join("-").includes(r.code)) r.code = signs.join("-");
			r.codes = [...new Set([...r.codes, r.code])].map((c) => c.toUpperCase());
		}
		const platform = new Map<number, string>();
		for (const s of this.stops) if (s.parent >= 0 && !platform.has(s.parent) && !isLayover(s.fullName)) platform.set(s.parent, s.fullName);
		this.stops.forEach((s, i) => { if (s.isStation) s.name = stationName(s.fullName, platform.get(i)); });
		for (const s of this.stops) if (s.parent >= 0) s.name = this.stops[s.parent].name;
		this.stopIds = new Map(this.stops.map((s, i) => [s.id, i]));
		this.routeIds = new Map(this.routes.map((r, i) => [r.id, i]));
		this.stops.forEach((s, i) => {
			if (s.isStation || !s.at.length || isLayover(s.fullName)) return;
			const key = `${Math.floor(s.lat / CELL)},${Math.floor(s.lon / CELL)}`;
			const cell = this.grid.get(key);
			if (cell) cell.push(i);
			else this.grid.set(key, [i]);
		});
	}

	static load(): Network {
		return new Network(JSON.parse(file("network.json")) as NetworkFile);
	}

	/** Services that run on a date. */
	active(date: string): string[] {
		let list = this.days.get(date);
		if (!list) this.days.set(date, (list = serviceDay(this.services, date).active));
		return list;
	}

	stopIndex(id: string): number | undefined {
		return this.stopIds.get(id);
	}

	routeById(id: string): Route | undefined {
		const i = this.routeIds.get(id);
		return i === undefined ? undefined : this.routes[i];
	}

	/** Every route printed as `code` (each direction is its own route), or the one with that id. */
	findRoutes(query: string): Route[] {
		const q = query.trim().toUpperCase().replace(/\s+/g, "");
		const byId = this.routeById(query.trim());
		const byCode = this.routes.filter((r) => r.patterns.length && r.codes.includes(q));
		return byCode.length ? byCode : byId?.patterns.length ? [byId] : [];
	}

	/** Boardable stops around a point, closest first. */
	around(lat: number, lon: number, radiusM: number): { stop: number; meters: number }[] {
		const out: { stop: number; meters: number }[] = [];
		const reach = Math.ceil(radiusM / 440);
		const [cy, cx] = [Math.floor(lat / CELL), Math.floor(lon / CELL)];
		for (let y = cy - reach; y <= cy + reach; y++)
			for (let x = cx - reach; x <= cx + reach; x++)
				for (const stop of this.grid.get(`${y},${x}`) ?? []) {
					const meters = metersBetween([lon, lat], [this.stops[stop].lon, this.stops[stop].lat]);
					if (meters <= radiusM) out.push({ stop, meters });
				}
		return out.sort((a, b) => a.meters - b.meters);
	}

	neighbors(stop: number): Neighbor[] {
		let list = this.near.get(stop);
		if (!list) {
			const from = this.stops[stop];
			list = this.around(from.lat, from.lon, TRANSFER_RADIUS_M).filter((n) => n.stop !== stop).map((n) => {
				const walk = walkSeconds(n.meters);
				const same = from.parent >= 0 && from.parent === this.stops[n.stop].parent;
				return { stop: n.stop, meters: n.meters, seconds: same ? Math.max(PLATFORM_CHANGE_S, walk) : walk + STREET_CROSSING_S };
			});
			this.near.set(stop, list);
		}
		return list;
	}

	stopRef(stop: number): StopRef {
		const { id, name, code, car, door, lat, lon } = this.stops[stop];
		return { id, name, ...(code ? { code } : {}), ...(car ? { car, door } : {}), lat, lon };
	}

	/** Code on the bus sign at a position of the pattern. */
	sign(pattern: number, position: number): string {
		const p = this.patterns[pattern];
		return p.h?.findLast(([from]) => from <= position)?.[1] ?? this.routes[p.r].code;
	}

	/** Where the bus says it goes. A loop shows its far end until it turns back. */
	headsign(pattern: number, alightAt = 0): string {
		const { s } = this.patterns[pattern];
		const name = (i: number) => this.stops[s[i]].name;
		const middle = Math.floor((s.length - 1) / 2);
		return s.length > 2 && name(0) === name(s.length - 1) && alightAt <= middle ? name(middle) : name(s.length - 1);
	}

	/** Street geometry between two positions of a pattern. Loaded on first use. */
	geometry(pattern: number, from = 0, to = this.patterns[pattern].s.length - 1): LonLat[] {
		this.shapes ??= JSON.parse(file("shapes.json")) as [string, number[]][];
		const shape = this.shapes[pattern];
		const { s } = this.patterns[pattern];
		if (!shape) return s.slice(from, to + 1).map((i) => [this.stops[i].lon, this.stops[i].lat]);
		let vertex = 0;
		const anchors = shape[1].map((delta) => (vertex += delta));
		return decodePolyline(shape[0]).slice(anchors[from], anchors[to] + 1);
	}
}
