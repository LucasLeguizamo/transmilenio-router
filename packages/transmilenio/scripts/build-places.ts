/**
 * OpenStreetMap -> local gazetteer (data/places.json) and street grid (data/streets.json).
 * Both files are ODbL: see data/README.md.
 *
 * Usage: node scripts/build-places.ts [--cache dir] [--force]
 * Three Overpass queries, run one after the other. With --cache the raw answers are reused.
 *
 * places.json: { localities: [name, encoded ring][], places: [id, name, category, detail, lat, lon, aliases?][] }
 * streets.json: { aliases: { name: key }, grid: { "c76": ["k7,k8", encoded points] } }. A row "@Avenida de las Américas" is an avenue whose number changes.
 *   Street key: "c" (calle, diagonal) or "k" (carrera, transversal) + number, letter, "bis", "S"ur or "E"ste.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { LonLat } from "../src/contract.ts";
import { decodePolyline, encodePolyline, metersBetween, pointInPolygon, simplify, toSegment } from "../src/geo.ts";
import { streetKey, streetName } from "../src/address.ts";
import type { Category, PlacesFile, StreetsFile } from "../src/places.ts";
import { canon } from "../src/text.ts";

const DATA = join(import.meta.dirname, "..", "data");
const OVERPASS = "https://overpass-api.de/api/interpreter";
const BOX = "[bbox:4.45,-74.25,4.84,-73.98]";

const QUERIES = {
	places: `[out:json][timeout:120]${BOX};(
nwr[place~"^(neighbourhood|suburb|quarter|locality|village|town)$"][name];
nwr[shop~"^(mall|department_store)$"][name];
nwr[amenity~"^(hospital|clinic|university|college|library|theatre|cinema|marketplace|bus_station|courthouse|townhall|arts_centre|events_venue|conference_centre|exhibition_centre|planetarium)$"][name];
nwr[aeroway~"^(aerodrome|terminal)$"][name];
nwr[tourism~"^(museum|attraction|gallery|zoo|theme_park|viewpoint)$"][name];
nwr[leisure~"^(stadium|sports_centre|water_park|park)$"][name];
nwr[historic=monument][name];nwr[amenity=place_of_worship][name][wikidata];nwr[office=government][name];
);out center tags;`,
	boundaries: `[out:json][timeout:90]${BOX};rel[boundary=administrative][admin_level~"^(7|8|9|10)$"][name];out geom;`,
	streets: `[out:json][timeout:170]${BOX};way[highway][highway!~"^(footway|steps|path|cycleway)$"][name~"^(Calle|Carrera|Avenida|Diagonal|Transversal|Autopista)",i];out tags geom qt;`,
};

interface Element {
	type: "node" | "way" | "relation";
	id: number;
	lat?: number;
	lon?: number;
	center?: { lat: number; lon: number };
	geometry?: { lat: number; lon: number }[];
	members?: { role: string; geometry?: { lat: number; lon: number }[] }[];
	tags: Record<string, string>;
}

const { values: args } = parseArgs({ options: { cache: { type: "string" }, force: { type: "boolean" } } });

async function overpass(name: keyof typeof QUERIES): Promise<Element[]> {
	const cached = args.cache && join(args.cache, `${name}.json`);
	if (cached && existsSync(cached)) return JSON.parse(readFileSync(cached, "utf8")).elements;
	console.log(`querying Overpass: ${name}`);
	const res = await fetch(OVERPASS, { method: "POST", headers: { "User-Agent": "transmilenio-router-build/1.0" }, body: new URLSearchParams({ data: QUERIES[name] }) });
	if (!res.ok) throw new Error(`Overpass answered HTTP ${res.status} for ${name}`);
	const text = await res.text();
	const { elements, remark } = JSON.parse(text) as { elements: Element[]; remark?: string };
	if (remark) throw new Error(`Overpass: ${remark}`);
	if (args.cache) {
		mkdirSync(args.cache, { recursive: true });
		writeFileSync(join(args.cache, `${name}.json`), text);
	}
	return elements;
}

/** Joins the outer ways of a boundary into its longest closed ring. */
function ring(el: Element): LonLat[] {
	const ways = (el.members ?? []).filter((m) => m.role === "outer" && m.geometry?.length).map((m) => m.geometry!.map((p): LonLat => [p.lon, p.lat]));
	const same = (a: LonLat, b: LonLat) => a[0] === b[0] && a[1] === b[1];
	let best: LonLat[] = [];
	while (ways.length) {
		const line = ways.pop()!;
		for (let joined = true; joined && !same(line[0], line.at(-1)!); ) {
			joined = false;
			for (let i = 0; i < ways.length; i++) {
				const way = same(ways[i].at(-1)!, line.at(-1)!) ? [...ways[i]].reverse() : ways[i];
				if (!same(way[0], line.at(-1)!)) continue;
				line.push(...way.slice(1));
				ways.splice(i, 1);
				joined = true;
				break;
			}
		}
		if (line.length > best.length) best = line;
	}
	return best;
}

