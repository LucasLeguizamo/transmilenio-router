import type { Freshness } from "./contract.ts";

const BASE = "https://api.croma.run/co/transmilenio";
const TTL_MS = 60_000;
const DAY_MS = 86_400_000;
/** Croma reads the same official source: when it has no live data either, the next stop would cost the same for nothing. */
const PAUSE_MS = 5 * 60_000;
/** A bus silent for this long is not live, same as with the official feed. */
const SILENT_MS = 5 * 60_000;

export interface CromaOptions {
	apiKey: string;
	/** Hard limit of paid calls per 24 hours in this process. Each one costs 10 credits. */
	maxCallsPerDay?: number;
	fetch?: typeof fetch;
	now?: () => number;
}

export interface CromaArrival {
	routeId: string;
	at: number;
	vehicleId?: string;
}

export interface CromaVehicle {
	id: string;
	routeId: string;
	lat: number;
	lon: number;
	bearing?: number;
	speedKmh?: number;
	/** When the bus sent this position. */
	at?: string;
}

type Json = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const finite = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Paid fallback, used only while the official feed is down. Undefined means no usable answer. */
export class Croma {
	private options: Required<Pick<CromaOptions, "apiKey" | "maxCallsPerDay" | "fetch" | "now">>;
	private cache = new Map<string, { until: number; answer: Promise<Json | undefined> }>();
	private calls: number[] = [];
	private blocked = false;
	private pausedUntil = 0;

	constructor(options: CromaOptions) {
		const { apiKey, maxCallsPerDay = 30, fetch = (...args) => globalThis.fetch(...args), now = Date.now } = options;
		this.options = { apiKey, maxCallsPerDay, fetch, now };
	}

	private post(path: string, body: Json): Promise<Json | undefined> {
		const now = this.options.now();
		const key = `${path}${JSON.stringify(body)}`;
		const cached = this.cache.get(key);
		if (cached && cached.until > now) return cached.answer;
		this.calls = this.calls.filter((at) => at > now - DAY_MS);
		if (this.blocked || now < this.pausedUntil || this.calls.length >= this.options.maxCallsPerDay) return Promise.resolve(undefined);
		this.calls.push(now);
		for (const [k, v] of this.cache) if (v.until <= now) this.cache.delete(k);
		const answer = this.request(path, body, now).catch(() => {
			this.pause();
			return undefined;
		});
		this.cache.set(key, { until: now + TTL_MS, answer });
		return answer;
	}

	private pause() {
		this.pausedUntil = this.options.now() + PAUSE_MS;
	}

	private async request(path: string, body: Json, paidAt: number): Promise<Json | undefined> {
		const res = await this.options.fetch(`${BASE}/${path}/v1`, {
			method: "POST",
			headers: { Authorization: `Bearer ${this.options.apiKey}`, "Content-Type": "application/json" },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(8000),
		});
		// Bad key or no credits: more calls cannot help.
		if (res.status === 401 || res.status === 402 || res.status === 403) this.blocked = true;
		// Failed requests and answers from Croma's own cache are free.
		if (!res.ok || res.headers.get("x-cache") === "HIT") this.calls.splice(this.calls.indexOf(paidAt), 1);
		if (res.status === 429 || res.status >= 500) this.pause();
		if (!res.ok) return undefined;
		const { data } = (await res.json()) as { data?: Json };
		if (data?.live === true) return data;
		this.pause();
		return undefined;
	}

	private freshness(data: Json): Freshness {
		return { status: "live", source: "croma", ...(text(data.as_of) ? { at: text(data.as_of) } : {}) };
	}

	async arrivals(stopId: string): Promise<{ arrivals: CromaArrival[]; realtime: Freshness } | undefined> {
		const data = await this.post("stop-arrivals", { stop_id: stopId, limit: 50 });
		if (!data || !Array.isArray(data.arrivals)) return undefined;
		const arrivals = (data.arrivals as Json[]).flatMap((a): CromaArrival[] => {
			const at = Date.parse(text(a.predicted_at) ?? "") / 1000;
			const routeId = text(a.route_id);
			// "scheduled" rows are the timetable: we already have it, and it is not live.
			return routeId && Number.isFinite(at) && a.basis !== "scheduled" ? [{ routeId, at, vehicleId: text(a.vehicle_id) }] : [];
		});
		return { arrivals, realtime: this.freshness(data) };
	}

	async vehicles(route: string): Promise<{ vehicles: CromaVehicle[]; realtime: Freshness } | undefined> {
		const data = await this.post("vehicles", { route, per_page: 100 });
		if (!data || !Array.isArray(data.vehicles)) return undefined;
		const vehicles = (data.vehicles as Json[]).flatMap((v): CromaVehicle[] => {
			const [id, routeId, lat, lon] = [text(v.vehicle_id) ?? text(v.label), text(v.route_id), finite(v.latitude), finite(v.longitude)];
			if (!id || !routeId || lat === undefined || lon === undefined) return [];
			const at = text(v.reported_at);
			if (at && this.options.now() - Date.parse(at) > SILENT_MS) return [];
			return [{ id, routeId, lat, lon, bearing: finite(v.bearing), speedKmh: finite(v.speed_kmh), at }];
		});
		return { vehicles, realtime: this.freshness(data) };
	}
}
