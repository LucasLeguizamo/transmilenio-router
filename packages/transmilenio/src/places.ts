import { readFileSync } from "node:fs";
import type { LonLat, Place } from "./contract.ts";
import { AddressBook } from "./address.ts";
import { TripError } from "./errors.ts";
import { decodePolyline, metersBetween, pointInPolygon } from "./geo.ts";
import type { Network } from "./network.ts";
import { canon } from "./text.ts";

export type Category =
	| "locality" | "neighborhood" | "area" | "mall" | "store" | "airport" | "hospital" | "clinic" | "university" | "college" | "library"
	| "theatre" | "cinema" | "market" | "terminal" | "church" | "government" | "museum" | "venue" | "landmark" | "sports" | "park";

/** Shape of data/places.json, written by scripts/build-places.ts. */
export interface PlacesFile {
	license: string;
	localities: [name: string, ring: string][];
	places: [id: string, name: string, category: Category, detail: string, lat: number, lon: number, aliases?: string[]][];
}

export interface StreetsFile {
	license: string;
	aliases: Record<string, string>;
	grid: Record<string, [names: string, points: string]>;
}

const LABEL: Record<Category | "station" | "stop", string> = {
	locality: "Localidad", neighborhood: "Barrio", area: "Sector", mall: "Centro comercial", store: "Almacén", airport: "Aeropuerto", hospital: "Hospital", clinic: "Clínica",
	university: "Universidad", college: "Institución educativa", library: "Biblioteca", theatre: "Teatro", cinema: "Cine", market: "Plaza de mercado", terminal: "Terminal",
	church: "Iglesia", government: "Entidad pública", museum: "Museo", venue: "Centro de eventos", landmark: "Sitio de interés", sports: "Escenario deportivo", park: "Parque",
	station: "Estación", stop: "Paradero",
};

/** Words that say what kind of place the rider means. */
const KIND_WORDS: [words: string, matches: string[]][] = [
	["centro comercial", ["mall"]], ["barrio", ["neighborhood", "area"]], ["urbanizacion", ["neighborhood"]], ["localidad", ["locality"]],
	["universidad", ["university", "college"]], ["hospital", ["hospital", "clinic"]], ["clinica", ["hospital", "clinic"]], ["parque", ["park"]],
	["estacion", ["station"]], ["portal", ["station"]], ["paradero", ["stop"]], ["biblioteca", ["library"]], ["teatro", ["theatre"]], ["museo", ["museum"]],
	["estadio", ["sports"]], ["plaza de mercado", ["market"]], ["aeropuerto", ["airport"]], ["terminal", ["terminal"]],
];
const FILLER = new Set(["de", "del", "la", "las", "el", "los", "y", "en", "al", "a"]);
/** What people call some places, and the name the map has for them. Zona Rosa and Zona T surround the Andino mall. */
const NICKNAMES: Record<string, string> = {
	"el dorado": "aeropuerto el dorado", "zona rosa": "centro comercial andino", "zona t": "centro comercial andino",
	"la nacho": "universidad nacional", "la nacional": "universidad nacional", "la javeriana": "universidad javeriana", "la distrital": "universidad distrital",
};
/** Between equal names, the better known kind of place first. */
const WEIGHT: Partial<Record<string, number>> = { station: 0, airport: 0.02, mall: 0.04, university: 0.05, hospital: 0.06, landmark: 0.07, neighborhood: 0.08, area: 0.09, locality: 0.1, terminal: 0.1, park: 0.12, stop: 0.2 };

interface Entry {
	place: Place;
	category: string;
	names: { full: string; core: string; tokens: string[] }[];
}

/** How well a query matches: 0 is the same name. Undefined is no match. */
interface Match {
	entry: Entry;
	score: number;
}

function splitKind(name: string): { core: string; kinds?: string[] } {
	for (const [word, kinds] of KIND_WORDS) if (name.startsWith(`${word} `)) return { core: name.slice(word.length + 1).replace(/^(de |del |la |el |los |las )+/, ""), kinds };
	return { core: name };
}

function nameOf(name: string): Entry["names"][number] {
	const full = canon(name);
	return { full, core: splitKind(full).core, tokens: full.split(" ").filter((t) => !FILLER.has(t)) };
}