const boundaries = await overpass("boundaries");
const localities = boundaries
	.filter((b) => b.tags.name.startsWith("Localidad ") || b.tags.name === "Soacha ciudad")
	.map((b) => ({ name: b.tags.name.replace(/^Localidad | ciudad$/g, "").replace("Santa Fé", "Santa Fe").replace("Bolivar", "Bolívar"), ring: ring(b) }));
const localityOf = (p: LonLat) => localities.find((l) => pointInPolygon(p, l.ring))?.name;

// --- Street grid: a node shared by a calle and a carrera is their corner ---
const streets = await overpass("streets");
const nodes = new Map<string, Set<string>>();
const aliases: Record<string, Record<string, number>> = {};
/** Every named avenue: how people write it, its own nodes, and the numbers it has along the way. */
const avenues = new Map<string, { label: string; nodes: Set<string>; keys: Set<string>; lines: LonLat[][] }>();
for (const way of streets) {
	const key = streetKey(way.tags.name);
	if (!key) continue;
	const [start] = way.geometry ?? [];
	if (start && (localityOf([start.lon, start.lat]) ?? "Soacha") !== "Soacha")
		for (const tag of ["alt_name", "official_name", "loc_name"])
			for (const alias of way.tags[tag]?.split(";") ?? []) {
				const name = canon(alias);
				if (!/^(avenida|autopista) [^\d]+$/.test(name)) continue;
				const votes = (aliases[name] ??= {});
				votes[key] = (votes[key] ?? 0) + 1;
				const avenue = avenues.get(name) ?? { label: alias.trim(), nodes: new Set<string>(), keys: new Set<string>(), lines: [] };
				avenue.lines.push((way.geometry ?? []).map((p): LonLat => [p.lon, p.lat]));
				for (const p of way.geometry ?? []) avenue.nodes.add(`${p.lon},${p.lat}`);
				avenue.keys.add(key);
				avenues.set(name, avenue);
			}
	for (const p of way.geometry ?? []) {
		const at = `${p.lon},${p.lat}`;
		const keys = nodes.get(at);
		if (keys) keys.add(key);
		else nodes.set(at, new Set([key]));
	}
}
const corners = new Map<string, Map<string, LonLat[]>>();
for (const [at, keys] of nodes) {
	if (keys.size < 2) continue;
	const point = at.split(",").map(Number) as LonLat;
	if ((localityOf(point) ?? "Soacha") === "Soacha") continue; // Soacha has its own numbering
	for (const c of keys)
		for (const k of keys)
			if (c[0] === "c" && k[0] === "k") {
				const row = corners.get(c) ?? new Map<string, LonLat[]>();
				row.set(k, [...(row.get(k) ?? []), point]);
				corners.set(c, row);
			}
}
// Some streets of the south lack "Sur" on the map, which puts "Calle 43" twenty kilometers away.
// A corner must be near the corners whose numbers are close to its own.
const side = (key: string) => /[SE]$/.exec(key)?.[0] ?? "";
const list = [...corners].flatMap(([c, row]) => [...row].map(([k, points]) => ({ c, k, cn: parseInt(c.slice(1), 10), kn: parseInt(k.slice(1), 10), side: side(c) + side(k), point: points[0] })));
const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
let dropped = 0;
for (const corner of list) {
	if (corner.side.includes("S")) continue; // named in full; Usme and Ciudad Bolívar do repeat numbers
	const near = list.filter((o) => o !== corner && o.side === corner.side && Math.abs(o.cn - corner.cn) <= 8 && Math.abs(o.kn - corner.kn) <= 8);
	if (near.length < 5 || metersBetween(corner.point, [median(near.map((o) => o.point[0])), median(near.map((o) => o.point[1]))]) <= 1800) continue;
	corners.get(corner.c)!.delete(corner.k);
	dropped++;
}
console.log(`${dropped} of ${list.length} corners dropped: far from their neighbors`);
const grid: StreetsFile["grid"] = {};
const cornerList: { point: LonLat; name: string }[] = [];
for (const [c, row] of [...corners].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))) {
	if (!row.size) continue;
	const names: string[] = [];
	const points: LonLat[] = [];
	for (const [k, all] of [...row].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))) {
		// Dual carriageways give several nodes per corner: average those near the first.
		const close = all.filter((p) => metersBetween(p, all[0]) < 150);
		const point: LonLat = [close.reduce((s, p) => s + p[0], 0) / close.length, close.reduce((s, p) => s + p[1], 0) / close.length];
		names.push(k);
		points.push(point);
		cornerList.push({ point, name: `${streetName(c)} con ${streetName(k)}` });
	}
	grid[c] = [names.join(","), encodePolyline(points)];
}

