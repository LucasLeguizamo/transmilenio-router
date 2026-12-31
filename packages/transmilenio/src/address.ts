import type { LonLat } from "./contract.ts";
import { decodePolyline, metersBetween } from "./geo.ts";
import { fold } from "./text.ts";
import type { StreetsFile } from "./places.ts";

const CALLE = "avenida calle|av\\.? calle|av\\.? cl|calle|clle|cll|cl|ac|diagonal|diag|dg";
const CARRERA = "avenida carrera|av\\.? carrera|av\\.? cra|av\\.? kr|carrera|cra|crr|kra|kr|cr|ak|k|transversal|transv|tv|tr";
// Number, optional letter, optional "bis" (with its own letter), optional "sur" or "este".
const NUMBER = "(\\d{1,3})\\s*([a-z](?![a-z]))?\\s*(bis\\s*(?:[a-z](?![a-z]))?)?\\s*(sur|este)?";
const TYPED = new RegExp(`^(?:(${CALLE})|(${CARRERA}))\\.?\\s*${NUMBER}`);
const BARE = new RegExp(`^${NUMBER}`);

const build = (axis: string, m: (string | undefined)[], at: number) =>
	`${axis}${+m[at]!}${m[at + 1] ?? ""}${m[at + 2] ? m[at + 2]!.replace(/\s/g, "") : ""}${m[at + 3] ? (m[at + 3] === "sur" ? "S" : "E") : ""}`;

/** "Avenida Calle 72" -> "c72", "Carrera 5A Bis Este" -> "k5abisE". Undefined for streets without a number. */
export function streetKey(name: string): string | undefined {
	const m = TYPED.exec(fold(name));
	return m && m[0].length === fold(name).length ? build(m[1] ? "c" : "k", m, 3) : undefined;
}

export function streetName(key: string): string {
	const m = /^([ck])(\d+)([a-z]?)(?:(bis)([a-z]?))?([SE]?)$/.exec(key);
	if (!m) return key;
	const [, axis, number, letter, bis, bisLetter, side] = m;
	return `${axis === "c" ? "Calle" : "Carrera"} ${number}${letter.toUpperCase()}${bis ? ` Bis${bisLetter ? ` ${bisLetter.toUpperCase()}` : ""}` : ""}${side ? (side === "S" ? " Sur" : " Este") : ""}`;
}

export interface Address {
	/** Clean form that parses back to the same point. */
	text: string;
	point: LonLat;
}

/** Bogotá addresses over the real corners of the street grid: "Calle 76 con Carrera 20", "Cra 7 # 72-41". */
export class AddressBook {
	private grid = new Map<string, Map<string, LonLat>>();
	private aliases: [name: string, key: string][];

	constructor(data: StreetsFile) {
		for (const [calle, [names, points]] of Object.entries(data.grid)) {
			const decoded = decodePolyline(points);
			names.split(",").forEach((carrera, i) => {
				this.set(calle, carrera, decoded[i]);
				this.set(carrera, calle, decoded[i]);
			});
		}
		// People also say "la Caracas" or "Boyacá" with no "avenida".
		this.aliases = Object.entries(data.aliases)
			.flatMap(([name, key]): [string, string][] => [[name, key], [name.replace(/^avenida (de )?(la |el |los |las )?/, ""), key]])
			.filter(([name]) => name.length > 3)
			.sort((a, b) => b[0].length - a[0].length);
	}

	private set(a: string, b: string, point: LonLat) {
		const row = this.grid.get(a) ?? new Map<string, LonLat>();
		row.set(b, point);
		this.grid.set(a, row);
	}