const sound = (word: string) => word.replace(/^h/, "").replace(/^g(?=[ei])/, "j").charAt(0).replace("v", "b").replace(/[cz]/, "s");
/** A typo rarely changes how a word starts: "rosa" is not "bosa". It can miss the first letter or swap the first two. */
const sameStart = (typed: string, name: string) => sound(typed) === sound(name) || name.slice(1, 3) === typed.slice(0, 2) || (typed[0] === name[1] && typed[1] === name[0]);

/** Edit distance with adjacent swaps, or Infinity past `max`. */
export function editDistance(a: string, b: string, max: number): number {
	if (Math.abs(a.length - b.length) > max) return Infinity;
	let before: number[] = [];
	let last = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
		}
		if (Math.min(...row) > max) return Infinity;
		before = last;
		last = row;
	}
	return last[b.length];
}

const read = <T>(name: string) => JSON.parse(readFileSync(new URL(/* turbopackIgnore: true */ `../data/${name}`, import.meta.url), "utf8")) as T;
const squash = (text: string) => text.replaceAll(" ", "");

export interface Resolved {
	place: Place;
	alternatives: Place[];
}

export class Places {
	readonly attribution: string;
	private net: Network;
	private localities: { name: string; ring: LonLat[] }[];
	private entries: Entry[] = [];
	private byId = new Map<string, Place>();
	private addressBook?: AddressBook;

	constructor(net: Network, data: PlacesFile = read<PlacesFile>("places.json")) {
		this.net = net;
		this.attribution = "Lugares y calles: © colaboradores de OpenStreetMap (ODbL)";
		this.localities = data.localities.map(([name, ring]) => ({ name, ring: decodePolyline(ring) }));
		this.addStops();
		for (const [id, name, category, detail, lat, lon, aliases] of data.places) {
			const kind = ["neighborhood", "area", "locality"].includes(category) ? "neighborhood" : "poi";
			const place: Place = { id: `poi:${id}`, name, detail: [LABEL[category], detail].filter(Boolean).join(" · "), kind, lat, lon };
			this.add(place, category, [name, ...(aliases ?? [])]);
		}
		for (const [nickname, name] of Object.entries(NICKNAMES)) {
			const known = this.matches(name)[0];
			if (known && known.score < 0.5) known.entry.names.push(nameOf(nickname));
		}
	}

	private add(place: Place, category: string, names: string[]) {
		this.byId.set(place.id, place);
		this.entries.push({ place, category, names: names.map(nameOf) });
	}

	private addStops() {
		const { stops } = this.net;
		const served = new Set<number>();
		for (const s of stops) if (s.at.length && s.parent >= 0) served.add(s.parent);
		// Street stops with the same name are one place for a rider: "Br. San Felipe" has eight.
		const groups = new Map<string, number[][]>();
		stops.forEach((s, i) => {
			if (s.isStation) {
				if (served.has(i)) this.add(this.stopPlace(i), "station", s.name === s.fullName ? [s.name] : [s.name, s.fullName]);
				return;
			}
			if (s.parent >= 0 || !s.at.length || /regulaci|_/i.test(s.fullName)) return;
			const name = canon(s.name);
			const clusters = groups.get(name) ?? [];
			const cluster = clusters.find((c) => metersBetween([stops[c[0]].lon, stops[c[0]].lat], [s.lon, s.lat]) < 1200);
			if (cluster) cluster.push(i);
			else clusters.push([i]);
			groups.set(name, clusters);
		});
		for (const clusters of groups.values())
			for (const cluster of clusters) {
				const lat = cluster.reduce((sum, i) => sum + stops[i].lat, 0) / cluster.length;
				const lon = cluster.reduce((sum, i) => sum + stops[i].lon, 0) / cluster.length;
				const distance = (i: number) => metersBetween([lon, lat], [stops[i].lon, stops[i].lat]);
				const middle = cluster.reduce((a, b) => (distance(b) < distance(a) ? b : a));
				const place = this.stopPlace(middle);
				const barrio = /^(br|barrio|urb)\b/i.test(place.name);
				const where = this.locality(place);
				const count = cluster.length > 1 ? `${cluster.length} paraderos` : stops[middle].code && `paradero ${stops[middle].code}`;
				this.add({ ...place, kind: barrio ? "neighborhood" : "stop", detail: [barrio ? "Barrio" : "Paradero", where, count].filter(Boolean).join(" · ") }, barrio ? "neighborhood" : "stop", [place.name]);
			}
	}