// --- Places ---
const CATEGORY: [tag: string, value: RegExp, category: Category][] = [
	["place", /suburb/, "locality"],
	["place", /neighbourhood|quarter/, "neighborhood"],
	["shop", /mall/, "mall"],
	["shop", /./, "store"],
	["aeroway", /./, "airport"],
	["amenity", /hospital/, "hospital"],
	["amenity", /clinic/, "clinic"],
	["amenity", /university/, "university"],
	["amenity", /college/, "college"],
	["amenity", /library/, "library"],
	["amenity", /theatre|arts_centre/, "theatre"],
	["amenity", /cinema/, "cinema"],
	["amenity", /marketplace/, "market"],
	["amenity", /bus_station/, "terminal"],
	["amenity", /place_of_worship/, "church"],
	["amenity", /courthouse|townhall/, "government"],
	["amenity", /planetarium/, "museum"],
	["amenity", /./, "venue"],
	["office", /./, "government"],
	["tourism", /museum|gallery/, "museum"],
	["tourism", /./, "landmark"],
	["leisure", /stadium|sports_centre|water_park/, "sports"],
	["leisure", /park/, "park"],
	["historic", /./, "landmark"],
	["place", /./, "area"],
];
/** What people say when OpenStreetMap only has the formal name. */
const EXTRA_NAMES: Record<string, string[]> = {
	"Aeropuerto Internacional El Dorado": ["Aeropuerto", "Aeropuerto El Dorado", "Aeropuerto de Bogotá"],
	"Cerro de Monserrate": ["Monserrate"],
	"El Corazón de Bogotá Arena": ["Movistar Arena"],
	"Estadio Nemesio Camacho El Campín": ["Estadio El Campín"],
	"Terminal de Transporte de Bogotá - Terminal Salitre": ["Terminal de Transporte", "Terminal Salitre", "Terminal de buses"],
};
/** The middle of the runways is no place to get off: use the passenger terminal. */
const EXACT_POINT: Record<string, LonLat> = { "Aeropuerto Internacional El Dorado": [-74.1418, 4.6993] };
const barrios: Element[] = boundaries
	.filter((b) => b.tags.admin_level === "10")
	.map((b) => {
		const r = ring(b);
		return { ...b, center: { lon: r.reduce((s, p) => s + p[0], 0) / r.length, lat: r.reduce((s, p) => s + p[1], 0) / r.length }, tags: { name: b.tags.name.replace(/\s*\((barrio|sector).*\)$/i, ""), place: "neighbourhood" } };
	});

const rows: PlacesFile["places"] = [];
const seen = new Map<string, LonLat[]>();
const ordered = [...(await overpass("places")), ...barrios].sort((a, b) => Number(!!b.tags.wikidata) - Number(!!a.tags.wikidata) || (a.type === b.type ? a.id - b.id : a.type === "node" ? 1 : -1));
for (const el of ordered) {
	const tags = el.tags;
	const name = tags.name.replace(/\s+/g, " ").trim();
	const point: LonLat = EXACT_POINT[name] ?? [el.lon ?? el.center?.lon ?? NaN, el.lat ?? el.center?.lat ?? NaN];
	const category = CATEGORY.find(([tag, value]) => tags[tag] && value.test(tags[tag]))?.[2];
	const locality = localityOf(point);
	// SITP stops and stations tagged as bus stations come from the GTFS.
	if (!category || !locality || name.length < 3 || name.length > 90 || (category === "terminal" && !/terminal/i.test(name))) continue;
	const key = `${category === "clinic" ? "hospital" : category}:${canon(name)}`;
	const twins = seen.get(key) ?? [];
	if (twins.some((p) => metersBetween(p, point) < 500)) continue;
	seen.set(key, [...twins, point]);
	let corner: { name: string; meters: number } | undefined;
	for (const c of cornerList) {
		if (Math.abs(c.point[1] - point[1]) > 0.004) continue;
		const meters = metersBetween(c.point, point);
		if (meters < (corner?.meters ?? 350)) corner = { name: c.name, meters };
	}
	const address = streetKey(tags["addr:street"] ?? "") && tags["addr:housenumber"] ? `${tags["addr:street"]} # ${tags["addr:housenumber"].replace(/^#\s*/, "")}` : corner?.name;
	const known = canon(name);
	const other = [...(EXTRA_NAMES[name] ?? []), ...["alt_name", "short_name", "official_name", "old_name"].flatMap((t) => tags[t]?.split(";") ?? [])].map((a) => a.trim()).filter((a) => a.length > 1 && canon(a) !== known);
	const detail = category === "locality" ? "" : [category === "neighborhood" || category === "area" ? "" : (address ?? ""), locality].filter(Boolean).join(", ");
	rows.push([`${el.type[0]}${el.id}`, name, category, detail, +point[1].toFixed(5), +point[0].toFixed(5), ...(other.length ? [[...new Set(other)]] as [string[]] : [] as [])]);
}
rows.sort((a, b) => a[1].localeCompare(b[1], "es") || a[0].localeCompare(b[0]));

