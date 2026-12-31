// RAPTOR (Delling, Pajor, Werneck 2012) over the scheduled timetable. Each round allows one more
// bus, so one run gives the earliest arrival for every number of transfers.
import type { Network, Pattern } from "./network.ts";
import { DAY } from "./time.ts";

export const TRANSFER_MARGIN_S = 60;
/** A live bus can come earlier than expected: be at the stop before it. */
export const LIVE_MARGIN_S = 120;

/** A stop you can walk to from the origin, or from which you can walk to the destination. */
export interface Access {
	stop: number;
	seconds: number;
	meters: number;
}

export interface Day {
	active: string[];
	/** Services of the day before: their trips past 24:00 still run in the early morning. */
	previous?: string[];
	/** Trips the operator cancelled: route index -> departure seconds of today, negative for the day before. */
	cancelled?: Map<number, Set<number>>;
	/** Buses on the street now, as trips of their pattern. */
	live?: Map<Pattern, Trip[]>;
	/** Trips of the timetable that a live bus replaces, or that should be on the street and are not. */
	gone?: (route: number, start: number) => boolean;
}

/** One run of a pattern. `factor` is its running time over the average: in the feed all trips of a pattern are the same profile, stretched. */
export interface Trip {
	start: number;
	factor: number;
	/** Vehicle id of a live bus, and the first position it has not passed yet. `start` is then where the profile begins, not a real departure. */
	live?: string;
	first?: number;
}

export interface Search {
	access: Access[];
	egress: Access[];
	from: number;
	day: Day;
	maxBuses: number;
	allow?: (pattern: number) => boolean;
}

export type Part =
	| ({ type: "access" } & Access)
	| ({ type: "egress" } & Access)
	| { type: "transfer"; from: number; to: number; seconds: number; meters: number }
	| { type: "ride"; pattern: number; board: number; alight: number; departs: number; arrives: number; start: number; live?: string };

export interface Journey {
	departs: number;
	arrives: number;
	buses: number;
	walkSeconds: number;
	parts: Part[];
}

type Ride = Extract<Part, { type: "ride" }>;
type Label = { type: "access"; access: Access } | { type: "ride"; ride: Ride } | { type: "transfer"; from: number; seconds: number; meters: number; ride: Ride };

interface Departures {
	/** Every trip in order. */
	fixed: Trip[];
	headways: number[][];
	minFactor: number;
	maxFactor: number;
}

const factorOf = (p: Pattern, service: string, i: number) => (p.d[service]?.[i] ?? 0) / p.t[p.t.length - 1] || 1;

/** Running time factor of the trip that leaves at `start`, or of the closest one. */
export function congestion(p: Pattern, start: number, active: string[]): number {
	const own = active.filter((s) => p.v[s]?.length);
	let factor = 1;
	let gap = Infinity;
	for (const service of own.length ? own : Object.keys(p.v))
		p.v[service].forEach((s, i) => {
			if (Math.abs(s - start) >= gap) return;
			gap = Math.abs(s - start);
			factor = factorOf(p, service, i);
		});
	return factor;
}

export function departuresOf(p: Pattern, day: Day): Departures {
	const cancelled = day.cancelled?.get(p.r);
	const trips = (s: string): Trip[] => (p.v[s] ?? []).map((start, i) => ({ start, factor: factorOf(p, s, i) }));
	let fixed = day.active.flatMap(trips);
	const headways = day.active.flatMap((s) => p.fq?.[s] ?? []);
	const length = p.t[p.t.length - 1];
	for (const s of day.previous ?? []) {
		for (const { start, factor } of trips(s)) if (start + length * factor >= DAY) fixed.push({ start: start - DAY, factor });
		for (const [a, b, headway] of p.fq?.[s] ?? []) if (b + length > DAY) headways.push([a - DAY, b - DAY, headway]);
	}
	if (cancelled) fixed = fixed.filter(({ start }) => !cancelled.has(start));
	const { gone } = day;
	if (gone) fixed = fixed.filter(({ start }) => !gone(p.r, start));
	fixed.push(...(day.live?.get(p) ?? []));
	let [minFactor, maxFactor] = [1, 1];
	for (const { factor } of fixed) {
		minFactor = Math.min(minFactor, factor);
		maxFactor = Math.max(maxFactor, factor);
	}
	return { fixed: fixed.sort((a, b) => a.start - b.start), headways, minFactor, maxFactor };
}