	locality({ lat, lon }: { lat: number; lon: number }): string | undefined {
		return this.localities.find((l) => pointInPolygon([lon, lat], l.ring))?.name;
	}

	stopPlace(index: number): Place {
		const s = this.net.stops[index];
		const where = this.locality(s);
		const station = s.isStation || s.parent >= 0;
		return { id: `stop:${s.id}`, name: s.name, detail: [station ? "Estación" : "Paradero", where, s.code && `código ${s.code}`].filter(Boolean).join(" · "), kind: station ? "station" : "stop", lat: s.lat, lon: s.lon };
	}

	/** Trunk and cable stations. */
	stations(): Place[] {
		return this.entries.filter((e) => e.category === "station").map((e) => e.place);
	}

	search(query: string, limit = 8): Place[] {
		const text = query.trim().slice(0, 200);
		if (!text) return [];
		const direct = this.direct(text);
		if (direct) return direct.slice(0, limit);
		return this.distinct(this.matches(text)).slice(0, limit).map((m) => m.entry.place);
	}

	/** The place a rider most likely means and the other readings worth showing. */
	resolve(query: string): Resolved {
		const text = query.trim().slice(0, 200);
		if (!text) throw new TripError("invalid_input", "Falta el lugar. Escribe un barrio, una estación, un sitio o una dirección.");
		const direct = this.direct(text);
		if (direct) {
			const [place, ...alternatives] = direct;
			if (!place) throw new TripError("place_not_found", `No encontré la dirección "${text}" en Bogotá. Revisa los números o prueba con un barrio o una estación cercana.`);
			return { place, alternatives };
		}
		// A lone letter is a word being typed when searching, but here it is a name: "Zona T".
		const letters = canon(text).split(" ").filter((t) => t.length === 1 && !FILLER.has(t));
		const matches = this.distinct(this.matches(text).filter((m) => letters.every((l) => m.entry.names.some((n) => n.tokens.includes(l)))));
		const [best] = matches;
		if (!best) throw new TripError("place_not_found", `No encontré "${text}". Prueba con un barrio, una estación, un centro comercial o una dirección como "Calle 76 con Carrera 20".`);
		// The exact name of a station leaves little doubt; anything else shows close readings.
		const margin = best.entry.category === "station" && best.score < 0.2 ? 0.6 : 1.6;
		return { place: best.entry.place, alternatives: matches.slice(1).filter((m) => m.score <= best.score + margin).slice(0, 5).map((m) => m.entry.place) };
	}

	/** Ids, coordinates, stop codes and addresses. Undefined when the text is just a name. */
	private direct(text: string): Place[] | undefined {
		const known = this.byId.get(text);
		if (known) return [known];
		if (text.startsWith("stop:")) {
			const i = this.net.stopIndex(text.slice(5));
			if (i === undefined) throw new TripError("place_not_found", "Ese paradero ya no existe en los datos actuales. Búscalo de nuevo por nombre.");
			return [this.stopPlace(i)];
		}
		if (text.startsWith("poi:")) throw new TripError("place_not_found", "Ese lugar ya no existe en los datos actuales. Búscalo de nuevo por nombre.");
		const point = /^(?:point:)?\s*(-?\d{1,2}(?:\.\d{1,15})?)\s{0,3}[,; ]\s{0,3}(-?\d{1,3}(?:\.\d{1,15})?)$/.exec(text);
		if (point && (text.startsWith("point:") || point[1].includes(".") || point[2].includes("."))) return [this.point(+point[1], +point[2])];
		const code = /^\d{3}[a-z]\d{2}(_tm)?$/i.test(text) ? text.slice(0, 6).toUpperCase() : undefined;
		if (code) {
			const i = this.net.stops.findIndex((s) => s.code === code);
			if (i >= 0) return [this.stopPlace(i)];
		}
		// "NQS Calle 75" reads like a corner and is a station.
		const name = canon(text);
		if (this.entries.some((e) => e.category === "station" && e.names.some((n) => n.full === name))) return undefined;
		this.addressBook ??= new AddressBook(read<StreetsFile>("streets.json"));
		return this.addressBook.find(text.replace(/^addr:/, ""))?.map(({ text: name, point: [lon, lat] }) => ({
			id: `addr:${name}`, name, detail: ["Dirección", this.locality({ lat, lon })].filter(Boolean).join(" · "), kind: "address", lat: +lat.toFixed(6), lon: +lon.toFixed(6),
		}));
	}