const alias: Record<string, string> = {};
for (const [name, votes] of Object.entries(aliases)) {
	const [key, count] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
	const total = Object.values(votes).reduce((a, b) => a + b, 0);
	if (count >= 5 && count / total >= 0.7) alias[name] = key;
	else if (total >= 10) {
		// Avenida de las Américas is Calle 6, 9 and 20 along the way: it needs its own crossings.
		const { label, nodes: own, keys } = avenues.get(name)!;
		const row = new Map<string, LonLat>();
		for (const at of own) for (const key of nodes.get(at) ?? []) if (!keys.has(key) && !row.has(key)) row.set(key, at.split(",").map(Number) as LonLat);
		if (row.size >= 3) grid[`@${label}`] = [[...row.keys()].join(","), encodePolyline([...row.values()])];
	}
}

/** An avenue that people keep calling by its first name after the map changes it. */
const CONTINUES: Record<string, string> = { "avenida de las americas": "avenida manuel cepeda vargas" };
/** A road that ends at another stops at its edge, not at its axis. */
const TOUCH_M = 40;
// Two avenues usually cross on a bridge and share no node: "Américas con Ciudad de Cali" comes from where their lines cross.
const segments = (lines: LonLat[][]) => lines.flatMap((line) => line.slice(1).map((b, i): [LonLat, LonLat] => [line[i], b]));
const turn = (a: LonLat, b: LonLat, c: LonLat) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function crossings(one: LonLat[][], other: LonLat[][]): LonLat[] {
	const out: LonLat[] = [];
	const candidates = segments(other);
	for (const [a, b] of segments(one))
		for (const [c, d] of candidates) {
			if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
			const [from, to] = [turn(c, d, a), turn(c, d, b)];
			if (from === to || from * to > 0 || turn(a, b, c) * turn(a, b, d) > 0) continue;
			const share = from / (from - to);
			out.push([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]);
		}
	if (out.length) return out;
	const ends = (lines: LonLat[][], roads: [LonLat, LonLat][]) => lines.flatMap((line) => [line[0], line.at(-1)!]).filter((p) => p && roads.some(([c, d]) => toSegment(p, c, d).meters < TOUCH_M));
	return [...ends(one, candidates), ...ends(other, segments(one))];
}
const named = [...avenues].flatMap(([name, avenue]) => {
	const key = alias[name] ?? (grid[`@${avenue.label}`] ? `@${avenue.label}` : undefined);
	return key ? [{ key, ...avenue, lines: [...avenue.lines, ...(avenues.get(CONTINUES[name])?.lines ?? [])] }] : [];
});
for (const [i, one] of named.entries())
	for (const other of named.slice(i + 1)) {
		const [row, cross] = one.key[0] === "@" ? [one, other] : [other, one];
		if (row.key[0] !== "@" || row.key === cross.key || [...row.nodes].filter((n) => cross.nodes.has(n)).length > 8) continue; // the same road under two names
		const all = crossings(row.lines, cross.lines);
		const [names, points] = grid[row.key];
		if (!all.length || names.split(",").includes(cross.key)) continue;
		const close = all.filter((p) => metersBetween(p, all[0]) < 300);
		if (close.length < all.length) console.log(`${row.key} and ${cross.key} meet in more than one place: skipped`);
		else grid[row.key] = [`${names},${cross.key}`, encodePolyline([...decodePolyline(points), [close.reduce((s, p) => s + p[0], 0) / close.length, close.reduce((s, p) => s + p[1], 0) / close.length]])];
	}

const counts = { localities: localities.length, places: rows.length, corners: cornerList.length };
if (!args.force && (counts.localities < 20 || counts.places < 2500 || counts.corners < 15000)) throw new Error(`Too little data from OpenStreetMap: ${JSON.stringify(counts)}. Use --force to accept it.`);
const lines = (values: unknown[]) => `[\n${values.map((v) => JSON.stringify(v)).join(",\n")}\n]`;
const notice = "© OpenStreetMap contributors, ODbL 1.0";
writeFileSync(join(DATA, "places.json"), `{"license":"${notice}",\n"localities":${lines(localities.map((l) => [l.name, encodePolyline(simplify(l.ring, 25))]))},\n"places":${lines(rows)}}\n`);
writeFileSync(join(DATA, "streets.json"), `{"license":"${notice}",\n"aliases":${JSON.stringify(alias)},\n"grid":{\n${Object.entries(grid).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(",\n")}\n}}\n`);
console.log(counts);
