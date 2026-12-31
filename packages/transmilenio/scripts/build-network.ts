/**
 * Official GTFS zip -> compact schedule index (data/network.json) and route geometry (data/shapes.json).
 *
 * Usage: node scripts/build-network.ts [--gtfs file.zip] [--force]
 * Needs `unzip`. stop_times.txt is ~500 MB: it is streamed once and never written to disk.
 *
 * network.json:
 * - services: { id: { days: "1111100" (Mon..Sun), start, end, added: [YYYYMMDD], removed: [YYYYMMDD] } }
 * - routes:   [route_id, short_name, long_name, agency_id, route_type]
 * - stops:    [stop_id, name, lat, lon, parent index or -1, stop_code, location_type]
 * - patterns: { r: route index, s: stop indices, t: average seconds from the first stop,
 *               v: { service: departure seconds }, f?: congestion factor per departure hour,
 *               fq?: { service: [[start, end, headway]] }, h?: [[from position, code on the bus sign]] }
 * shapes.json: per pattern [encoded polyline, vertex index of each stop (delta encoded)]
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { encodePolyline, metersBetween, simplify } from "../src/geo.ts";
import type { NetworkFile, Pattern, Service } from "../src/network.ts";

const DATA = join(import.meta.dirname, "..", "data");
const BUCKET = "https://storage.googleapis.com/storage/v1/b/gtfs-estaticos/o?prefix=GTFS_";
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const TOLERANCE_M = 6;

type Row = (column: string) => string;

function splitCsv(line: string): string[] {
	if (!line.includes('"')) return line.split(",");
	const out: string[] = [];
	let cell = "";
	let quoted = false;
	for (let i = 0; i < line.length; i++) {
		const c = line[i];
		if (quoted) {
			if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; }
			else if (c === '"') quoted = false;
			else cell += c;
		} else if (c === '"') quoted = true;
		else if (c === ",") { out.push(cell); cell = ""; }
		else cell += c;
	}
	out.push(cell);
	return out;
}

/** Streams one table. `onRow` gets an accessor by column name. */
async function table(zip: string, file: string, onRow: (row: Row) => void, optional = false) {
	const child = spawn("unzip", ["-p", zip, file], { stdio: ["ignore", "pipe", "ignore"] });
	const exit = new Promise<number>((resolve) => child.on("close", (code) => resolve(code ?? 1)));
	child.stdout.setEncoding("utf8");
	let columns: Map<string, number> | undefined;
	let cells: string[] = [];
	const row: Row = (name) => (cells[columns?.get(name) ?? -1] ?? "").trim();
	const line = (text: string) => {
		if (!text.trim()) return;
		cells = splitCsv(text);
		if (columns) return onRow(row);
		columns = new Map(cells.map((c, i) => [c.replace(/^\uFEFF/, "").trim(), i]));
	};
	let tail = "";
	for await (const chunk of child.stdout) {
		const lines = (tail + chunk).split("\n");
		tail = lines.pop() ?? "";
		for (const text of lines) line(text);
	}
	line(tail);
	const code = await exit;
	if (code === 11 && optional) return;
	if (code !== 0 || !columns) throw new Error(`${file} is missing or broken in ${zip} (unzip exit ${code})`);
}

const seconds = (time: string) => {
	const m = /^(\d+):(\d\d):(\d\d)$/.exec(time);
	return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : NaN;
};