	private point(lat: number, lon: number): Place {
		const [near] = this.net.around(lat, lon, 2000);
		if (!near) throw new TripError("out_of_range", "Ese punto está fuera de la zona que cubren TransMilenio y SITP.");
		return { id: `point:${lat},${lon}`, name: "Punto en el mapa", detail: `Cerca de ${this.net.stops[near.stop].name}`, kind: "point", lat, lon };
	}

	private matches(text: string): Match[] {
		const full = canon(text.replace(/,?\s*bogot[aá]\b.*$/i, "") || text);
		const { core, kinds } = splitKind(full);
		const tokens = full.split(" ").filter((t) => !FILLER.has(t));
		const coreTokens = core.split(" ").filter((t) => t && !FILLER.has(t));
		if (!coreTokens.length) return [];
		const out: Match[] = [];
		for (const entry of this.entries) {
			const fits = !kinds || kinds.includes(entry.category);
			let best = Infinity;
			for (const name of entry.names) {
				let score = Infinity;
				if (name.full === full) score = 0;
				else if (squash(name.full) === squash(full)) score = 0.05;
				else if (squash(name.core) === squash(core)) score = fits ? 0.1 : 1.3;
				else if (tokens.every((t) => name.tokens.some((n) => n.startsWith(t)))) score = 1 + spare(tokens, name.tokens);
				else if (kinds && coreTokens.every((t) => name.tokens.some((n) => n.startsWith(t)))) score = (fits ? 1.05 : 2) + spare(coreTokens, name.tokens);
				best = Math.min(best, score);
			}
			if (best < Infinity) out.push({ entry, score: best + (WEIGHT[entry.category] ?? 0.15) });
		}
		if (!out.some((m) => m.score < 2)) {
			// Nothing by name: allow a typo per word.
			for (const entry of this.entries) {
				const fits = !kinds || kinds.includes(entry.category);
				let best = Infinity;
				for (const name of entry.names) {
					let errors = 0;
					for (const t of coreTokens) {
						const max = t.length < 4 ? 0 : t.length < 8 ? 1 : 2;
						errors += Math.min(...name.tokens.map((n) => (n.startsWith(t) ? 0 : sameStart(t, n) ? editDistance(t, n, max) : Infinity)));
						if (errors === Infinity) break;
					}
					const joined = editDistance(squash(core), squash(name.core), core.length < 8 ? 1 : 2);
					best = Math.min(best, 2 + errors * 0.4 + spare(coreTokens, name.tokens), 2 + joined * 0.4);
				}
				if (best < Infinity) out.push({ entry, score: best + (fits ? 0 : 0.6) + (WEIGHT[entry.category] ?? 0.15) });
			}
		}
		return out.sort((a, b) => a.score - b.score || a.entry.place.name.length - b.entry.place.name.length || a.entry.place.id.localeCompare(b.entry.place.id));
	}

	/** Drops results that are the same place for a rider: same name nearby, or almost the same spot. */
	private distinct(matches: Match[]): Match[] {
		const kept: Match[] = [];
		for (const m of matches) {
			const at: LonLat = [m.entry.place.lon, m.entry.place.lat];
			const twin = kept.some((k) => {
				const meters = metersBetween([k.entry.place.lon, k.entry.place.lat], at);
				const sameName = k.entry.names[0].core === m.entry.names[0].core;
				return meters < (sameName ? 700 : 60);
			});
			if (!twin) kept.push(m);
			if (kept.length === 20) break;
		}
		return kept;
	}
}

/** Penalty for words in the name that the query does not have. */
const spare = (query: string[], name: string[]) => Math.min(0.9, Math.max(0, name.length - query.length) * 0.15);
