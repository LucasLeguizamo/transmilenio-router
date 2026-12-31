// The few GTFS Realtime messages we read. gtfs-realtime-bindings pulls protobufjs (4.6 MB) for the same job.
// Field numbers: https://gtfs.org/documentation/realtime/proto/

type Value = number | Uint8Array;
type Fields = Map<number, Value[]>;

const text = new TextDecoder();

/** Splits a message into its fields. Throws on truncated or invalid input. */
function fields(bytes: Uint8Array): Fields {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const out: Fields = new Map();
	let i = 0;
	const varint = () => {
		let value = 0;
		for (let shift = 0; shift < 70; shift += 7) {
			if (i >= bytes.length) throw new Error("Truncated protobuf");
			const byte = bytes[i++];
			value += (byte & 0x7f) * 2 ** shift;
			if (byte < 0x80) return value;
		}
		throw new Error("Invalid protobuf varint");
	};
	while (i < bytes.length) {
		const tag = varint();
		const wire = tag % 8;
		const size = wire === 0 ? 0 : wire === 1 ? 8 : wire === 5 ? 4 : wire === 2 ? varint() : -1;
		if (size < 0 || i + size > bytes.length) throw new Error("Invalid protobuf field");
		const value = wire === 0 ? varint() : wire === 1 ? view.getFloat64(i, true) : wire === 5 ? view.getFloat32(i, true) : bytes.subarray(i, i + size);
		i += size;
		const field = Math.floor(tag / 8);
		const list = out.get(field);
		if (list) list.push(value);
		else out.set(field, [value]);
	}
	return out;
}

const number = (f: Fields | undefined, id: number) => { const v = f?.get(id)?.at(-1); return typeof v === "number" ? v : undefined; };
const string = (f: Fields | undefined, id: number) => { const v = f?.get(id)?.at(-1); return v instanceof Uint8Array ? text.decode(v) : undefined; };
const message = (f: Fields | undefined, id: number) => { const v = f?.get(id)?.at(-1); return v instanceof Uint8Array ? fields(v) : undefined; };
const messages = (f: Fields | undefined, id: number) => (f?.get(id) ?? []).filter((v) => v instanceof Uint8Array).map(fields);

export interface FeedTrip {
	tripId?: string;
	routeId?: string;
	startTime?: string;
	startDate?: string;
	cancelled: boolean;
}

export interface FeedVehicle {
	id: string;
	trip: FeedTrip;
	lat: number;
	lon: number;
	bearing?: number;
	/** Meters per second. */
	speed?: number;
	stopSequence?: number;
	stopId?: string;
	at: number;
}

export interface FeedAlert {
	id: string;
	periods: { start?: number; end?: number }[];
	entities: { routeId?: string; stopId?: string }[];
	effect: number;
	header: string;
	description: string;
}

export interface Feed {
	/** Header timestamp, epoch seconds. */
	at: number;
	vehicles: FeedVehicle[];
	trips: FeedTrip[];
	alerts: FeedAlert[];
}

const trip = (f: Fields | undefined): FeedTrip => ({ tripId: string(f, 1), startTime: string(f, 2), startDate: string(f, 3), cancelled: number(f, 4) === 3, routeId: string(f, 5) });
const translation = (f: Fields | undefined) => string(message(f, 1), 1) ?? "";

export function decodeFeed(bytes: Uint8Array): Feed {
	const root = fields(bytes);
	const at = number(message(root, 1), 3);
	if (!at) throw new Error("GTFS Realtime feed without a timestamp");
	const feed: Feed = { at, vehicles: [], trips: [], alerts: [] };
	for (const entity of messages(root, 2)) {
		const id = string(entity, 1) ?? "";
		if (number(entity, 2)) continue; // deleted
		const update = message(entity, 3);
		if (update) feed.trips.push(trip(message(update, 1)));
		const v = message(entity, 4);
		const position = message(v, 2);
		const [lat, lon] = [number(position, 1), number(position, 2)];
		if (v && lat !== undefined && lon !== undefined && Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
			feed.vehicles.push({
				id: string(message(v, 8), 1) ?? id, trip: trip(message(v, 1)), lat, lon,
				bearing: number(position, 3), speed: number(position, 5), stopSequence: number(v, 3), stopId: string(v, 7), at: number(v, 5) ?? at,
			});
		const alert = message(entity, 5);
		if (alert)
			feed.alerts.push({
				id,
				periods: messages(alert, 1).map((p) => ({ start: number(p, 1), end: number(p, 2) })),
				entities: messages(alert, 5).map((e) => ({ routeId: string(e, 2) ?? string(message(e, 4), 5), stopId: string(e, 5) })),
				effect: number(alert, 7) ?? 8,
				header: translation(message(alert, 10)),
				description: translation(message(alert, 11)),
			});
	}
	return feed;
}