/** First trip of the pattern that passes position `i` at or after `ready`. */
function firstTrip(p: Pattern, i: number, ready: number, { fixed, headways, minFactor, maxFactor }: Departures) {
	let best: (Trip & { passes: number }) | undefined;
	let low = 0;
	let high = fixed.length;
	const limit = ready - p.t[i] * maxFactor;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (fixed[middle].start < limit) low = middle + 1;
		else high = middle;
	}
	// A faster trip can overtake the one before it: look until no later trip can win.
	for (let k = low; k < fixed.length; k++) {
		const { start, factor, live, first = 0 } = fixed[k];
		if (best && start + p.t[i] * minFactor >= best.passes) break;
		const passes = start + p.t[i] * factor;
		if (i >= first && passes >= ready && (!best || passes < best.passes)) best = { start, factor, live, passes };
	}
	for (const [from, to, headway] of headways) {
		const start = Math.max(from, from + Math.ceil((ready - p.t[i] - from) / headway) * headway);
		if (start < to && (!best || start + p.t[i] < best.passes)) best = { start, factor: 1, passes: start + p.t[i] };
	}
	return best;
}

export function search(net: Network, { access, egress, from, day, maxBuses, allow }: Search): Journey[] {
	const size = net.stops.length;
	const arrival = new Float64Array(size).fill(Infinity);
	const arrivalByBus = new Float64Array(size).fill(Infinity);
	const reached: Float64Array[] = [arrival.slice()];
	const labels: Map<number, Label>[] = [new Map()];
	// Bus arrivals of each round. Walks start only from these, so two walks never chain.
	const byBus: Map<number, Ride>[] = [new Map()];
	let marked = new Set<number>();
	for (const a of access) {
		if (from + a.seconds >= reached[0][a.stop]) continue;
		reached[0][a.stop] = arrival[a.stop] = from + a.seconds;
		labels[0].set(a.stop, { type: "access", access: a });
		marked.add(a.stop);
	}
	const goal = new Map<number, Access>();
	for (const e of egress) if (e.seconds < (goal.get(e.stop)?.seconds ?? Infinity)) goal.set(e.stop, e);
	const departures = new Map<number, Departures>();
	const found: Journey[] = [];
	let bound = Infinity;

	for (let round = 1; round <= maxBuses && marked.size; round++) {
		reached[round] = reached[round - 1].slice();
		labels[round] = new Map();
		byBus[round] = new Map();
		const queue = new Map<number, number>();
		for (const stop of marked)
			for (const [pattern, position] of net.stops[stop].at)
				if ((!allow || allow(pattern)) && position < (queue.get(pattern) ?? Infinity)) queue.set(pattern, position);
		const next = new Set<number>();
		for (const [pattern, first] of queue) {
			const p = net.patterns[pattern];
			const list = departures.get(pattern) ?? departuresOf(p, day);
			departures.set(pattern, list);
			let trip: ReturnType<typeof firstTrip>;
			let board = -1;
			for (let i = first; i < p.s.length; i++) {
				const stop = p.s[i];
				const passes = trip ? trip.start + p.t[i] * trip.factor : Infinity;
				if (trip && passes < arrivalByBus[stop] && passes < bound) {
					const ride: Ride = { type: "ride", pattern, board, alight: i, departs: trip.start + p.t[board] * trip.factor, arrives: passes, start: trip.start, live: trip.live };
					arrivalByBus[stop] = passes;
					byBus[round].set(stop, ride);
					if (passes < arrival[stop]) {
						reached[round][stop] = arrival[stop] = passes;
						labels[round].set(stop, { type: "ride", ride });
						next.add(stop);
					}
				}
				const ready = reached[round - 1][stop] + (round === 1 ? 0 : TRANSFER_MARGIN_S);
				if (ready > passes || ready === Infinity) continue;
				const other = firstTrip(p, i, ready, list);
				if (other && other.passes < passes) {
					trip = other;
					board = i;
				}
			}
		}
		for (const [stop, ride] of byBus[round])
			for (const n of net.neighbors(stop)) {
				const at = ride.arrives + n.seconds;
				if (at >= arrival[n.stop] || at >= bound) continue;
				reached[round][n.stop] = arrival[n.stop] = at;
				labels[round].set(n.stop, { type: "transfer", from: stop, seconds: n.seconds, meters: n.meters, ride });
				next.add(n.stop);
			}
		marked = next;
		let end: { ride: Ride; egress: Access } | undefined;
		for (const [stop, egress] of goal) {
			const ride = byBus[round].get(stop);
			if (ride && ride.arrives + egress.seconds < bound) {
				bound = ride.arrives + egress.seconds;
				end = { ride, egress };
			}
		}
		if (end) found.push(rebuild(net, labels, end.ride, round, end.egress, from));
	}
	return found;
}

