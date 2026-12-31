import type { Freshness } from "./contract.ts";
import { metersBetween } from "./geo.ts";
import type { Network } from "./network.ts";
import { type Feed, type FeedAlert, type FeedVehicle, decodeFeed } from "./protobuf.ts";
import { congestion } from "./router.ts";
import { bogota, DAY, epochOf, isoBogota, shiftDate } from "./time.ts";

/** A bus this close to a stop is still at it. */
const AT_STOP_M = 60;
const BASE = "https://gtfs.transmilenio.gov.co";
const TIMEOUT_MS = 6000;
const MAX_BYTES = 12_000_000;
/** Older than this, positions no longer say where a bus is. */
const STALE_S = 180;
/** A single bus that stopped reporting. */
const LOST_S = 300;

type FeedName = "positions" | "tripupdates" | "alerts";
const TTL_MS: Record<FeedName, number> = { positions: 15_000, tripupdates: 60_000, alerts: 60_000 };

export interface RealtimeOptions {
	fetch?: typeof fetch;
	/** Epoch milliseconds. */
	now?: () => number;
}

/** The official feeds: cached, coalesced and never throwing. A feed that fails is `undefined`. */
export class Realtime {
	private cache = new Map<FeedName, { until: number; feed: Promise<Feed | undefined> }>();
	private last = new Map<FeedName, Feed>();
	private fetch: typeof fetch;
	readonly now: () => number;

	constructor(options: RealtimeOptions = {}) {
		this.fetch = options.fetch ?? ((...args) => globalThis.fetch(...args));
		this.now = options.now ?? Date.now;
	}

	private load(name: FeedName): Promise<Feed | undefined> {
		const cached = this.cache.get(name);
		if (cached && cached.until > this.now()) return cached.feed;
		const feed = this.download(name).then(
			(fresh) => {
				this.last.set(name, fresh);
				return fresh;
			},
			// One bad answer is common: keep the last good feed. Its own timestamp says how old it is.
			() => this.last.get(name),
		);
		this.cache.set(name, { until: this.now() + TTL_MS[name], feed });
		return feed;
	}

	private async download(name: FeedName): Promise<Feed> {
		const res = await this.fetch(`${BASE}/${name}.pb`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/x-protobuf" } });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const bytes = new Uint8Array(await res.arrayBuffer());
		if (bytes.length > MAX_BYTES) throw new Error("Feed too large");
		return decodeFeed(bytes);
	}

	private freshness(feed: Feed | undefined, maxAgeS = STALE_S): Freshness {
		if (!feed) return { status: "unavailable" };
		return { status: this.now() / 1000 - feed.at > maxAgeS ? "stale" : "live", at: isoBogota(feed.at), source: "transmilenio" };
	}

	async vehicles(): Promise<{ vehicles: FeedVehicle[]; realtime: Freshness }> {
		const feed = await this.load("positions");
		return { vehicles: feed?.vehicles.filter((v) => feed.at - v.at < LOST_S) ?? [], realtime: this.freshness(feed) };
	}

	/** Alerts in force now. The official feed also keeps many that already ended. */
	async alerts(): Promise<{ alerts: FeedAlert[]; realtime: Freshness }> {
		const feed = await this.load("alerts");
		const now = this.now() / 1000;
		const active = (a: FeedAlert) => !a.periods.length || a.periods.some((p) => (!p.start || p.start <= now) && (!p.end || p.end >= now));
		return { alerts: feed?.alerts.filter(active) ?? [], realtime: this.freshness(feed, 900) };
	}

	/** Trips the operator cancelled: route index -> departure seconds of `date`. Those of the night before are negative. */
	async cancelled(net: Network, date: string): Promise<Map<number, Set<number>>> {
		const feed = await this.load("tripupdates");
		const out = new Map<number, Set<number>>();
		if (this.freshness(feed).status !== "live") return out;
		const offset = new Map([[date.replaceAll("-", ""), 0], [shiftDate(date, -1).replaceAll("-", ""), -DAY]]);
		for (const t of feed!.trips) {
			const start = startSeconds(t.startTime);
			const route = t.routeId ? net.routeById(t.routeId) : undefined;
			const shift = t.startDate ? offset.get(t.startDate) : 0;
			if (!t.cancelled || start === undefined || !route?.patterns.length || shift === undefined) continue;
			const index = net.patterns[route.patterns[0]].r;
			const set = out.get(index);
			if (set) set.add(start + shift);
			else out.set(index, new Set([start + shift]));
		}
		return out;
	}
}

export function startSeconds(time: string | undefined): number | undefined {
	const m = /^(\d{1,2}):(\d\d):(\d\d)$/.exec(time ?? "");
	return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : undefined;
}

export interface Track {
	pattern: number;
	/** Position in the pattern of the stop where the bus is, or else of the next one. */
	next: number;
	/** Departure of the trip in seconds of its service day, when the feed says it. */
	start?: number;
	date?: string;
	/** Running time over the average of the pattern. */
	factor: number;
	/** Epoch seconds at which the bus reaches a position of the pattern. */
	eta(position: number): number;
	/** Same for the timetable. */
	planned(position: number): number | undefined;
}

/**
 * Places a bus on its route and projects it forward with the running times of the timetable.
 * The feed's own delay field is always near zero, so the position is what counts.
 */
export function track(net: Network, v: FeedVehicle, now: number): Track | undefined {
	const route = v.trip.routeId ? net.routeById(v.trip.routeId) : undefined;
	const stop = v.stopId ? net.stopIndex(v.stopId) : undefined;
	if (!route || stop === undefined) return undefined;
	const start = startSeconds(v.trip.startTime);
	const candidates = route.patterns.filter((p) => net.patterns[p].s.includes(stop));
	const own = (p: number) => start !== undefined && Object.values(net.patterns[p].v).some((list) => list.includes(start));
	const pattern = candidates.find(own) ?? candidates[0];
	if (pattern === undefined) return undefined;
	const p = net.patterns[pattern];
	const date = v.trip.startDate?.replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
	const startEpoch = start !== undefined && date ? epochOf(date, start) : undefined;

	// The feed names the last stop the bus served, not the next one: across 7,265 buses in two
	// snapshots 78% were past it, 17% at it and 0.5% before it. A loop visits a stop twice: the sequence tells which.
	const expected = (v.stopSequence ?? 1) - 1;
	let last = -1;
	p.s.forEach((s, i) => {
		if (s === stop && (last < 0 || Math.abs(i - expected) < Math.abs(last - expected))) last = i;
	});
	const today = bogota(now);
	const factor = congestion(p, start ?? today.seconds, net.active(date ?? today.date));
	const metersTo = (i: number) => metersBetween([v.lon, v.lat], [net.stops[p.s[i]].lon, net.stops[p.s[i]].lat]);
	const gone = metersTo(last);
	const atStop = gone < AT_STOP_M || last === p.s.length - 1;
	const next = atStop ? last : last + 1;
	const done = atStop ? 0 : (gone / (gone + metersTo(next))) * (p.t[next] - p.t[last]);
	// Before its first stop a bus waits for its departure time.
	const waiting = last === 0 && atStop && startEpoch !== undefined && startEpoch > v.at;
	return {
		pattern, next, start, date, factor,
		eta: (i) => (waiting ? startEpoch + p.t[i] * factor : v.at + (p.t[i] - p.t[last] - done) * factor),
		planned: (i) => (startEpoch === undefined ? undefined : startEpoch + p.t[i] * factor),
	};
}