	/** Undefined when the text is not an address; an empty list when it is one we cannot place. */
	find(input: string): Address[] | undefined {
		const text = fold(input).replace(/,?\s*bogota.*$/, "").replace(/\b(numero|nro|num|no)\b\.?|n[°º]/g, "#").replace(/[,;]/g, " ").replace(/\s+/g, " ").trim();
		const first = this.street(text);
		if (!first) return undefined;
		const link = /^\s*(?:#|con|y|&|x|esquina|por)?\s*(?:la |el )?/.exec(first.rest)!;
		if (!first.rest.trim()) return undefined;
		const rest = first.rest.slice(link[0].length);
		let second = this.street(rest);
		if (!second) {
			const m = BARE.exec(rest);
			if (!m || !first.key) return undefined;
			second = { key: build(first.key[0] === "c" ? "k" : "c", m, 1), rest: rest.slice(m[0].length) };
		}
		// "Avenida 68" does not say its axis: it is the opposite of the other street.
		const a = first.key ?? (second.key && (second.key[0] === "c" ? "k" : "c") + first.number);
		const b = second.key ?? (first.key && (first.key[0] === "c" ? "k" : "c") + second.number);
		if (!a || !b || a[0] === b[0]) return undefined;
		const south = (key: string) => (key[0] === "c" && !/[SE]$/.test(key) ? `${key}S` : key);
		const plate = /^\s*[-–#]?\s*(\d{1,3})\b\s*(sur\b)?/.exec(second.rest);
		const metersAlong = plate ? +plate[1] : 0;
		const out: Address[] = [];
		const add = (x: string, y: string) => {
			const point = this.corner(x, y, metersAlong);
			if (point) out.push({ text: plate ? `${streetName(x)} # ${streetName(y).replace(/^\w+ | Sur$/g, "")} - ${plate[1]}${y.endsWith("S") ? " Sur" : ""}` : `${streetName(x)} con ${streetName(y)}`, point });
		};
		// In "Carrera 7 # 72-41 Sur" the last word belongs to the calle.
		if (plate?.[2]) {
			add(south(a), south(b));
			return out;
		}
		add(a, b);
		// "Sur" is easy to forget and moves the trip across the city: offer that reading too.
		if (south(a) !== a || south(b) !== b) add(south(a), south(b));
		return out;
	}

	private street(text: string): { key?: string; number?: string; rest: string } | undefined {
		const typed = TYPED.exec(text);
		if (typed) return { key: build(typed[1] ? "c" : "k", typed, 3), rest: text.slice(typed[0].length) };
		const avenue = /^(?:avenida|avda|av)\.?\s*(\d{1,3})/.exec(text);
		if (avenue) return { number: avenue[1], rest: text.slice(avenue[0].length) };
		const plain = text.replace(/^(la |el )/, "").replace(/^(avda|av)\b\.?/, "avenida").replace(/^aut\b\.?/, "autopista");
		const alias = this.aliases.find(([name]) => plain.startsWith(name) && !/^[a-z0-9]/.test(plain.slice(name.length)));
		return alias && { key: alias[1], rest: plain.slice(alias[0].length) };
	}

	/** Corner of two streets, moved `meters` along the first one towards higher numbers. */
	private corner(street: string, cross: string, meters: number): LonLat | undefined {
		const row = this.grid.get(street);
		if (!row) return undefined;
		const tail = cross.slice(1).replace(/^\d+/, "");
		const side = /[SE]$/.exec(tail)?.[0] ?? "";
		const number = parseInt(cross.slice(1), 10);
		const crossings = [...row].map(([key, point]) => ({ number: parseInt(key.slice(1), 10), side: /[SE]$/.exec(key)?.[0] ?? "", key, point })).filter((c) => c.side === side);
		let at = row.get(cross);
		const below = crossings.filter((c) => c.number < number).sort((a, b) => b.number - a.number)[0];
		const above = crossings.filter((c) => c.number > number).sort((a, b) => a.number - b.number)[0];
		if (!at) {
			// Not a mapped corner: same number with another letter, or between the two closest crossings.
			at = crossings.find((c) => c.number === number)?.point;
			if (!at && below && above && above.number - below.number <= 8) {
				const share = (number - below.number) / (above.number - below.number);
				at = [below.point[0] + (above.point[0] - below.point[0]) * share, below.point[1] + (above.point[1] - below.point[1]) * share];
			}
		}
		if (!at || !meters || !above) return at;
		const block = metersBetween(at, above.point);
		const share = block > 5 ? Math.min(1, meters / block) : 0;
		return [at[0] + (above.point[0] - at[0]) * share, at[1] + (above.point[1] - at[1]) * share];
	}
}
