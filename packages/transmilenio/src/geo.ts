import type { LonLat } from "./contract.ts";

const LAT_M = 110_574;
const LON_M = 111_320;

/** Flat-earth distance: exact to well under 1% across Bogotá. */
export function metersBetween(a: LonLat, b: LonLat): number {
	return Math.hypot((a[1] - b[1]) * LAT_M, (a[0] - b[0]) * LON_M * Math.cos((a[1] * Math.PI) / 180));
}

/** Closest point of segment a-b to p: distance in meters and position from 0 (a) to 1 (b). */
export function toSegment(p: LonLat, a: LonLat, b: LonLat): { meters: number; at: number } {
	const kx = LON_M * Math.cos((p[1] * Math.PI) / 180);
	const [bx, by] = [(b[0] - a[0]) * kx, (b[1] - a[1]) * LAT_M];
	const [px, py] = [(p[0] - a[0]) * kx, (p[1] - a[1]) * LAT_M];
	const length = bx * bx + by * by;
	const at = length ? Math.min(1, Math.max(0, (px * bx + py * by) / length)) : 0;
	return { meters: Math.hypot(px - at * bx, py - at * by), at };
}

/** Douglas-Peucker. Keeps both ends. */
export function simplify(points: LonLat[], toleranceM: number): LonLat[] {
	if (points.length < 3) return points;
	const keep = new Uint8Array(points.length);
	keep[0] = keep[points.length - 1] = 1;
	const stack: [number, number][] = [[0, points.length - 1]];
	for (let range = stack.pop(); range; range = stack.pop()) {
		const [from, to] = range;
		let far = 0;
		let index = -1;
		for (let i = from + 1; i < to; i++) {
			const { meters } = toSegment(points[i], points[from], points[to]);
			if (meters > far) { far = meters; index = i; }
		}
		if (far > toleranceM) {
			keep[index] = 1;
			stack.push([from, index], [index, to]);
		}
	}
	return points.filter((_, i) => keep[i]);
}

/** Google encoded polyline, 5 decimals. */
export function encodePolyline(points: LonLat[]): string {
	let out = "";
	let [lastLat, lastLon] = [0, 0];
	const write = (delta: number) => {
		let v = delta < 0 ? ~(delta << 1) : delta << 1;
		for (; v >= 0x20; v >>= 5) out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
		out += String.fromCharCode(v + 63);
	};
	for (const [lon, lat] of points) {
		const [y, x] = [Math.round(lat * 1e5), Math.round(lon * 1e5)];
		write(y - lastLat);
		write(x - lastLon);
		[lastLat, lastLon] = [y, x];
	}
	return out;
}

export function decodePolyline(text: string): LonLat[] {
	const out: LonLat[] = [];
	let [i, lat, lon] = [0, 0, 0];
	const read = () => {
		let [shift, value, byte] = [0, 0, 0];
		do {
			byte = text.charCodeAt(i++) - 63;
			value |= (byte & 0x1f) << shift;
			shift += 5;
		} while (byte >= 0x20);
		return value & 1 ? ~(value >> 1) : value >> 1;
	};
	while (i < text.length) {
		lat += read();
		lon += read();
		out.push([lon / 1e5, lat / 1e5]);
	}
	return out;
}

export function pointInPolygon([x, y]: LonLat, ring: LonLat[]): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i];
		const [xj, yj] = ring[j];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}