async function download(dir: string): Promise<string> {
	const now = new Date();
	let names: string[] = [];
	for (let back = 0; back < 2 && !names.length; back++) {
		const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7).replace("-", "");
		const res = await fetch(BUCKET + month);
		if (!res.ok) throw new Error(`HTTP ${res.status} listing the GTFS bucket`);
		names = ((await res.json()) as { items?: { name: string }[] }).items?.map((o) => o.name) ?? [];
	}
	const name = names.filter((n) => /^GTFS_\d{8}\.zip$/.test(n)).sort().at(-1);
	if (!name) throw new Error("No GTFS file in the bucket");
	console.log(`downloading ${name}`);
	const res = await fetch(`https://storage.googleapis.com/gtfs-estaticos/${name}`);
	if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${name}`);
	const path = join(dir, name);
	writeFileSync(path, Buffer.from(await res.arrayBuffer()));
	return path;
}

/** Growable column: stop_times has about 8 million rows. */
class Column {
	size = 0;
	data = new Int32Array(1 << 20);
	push(value: number) {
		if (this.size === this.data.length) {
			const bigger = new Int32Array(this.size * 2);
			bigger.set(this.data);
			this.data = bigger;
		}
		this.data[this.size++] = value;
	}
}

async function build(zip: string) {
	const stopIndex = new Map<string, number>();
	const stops: { id: string; name: string; lat: number; lon: number; parent: string; code: string; type: number }[] = [];
	await table(zip, "stops.txt", (r) => {
		stopIndex.set(r("stop_id"), stops.length);
		stops.push({ id: r("stop_id"), name: r("stop_name").replace(/\s+/g, " "), lat: +r("stop_lat"), lon: +r("stop_lon"), parent: r("parent_station"), code: r("stop_code"), type: +(r("location_type") || 0) });
	});

	const routeIndex = new Map<string, number>();
	const routes: NetworkFile["routes"] = [];
	await table(zip, "routes.txt", (r) => {
		routeIndex.set(r("route_id"), routes.length);
		routes.push([r("route_id"), r("route_short_name"), r("route_long_name").replace(/\s+/g, " "), r("agency_id"), +(r("route_type") || 3)]);
	});

	const services: Record<string, Service> = {};
	const service = (id: string) => (services[id] ??= { days: "0000000", start: "", end: "", added: [], removed: [] });
	await table(zip, "calendar.txt", (r) => {
		Object.assign(service(r("service_id")), { days: WEEKDAYS.map((d) => r(d) || "0").join(""), start: r("start_date"), end: r("end_date") });
	});
	await table(zip, "calendar_dates.txt", (r) => {
		const s = service(r("service_id"));
		(r("exception_type") === "1" ? s.added : s.removed).push(r("date"));
	}, true);

	const tripIndex = new Map<string, number>();
	const trips: { route: number; service: string; shape: string }[] = [];
	await table(zip, "trips.txt", (r) => {
		const route = routeIndex.get(r("route_id"));
		if (route === undefined) return;
		tripIndex.set(r("trip_id"), trips.length);
		trips.push({ route, service: r("service_id"), shape: r("shape_id") });
	});

	const frequencies = new Map<number, number[][]>();
	await table(zip, "frequencies.txt", (r) => {
		const trip = tripIndex.get(r("trip_id"));
		if (trip === undefined) return;
		const list = frequencies.get(trip) ?? [];
		list.push([seconds(r("start_time")), seconds(r("end_time")), +r("headway_secs")]);
		frequencies.set(trip, list);
	}, true);

	let feed = { version: "", start: "", end: "" };
	await table(zip, "feed_info.txt", (r) => {
		feed = { version: r("feed_version"), start: r("feed_start_date"), end: r("feed_end_date") };
	}, true);

	const shapes = new Map<string, [seq: number, lon: number, lat: number][]>();
	await table(zip, "shapes.txt", (r) => {
		const id = r("shape_id");
		const list = shapes.get(id) ?? [];
		list.push([+r("shape_pt_sequence"), +r("shape_pt_lon"), +r("shape_pt_lat")]);
		shapes.set(id, list);
	}, true);

	// stop_times is not grouped by trip: read once, then counting sort.
	const [rowTrip, rowSeq, rowStop, rowTime, rowSign] = [new Column(), new Column(), new Column(), new Column(), new Column()];
	const signs: string[] = [];
	const signIndex = new Map<string, number>();
	await table(zip, "stop_times.txt", (r) => {
		const trip = tripIndex.get(r("trip_id"));
		const stop = stopIndex.get(r("stop_id"));
		if (trip === undefined || stop === undefined) return;
		rowTrip.push(trip);
		rowSeq.push(+r("stop_sequence"));
		rowStop.push(stop);
		const time = seconds(r("departure_time") || r("arrival_time"));
		rowTime.push(Number.isNaN(time) ? -1 : time);
		const sign = r("stop_headsign");
		if (!signIndex.has(sign)) signIndex.set(sign, signs.push(sign) - 1);
		rowSign.push(signIndex.get(sign)!);
	});
	const offset = new Int32Array(trips.length + 1);
	for (let i = 0; i < rowTrip.size; i++) offset[rowTrip.data[i] + 1]++;
	for (let i = 1; i <= trips.length; i++) offset[i] += offset[i - 1];
	const cursor = offset.slice();
	const rows = new Int32Array(rowTrip.size);
	for (let i = 0; i < rowTrip.size; i++) rows[cursor[rowTrip.data[i]]++] = i;

	// Pattern: trips of one route that visit the same stops in the same order.
	type Group = { r: number; s: number[]; sum: Float64Array; n: number; shape: string; signs: string[]; trips: [start: number, duration: number, service: string][]; fq: Record<string, number[][]> };
	const groups = new Map<string, Group>();
	for (let trip = 0; trip < trips.length; trip++) {
		const order = Array.from(rows.subarray(offset[trip], offset[trip + 1])).sort((a, b) => rowSeq.data[a] - rowSeq.data[b]);
		if (order.length < 2) continue;
		const time = order.map((k) => rowTime.data[k]);
		if (time[0] < 0 || time.at(-1)! < 0) continue;
		for (let i = 1; i < time.length; i++) {
			if (time[i] >= 0) continue; // untimed stops: linear interpolation
			let next = i;
			while (time[next] < 0) next++;
			const from = time[i - 1];
			for (let k = i; k < next; k++) time[k] = from + ((time[next] - from) * (k - i + 1)) / (next - i + 1);
		}
		const sequence = order.map((k) => rowStop.data[k]);
		const key = `${trips[trip].route}:${sequence.join(".")}`;
		let g = groups.get(key);
		if (!g) {
			g = { r: trips[trip].route, s: sequence, sum: new Float64Array(sequence.length), n: 0, shape: trips[trip].shape, signs: order.map((k) => signs[rowSign.data[k]]), trips: [], fq: {} };
			groups.set(key, g);
		}
		for (let i = 0; i < time.length; i++) g.sum[i] += time[i] - time[0];
		g.n++;
		const fq = frequencies.get(trip);
		if (fq) (g.fq[trips[trip].service] ??= []).push(...fq);
		else g.trips.push([time[0], time.at(-1)! - time[0], trips[trip].service]);
	}

	// Keep only stops in use and their stations.
	const used = new Set<number>();
	for (const g of groups.values()) for (const s of g.s) used.add(s);
	for (const s of [...used]) {
		const parent = stopIndex.get(stops[s].parent);
		if (parent !== undefined) used.add(parent);
	}
	const remap = new Map([...used].sort((a, b) => a - b).map((s, i) => [s, i]));

	const sorted = [...groups.values()].sort((a, b) => a.r - b.r || String(a.s).localeCompare(String(b.s)));
	const patterns = sorted.map((g): Pattern => {
		const t = Array.from(g.sum, (x) => Math.round(x / g.n));
		const v: Record<string, number[]> = {};
		const byHour: number[][] = Array.from({ length: 30 }, () => []);
		for (const [start, duration, id] of g.trips) {
			(v[id] ??= []).push(start);
			if (t.at(-1)! > 0) byHour[Math.floor(start / 3600)]?.push(duration / t.at(-1)!);
		}
		for (const id in v) v[id].sort((a, b) => a - b);
		const f = byHour.map((x) => (x.length ? +(x.reduce((a, b) => a + b, 0) / x.length).toFixed(2) : 1));
		return {
			r: g.r,
			s: g.s.map((s) => remap.get(s)!),
			t,
			v,
			...(f.some((x) => Math.abs(x - 1) > 0.03) ? { f } : {}),
			...(Object.keys(g.fq).length ? { fq: g.fq } : {}),
			...signChanges(routes[g.r][1], g.signs),
		};
	});
	const geometry = sorted.map((g) => {
		const points = (shapes.get(g.shape) ?? []).sort((a, b) => a[0] - b[0]).map(([, lon, lat]): [number, number] => [lon, lat]);
		return shapeWithAnchors(points, g.s.map((s) => [stops[s].lon, stops[s].lat]));
	});

	const network: NetworkFile = {
		publisher: "TransMilenio S.A.",
		license: "CC-BY-SA-4.0",
		source: basename(zip),
		generated: new Date().toISOString(),
		feed,
		totals: { stops: remap.size, routes: routes.length, patterns: patterns.length, trips: trips.length },
		services,
		routes,
		stops: [...remap.keys()].map((s) => {
			const x = stops[s];
			return [x.id, x.name, +x.lat.toFixed(6), +x.lon.toFixed(6), remap.get(stopIndex.get(x.parent) ?? -1) ?? -1, x.code, x.type];
		}),
		patterns,
	};
	return { network, geometry };
}

/**
 * The bus sign can differ from the route code: "CA124" shows C124 one way and A124 back.
 * Kept only when the number is the same: a few rows carry the code of another route.
 */
function signChanges(code: string, signs: string[]): { h?: [number, string][] } {
	const digits = (text: string) => text.replace(/\D/g, "");
	const h: [number, string][] = [];
	signs.forEach((sign, i) => {
		const shown = sign && digits(sign) === digits(code) ? sign : code;
		if (shown !== (h.at(-1)?.[1] ?? "")) h.push([i, shown]);
	});
	return h.length === 1 && h[0][1] === code ? {} : { h };
}

/** Simplifies a shape but keeps one vertex per stop, so a leg is a plain slice of vertices. */
function shapeWithAnchors(points: [number, number][], stops: [number, number][]): [string, number[]] {
	if (points.length < 2) return [encodePolyline(stops), stops.map((_, i) => (i ? 1 : 0))];
	// Vertices in order that minimize the total squared distance to the stops (dynamic programming).
	// The feed's shape_dist_traveled is constant for many stops, so it cannot be used.
	const n = points.length;
	let cost = new Float64Array(n);
	const back = stops.map((stop, i) => {
		const from = new Int32Array(n);
		const next = new Float64Array(n);
		let best = 0;
		for (let k = 0; k < n; k++) {
			if (cost[k] < cost[best]) best = k;
			from[k] = best;
			next[k] = metersBetween(points[k], stop) ** 2 + (i ? cost[best] : 0);
		}
		cost = next;
		return from;
	});
	const anchors: number[] = [];
	let at = cost.indexOf(Math.min(...cost));
	for (let i = stops.length - 1; i >= 0; i--) {
		anchors.unshift(at);
		at = back[i][at];
	}
	const out: [number, number][] = [points[anchors[0]]];
	const vertex = [0];
	for (let i = 1; i < anchors.length; i++) {
		out.push(...simplify(points.slice(anchors[i - 1], anchors[i] + 1), TOLERANCE_M).slice(1));
		vertex.push(out.length - 1);
	}
	return [encodePolyline(out), vertex.map((v, i) => v - (vertex[i - 1] ?? 0))];
}

/** One record per line: small diffs in git. */
function serialize(value: object): string {
	const parts = Object.entries(value).map(([k, v]) => (Array.isArray(v) ? `"${k}":[\n${v.map((x) => JSON.stringify(x)).join(",\n")}\n]` : `"${k}":${JSON.stringify(v)}`));
	return `{\n${parts.join(",\n")}\n}\n`;
}

const { values: args } = parseArgs({ options: { gtfs: { type: "string" }, force: { type: "boolean" } } });
const dir = mkdtempSync(join(tmpdir(), "transmilenio-gtfs-"));
try {
	const { network, geometry } = await build(args.gtfs ?? (await download(dir)));
	const path = join(DATA, "network.json");
	const previous = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as NetworkFile) : undefined;
	if (!args.force) {
		// A sharp drop is almost always a broken feed, not a real change.
		const floor = previous?.totals ?? { stops: 5000, routes: 600, patterns: 800, trips: 80000 };
		for (const k of ["stops", "routes", "patterns", "trips"] as const)
			if (network.totals[k] < floor[k] * 0.7) throw new Error(`${k} drops from ${floor[k]} to ${network.totals[k]}. Check the feed or use --force.`);
	}
	const comparable = (n: NetworkFile) => JSON.stringify({ ...n, source: "", generated: "" });
	if (previous && comparable(previous) === comparable(network)) console.log("network unchanged");
	else writeFileSync(path, serialize(network));
	writeFileSync(join(DATA, "shapes.json"), `[\n${geometry.map((g) => JSON.stringify(g)).join(",\n")}\n]\n`);
	console.log(network.source, network.totals);
} finally {
	rmSync(dir, { recursive: true, force: true });
}
