import { readFileSync } from "node:fs";

export const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
/** Header time of the recorded feeds: 30 December 2026, 20:48 in Bogotá. */
export const RECORDED_AT = 1_798_681_660;

type Value = string | number | Float | Message;
type Message = [field: number, value: Value][];
export class Float { value: number; constructor(value: number) { this.value = value; } }

/** Just enough protobuf writing to build feeds for the tests. */
export function encode(message: Message): Uint8Array {
	const out: number[] = [];
	const varint = (n: number) => { while (n > 127) { out.push((n % 128) + 128); n = Math.floor(n / 128); } out.push(n); };
	for (const [field, value] of message) {
		if (typeof value === "number") { varint(field * 8); varint(value); }
		else if (value instanceof Float) { varint(field * 8 + 5); out.push(...new Uint8Array(new Float32Array([value.value]).buffer)); }
		else { const bytes = typeof value === "string" ? new TextEncoder().encode(value) : encode(value); varint(field * 8 + 2); varint(bytes.length); out.push(...bytes); }
	}
	return new Uint8Array(out);
}

export interface Bus { id: string; routeId: string; stopId: string; lat: number; lon: number; at: number; sequence?: number; startTime?: string; startDate?: string }
export const positions = (at: number, buses: Bus[]) => encode([[1, [[1, "2.0"], [3, at]]], ...buses.map((b): [number, Message] => [2, [[1, b.id], [4, [
	[1, [...(b.startTime ? [[2, b.startTime] as [number, Value]] : []), ...(b.startDate ? [[3, b.startDate] as [number, Value]] : []), [5, b.routeId]]],
	[2, [[1, new Float(b.lat)], [2, new Float(b.lon)]]], ...(b.sequence ? [[3, b.sequence] as [number, Value]] : []), [5, b.at], [7, b.stopId], [8, [[1, b.id]]],
]]]])]);
export const empty = (at: number) => encode([[1, [[1, "2.0"], [3, at]]]]);

/** A fetch that serves feeds from memory, counts requests and fails for anything else. */
export function feeds(files: Record<string, Uint8Array | (() => Uint8Array | Promise<Uint8Array>)>) {
	const calls: string[] = [];
	const fetch = (async (input: string | URL | Request) => {
		const name = String(input).split("/").pop()!;
		calls.push(name);
		const body = files[name];
		if (!body) throw new Error(`no network in tests: ${input}`);
		return new Response(Buffer.from(typeof body === "function" ? await body() : body));
	}) as typeof globalThis.fetch;
	return { fetch, calls };
}

/** Epoch milliseconds of a Bogotá time. */
export const at = (date: string, time: string) => Date.parse(`${date}T${time}:00-05:00`);