function rebuild(net: Network, labels: Map<number, Label>[], last: Ride, round: number, egress: Access, from: number): Journey {
	const parts: Part[] = [{ type: "egress", ...egress }];
	let ride = last;
	let level = round;
	for (;;) {
		parts.unshift(ride);
		const stop = net.patterns[ride.pattern].s[ride.board];
		level--;
		while (!labels[level].has(stop)) level--;
		const label = labels[level].get(stop)!;
		if (label.type === "access") {
			parts.unshift({ type: "access", ...label.access });
			break;
		}
		if (label.type === "transfer") {
			parts.unshift({ type: "transfer", from: label.from, to: stop, seconds: label.seconds, meters: label.meters });
			ride = label.ride;
		} else ride = label.ride;
	}
	const first = parts[0] as Extract<Part, { type: "access" }>;
	const firstRide = parts[1] as Ride;
	return {
		// Leave just in time for the first bus.
		departs: Math.max(from, firstRide.departs - first.seconds - (firstRide.live ? LIVE_MARGIN_S : 0)),
		arrives: last.arrives + egress.seconds,
		buses: parts.filter((p) => p.type === "ride").length,
		walkSeconds: parts.reduce((sum, p) => sum + (p.type === "ride" ? 0 : p.seconds), 0),
		parts,
	};
}

const TRANSFER_COST_S = 300;
const WALK_COST = 0.6;
/** Waits longer than this between buses are worse than leaving later. */
export const LONG_WAIT_S = 20 * 60;
/** Time standing at stops after leaving. */
export const waiting = (j: Journey) => j.arrives - j.departs - j.walkSeconds - j.parts.reduce((sum, p) => sum + (p.type === "ride" ? p.arrives - p.departs : 0), 0);
/** Generalized cost: arriving later, changing buses, walking and long waits all hurt. */
export const cost = (j: Journey) => j.arrives + TRANSFER_COST_S * Math.max(0, j.buses - 1) + WALK_COST * j.walkSeconds + Math.max(0, waiting(j) - LONG_WAIT_S);

/** Drops journeys that another one beats, and those too slow to be worth showing. Best first. */
export function rank(journeys: Journey[], from: number, limit = 4): Journey[] {
	const sorted = [...journeys].sort((a, b) => cost(a) - cost(b));
	const [best] = sorted;
	if (!best) return [];
	const kept: Journey[] = [];
	for (const j of sorted) {
		const slow = j.arrives - from > (best.arrives - from) * 1.5 + 600;
		// Everything already kept costs less. This one must clearly win on time, transfers or walking.
		const beaten = kept.some((k) => k.arrives <= j.arrives + 120 && k.buses <= j.buses && k.walkSeconds <= j.walkSeconds + 180);
		const extra = cost(j) - cost(best) > 1500;
		if (!slow && !beaten && !extra) kept.push(j);
		if (kept.length === limit) break;
	}
	return kept;
}
