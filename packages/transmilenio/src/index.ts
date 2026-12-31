import type { Alert, Arrival, Freshness, Leg, LonLat, Place, Transmilenio, TripOption, TripPlan, TripRequest, Vehicle, WalkLeg } from "./contract.ts";
import { Croma } from "./croma.ts";
import { TripError } from "./errors.ts";
import { metersBetween } from "./geo.ts";
import { Network, type Pattern, type Route, walkSeconds } from "./network.ts";
import { Places } from "./places.ts";
import type { FeedVehicle } from "./protobuf.ts";
import { Realtime, type Track, track } from "./realtime.ts";
import { type Access, type Day, type Journey, LONG_WAIT_S, type Trip, departuresOf, rank, search, waiting } from "./router.ts";
import { bogota, clock, epochOf, isoBogota, parseDate, parseTime, serviceDay, shiftDate } from "./time.ts";

export type * from "./contract.ts";
export { TripError, type TripErrorCode } from "./errors.ts";

export interface TransmilenioOptions {
	/** Optional paid fallback for when the official feed is down. */
	cromaApiKey?: string;
	/** Hard limit of paid Croma calls per day. Default 30. */
	cromaMaxCallsPerDay?: number;
	fetch?: typeof fetch;
	/** Epoch milliseconds. For tests. */
	now?: () => number;
}

const WALK_RADIUS_M = 1200;
const SHORT_WALK_RADIUS_M = 500;
const FAR_WALK_RADIUS_M = 2000;
const STATION_EXIT_S = 90;
const WALK_ONLY_M = 2200;
const NEXT_DOOR_M = 300;
const MAX_BUSES = 4;
const LIVE_WINDOW_S = 90 * 60;
const ARRIVALS_WINDOW_S = 90 * 60;
const EARLY_MORNING_S = 4 * 3600;
const LATE_START_S = 30 * 60;
/** Of the trips that left longer ago than this, those without a bus in the feed almost never get one. */
const GHOST_S = 5 * 60;
const KMH = 3.6;

const minutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));
const estimatedNotice = (date: string) => `El ${date} es festivo y TransMilenio todavía no publica ese horario. Usé el del último festivo publicado: confírmalo ese día.`;
const round = (n: number) => +n.toFixed(5);

export function createTransmilenio(options: TransmilenioOptions = {}): Transmilenio {
	const net = Network.load();
	const places = new Places(net);
	const realtime = new Realtime(options);
	const croma = options.cromaApiKey ? new Croma({ apiKey: options.cromaApiKey, fetch: options.fetch, now: options.now, ...(options.cromaMaxCallsPerDay === undefined ? {} : { maxCallsPerDay: options.cromaMaxCallsPerDay }) }) : undefined;
	const isTrunk = net.patterns.map((p) => ["trunk", "dual", "cable"].includes(net.routes[p.r].system));
	const nowS = () => realtime.now() / 1000;

	/** Services of a date, plus the night buses of the day before in the early morning. */
	const dayOf = (date: string, from: number, cancelled?: Day["cancelled"]): Day => ({
		active: serviceDay(net.services, date).active,
		...(from < EARLY_MORNING_S ? { previous: serviceDay(net.services, shiftDate(date, -1)).active } : {}),
		...(cancelled ? { cancelled } : {}),
	});

	/** Stops a rider can walk to from a place. */
	function reach(place: Place, radiusM: number): Access[] {
		const index = place.id.startsWith("stop:") ? net.stopIndex(place.id.slice(5)) : undefined;
		const own = index !== undefined && net.stops[index].isStation ? index : undefined;
		return net.around(place.lat, place.lon, radiusM).map(({ stop, meters }) => {
			if (own === undefined) return { stop, meters, seconds: walkSeconds(meters) };
			return net.stops[stop].parent === own ? { stop, meters: 0, seconds: 0 } : { stop, meters, seconds: walkSeconds(meters) + STATION_EXIT_S };
		});
	}

	function journeys(origin: Place, destination: Place, from: number, day: Day, maxBuses: number, trunkOnly: boolean): Journey[] {
		// One search finds the earliest arrival. A short walk and trunk only give other useful trips.
		const radii = reach(origin, WALK_RADIUS_M).length && reach(destination, WALK_RADIUS_M).length ? [WALK_RADIUS_M, SHORT_WALK_RADIUS_M] : [FAR_WALK_RADIUS_M];
		const filters = trunkOnly ? [(p: number) => isTrunk[p]] : [undefined, (p: number) => isTrunk[p]];
		const pool = radii.flatMap((radius) => {
			const [access, egress] = [reach(origin, radius), reach(destination, radius)];
			return filters.flatMap((allow) => {
				const run = (at: number) => search(net, { access, egress, from: at, day, maxBuses, allow });
				const found = run(from);
				// The earliest arrival may leave at midnight to wait for the bus of 3 a. m. Look for the latest departure that arrives with it.
				const last = found.at(-1);
				if (!last || waiting(last) <= LONG_WAIT_S) return found;
				let [low, high] = [last.departs, last.arrives];
				let better: Journey[] = [];
				while (high - low > 120) {
					const middle = (low + high) / 2;
					const later = run(middle).filter((j) => j.arrives <= last.arrives + 60);
					if (later.length) { better = later; low = middle; } else high = middle;
				}
				return [...found, ...better];
			});
		});
		const direct = metersBetween([origin.lon, origin.lat], [destination.lon, destination.lat]);
		const seconds = walkSeconds(direct);
		const onFoot: Journey[] = direct < WALK_ONLY_M ? [{ departs: from, arrives: from + seconds, buses: 0, walkSeconds: seconds, parts: [] }] : [];
		return direct < NEXT_DOOR_M ? onFoot : rank([...pool, ...onFoot], from);
	}

	/** `readyAt` gets the second of the day at which the rider can board each ride. */
	function toOption(j: Journey, origin: Place, destination: Place, readyAt: Map<Leg, number>): TripOption {
		const at = (stop: number): LonLat => [net.stops[stop].lon, net.stops[stop].lat];
		const [start, end]: LonLat[] = [[origin.lon, origin.lat], [destination.lon, destination.lat]];
		const legs: Leg[] = [];
		const walk = (from: string, to: string, seconds: number, meters: number, geometry: LonLat[], transfer = false) => {
			if (seconds < 30) return;
			const leg: WalkLeg = { type: "walk", from, to, min: minutes(seconds), meters: Math.round(meters * 1.25), geometry: geometry.map(([x, y]) => [round(x), round(y)]) };
			legs.push(transfer ? { ...leg, transfer } : leg);
		};
		if (!j.parts.length) walk(origin.name, destination.name, j.walkSeconds, metersBetween(start, end), [start, end]);
		let ready = j.departs;
		for (const part of j.parts) {
			if (part.type === "access") {
				walk(origin.name, net.stops[part.stop].name, part.seconds, part.meters, [start, at(part.stop)]);
				ready += part.seconds;
			} else if (part.type === "egress") walk(net.stops[part.stop].name, destination.name, part.seconds, part.meters, [at(part.stop), end]);
			else if (part.type === "transfer") {
				walk(net.stops[part.from].name, net.stops[part.to].name, part.seconds, part.meters, [at(part.from), at(part.to)], true);
				ready += part.seconds;
			} else {
				const p = net.patterns[part.pattern];
				const route = net.routes[p.r];
				const stops = p.s.slice(part.board, part.alight + 1).map((s) => net.stopRef(s));
				const leg: Leg = {
					type: "ride", basis: part.live ? "live" : "scheduled", routeId: route.id, route: net.sign(part.pattern, part.board), routeName: route.name, system: route.system, color: route.color,
					headsign: net.headsign(part.pattern, part.alight), board: stops[0], alight: stops.at(-1)!,
					departs: clock(part.departs), arrives: clock(part.arrives), min: minutes(part.arrives - part.departs),
					waitMin: Math.max(0, Math.round((part.departs - ready) / 60)), stops, geometry: net.geometry(part.pattern, part.board, part.alight),
				};
				legs.push(leg);
				readyAt.set(leg, ready);
				ready = part.arrives;
			}
		}
		const rides = legs.filter((l) => l.type === "ride");
		return {
			id: [clock(j.departs).replace(":", ""), ...rides.map((r) => `${r.routeId}.${r.board.id}`)].join("-") || "walk",
			label: "alternative", recommended: false, basis: rides.some((r) => r.basis === "live") ? "live" : "scheduled",
			departs: clock(j.departs), arrives: clock(j.arrives), durationMin: Math.round(j.arrives / 60) - Math.round(j.departs / 60), // the same rounding as the times next to it
			transfers: Math.max(0, rides.length - 1),
			walkMin: legs.reduce((sum, l) => sum + (l.type === "walk" ? l.min : 0), 0),
			waitMin: rides.reduce((sum, r) => sum + r.waitMin, 0),
			legs,
		};
	}

	/** The first option is the recommended one. The others say what they win at. */
	function label(list: Journey[], built: TripOption[]) {
		const [best] = list;
		if (!best) return;
		const winner = (value: (j: Journey) => number, margin: number) => {
			const least = Math.min(...list.map(value));
			return least < value(best) - margin ? list.findIndex((j) => value(j) === least) : -1;
		};
		const set = (i: number, name: TripOption["label"]) => { if (i > 0 && built[i].label === "alternative") built[i].label = name; };
		Object.assign(built[0], { label: "recommended", recommended: true });
		set(winner((j) => j.buses, 0), "fewest_transfers");
		set(winner((j) => j.arrives, 60), "fastest");
		set(winner((j) => j.walkSeconds, 120), "least_walking");
	}

	const liveArrival = (v: FeedVehicle, t: NonNullable<ReturnType<typeof track>>, position: number, now: number): Arrival | undefined => {
		const eta = t.eta(position);
		if (position < t.next || eta < now - 60) return undefined;
		const route = net.routes[net.patterns[t.pattern].r];
		const planned = t.planned(position);
		const delayMin = planned === undefined ? undefined : Math.round((eta - planned) / 60) + 0; // no "-0"
		const at = Math.max(eta, now);
		return {
			routeId: route.id, route: net.sign(t.pattern, position), system: route.system, color: route.color, headsign: net.headsign(t.pattern, position), at: isoBogota(at), min: Math.round((at - now) / 60), basis: "live",
			...(delayMin !== undefined && Math.abs(delayMin) <= 60 ? { delayMin } : {}), vehicleId: v.id,
		};
	};

	/** The buses on the street, placed on their routes and turned into trips of `date` for the router. */
	async function fleet(date: string): Promise<{ fresh: Freshness; tracks: { v: FeedVehicle; t: Track }[]; live: Map<Pattern, Trip[]>; gone: (route: number, start: number) => boolean }> {
		const { vehicles, realtime: fresh } = await realtime.vehicles();
		const [now, midnight] = [nowS(), epochOf(date, 0)];
		const tracks = fresh.status === "live" ? vehicles.flatMap((v) => { const t = track(net, v, now); return t ? [{ v, t }] : []; }) : [];
		const live = new Map<Pattern, Trip[]>();
		const tracked = new Set<number>();
		const running = new Set<string>();
		for (const { v, t } of tracks) {
			const p = net.patterns[t.pattern];
			tracked.add(p.r);
			// A night bus belongs to the day before: its departure is negative today.
			if (t.start !== undefined) running.add(`${p.r}:${epochOf(t.date ?? date, t.start) - midnight}`);
			const trip = { start: t.eta(t.next) - midnight - p.t[t.next] * t.factor, factor: t.factor, live: v.id, first: t.next };
			live.set(p, [...(live.get(p) ?? []), trip]);
		}
		// A route with no bus in the feed keeps its timetable: maybe its buses do not report.
		return { fresh, tracks, live, gone: (route, start) => running.has(`${route}:${start}`) || (tracked.has(route) && midnight + start < now - GHOST_S) };
	}

	async function attachLive(built: TripOption[], date: string, { tracks }: Awaited<ReturnType<typeof fleet>>, readyAt: Map<Leg, number>): Promise<void> {
		const { alerts } = await realtime.alerts();
		const now = nowS();
		for (const ride of built.flatMap((o) => o.legs.filter((l) => l.type === "ride"))) {
			const [board, alight] = [net.stopIndex(ride.board.id)!, net.stopIndex(ride.alight.id)!];
			const ready = epochOf(date, readyAt.get(ride) ?? 0);
			ride.live = tracks
				.filter(({ v }) => v.trip.routeId === ride.routeId)
				.flatMap(({ v, t }) => {
					const { s } = net.patterns[t.pattern];
					const position = s.indexOf(board);
					const arrival = position >= 0 && s.indexOf(alight, position + 1) > 0 ? liveArrival(v, t, position, now) : undefined;
					return arrival && Date.parse(arrival.at) / 1000 >= ready - 60 ? [arrival] : [];
				})
				.sort((a, b) => a.min - b.min)
				.slice(0, 3);
			const own = alerts.filter((a) => a.entities.some((e) => e.routeId === ride.routeId)).map(toAlert);
			if (own.length) ride.alerts = own;
		}
	}

	/** Alerts reach us as notes between dispatchers. Say what they mean with the names of the routes and stops. */
	function toAlert(a: Awaited<ReturnType<Realtime["alerts"]>>["alerts"][number]): Alert {
		const routes = [...new Set(a.entities.flatMap((e) => (e.routeId ? [net.routeById(e.routeId)?.code ?? []].flat() : [])))];
		const stops = [...new Set(a.entities.flatMap((e) => (e.stopId ? [e.stopId] : [])))];
		const names = [...new Set(stops.flatMap((id) => { const i = net.stopIndex(id); return i === undefined ? [] : [net.stops[i].name]; }))];
		const what = a.effect === 4 ? "Desvío" : a.effect === 1 ? "Sin servicio" : a.effect === 3 ? "Demoras" : "Novedad";
		const where = names.length > 1 ? `Entre ${names[0]} y ${names.at(-1)}.` : names.length ? `En ${names[0]}.` : "";
		const note = a.header.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, 200);
		const end = a.periods.at(-1)?.end;
		return {
			id: a.id, title: `${what}${routes.length ? ` en la ruta ${routes.join(", ")}` : ""}`,
			text: [where, note && `Nota del operador: ${note}`].filter(Boolean).join(" "), routes, stopIds: stops,
			effect: what.toLowerCase(), ...(end ? { until: isoBogota(end) } : {}),
		};
	}

	function findRoutes(query: string): Route[] {
		const found = net.findRoutes(query.slice(0, 40));
		if (!found.length) throw new TripError("route_not_found", `No encontré la ruta "${query.slice(0, 40)}". Escribe el código que lleva el bus, por ejemplo B16.`);
		return found;
	}

	/** The station or stop meant by a text, and similar ones. */
	function findStop(query: string): { index: number; alternatives: Place[] } {
		const { place, alternatives } = places.resolve(query);
		const isStop = (p: Place) => p.id.startsWith("stop:");
		if (isStop(place)) return { index: net.stopIndex(place.id.slice(5))!, alternatives: alternatives.filter(isStop) };
		const named = alternatives.find((p) => isStop(p) && metersBetween([p.lon, p.lat], [place.lon, place.lat]) < 800);
		const near = named ? net.stopIndex(named.id.slice(5)) : net.around(place.lat, place.lon, 800)[0]?.stop;
		if (near === undefined) throw new TripError("place_not_found", `No hay paraderos cerca de ${place.name}.`);
		return { index: near, alternatives: alternatives.filter((p) => isStop(p) && p !== named) };
	}

	return {
		async searchPlaces(query, limit = 8) {
			return places.search(query, Math.min(Math.max(1, Math.floor(limit) || 8), 20));
		},

		async planTrip(req: TripRequest): Promise<TripPlan> {
			const now = bogota(nowS());
			const date = req.date ? parseDate(req.date) : now.date;
			const from = req.time ? parseTime(req.time) : Math.floor(now.seconds / 60) * 60;
			const { start, end } = net.feed;
			const day = date.replaceAll("-", "");
			if ((start && day < start) || (end && day > end)) throw new TripError("out_of_range", `No hay horarios publicados para el ${date}.`);
			const maxBuses = Math.min(Math.max(1, Math.floor(req.maxTransfers ?? MAX_BUSES - 1) + 1), MAX_BUSES);
			const [origin, destination] = [places.resolve(req.origin), places.resolve(req.destination)];
			if (metersBetween([origin.place.lon, origin.place.lat], [destination.place.lon, destination.place.lat]) < 20) throw new TripError("invalid_input", `El origen y el destino son el mismo lugar: ${origin.place.name}.`);
			const isSoon = Math.abs(epochOf(date, from) - nowS()) <= LIVE_WINDOW_S;
			const live = isSoon && req.live !== false;
			const [cancelled, buses] = live ? await Promise.all([realtime.cancelled(net, date), fleet(date)]) : [];

			const notices: string[] = [];
			for (const [text, r] of [[req.origin, origin], [req.destination, destination]] as const)
				if (r.alternatives.length) notices.push(`"${text.trim().slice(0, 80)}" puede ser varios lugares. Usé ${r.place.name} (${r.place.detail}).`);
			const plan = (d: string, at: number, c?: Day["cancelled"]) => journeys(origin.place, destination.place, at, { ...dayOf(d, at, c), ...(buses && d === date ? { live: buses.live, gone: buses.gone } : {}) }, maxBuses, req.trunkOnly ?? false);
			let list = plan(date, from, cancelled);
			let later: string | undefined;
			const today = serviceDay(net.services, date);
			// No more buses: look for the first trip of the next days.
			for (let n = 1; n <= 3 && !list.length; n++) {
				const other = shiftDate(date, n);
				if (end && other.replaceAll("-", "") > end) break;
				list = plan(other, 0, live ? await realtime.cancelled(net, other) : undefined);
				if (list.length) later = other;
			}
			const readyAt = new Map<Leg, number>();
			const options = list.map((j) => toOption(j, origin.place, destination.place, readyAt));
			label(list, options);
			const first = clock(Math.min(...list.map((j) => j.departs)));
			for (const [i, j] of list.entries()) if (waiting(j) >= 45 * 60) notices.push(`La opción ${i + 1} tiene ${Math.round(waiting(j) / 60)} minutos de espera entre buses.`);
			const planned = serviceDay(net.services, later ?? date);
			if (planned.estimated) notices.push(estimatedNotice(planned.date));
			if (later) {
				for (const o of options) o.date = later;
				const next = serviceDay(net.services, later);
				notices.push(`Ya no hay buses para este viaje el ${today.label} después de las ${clock(from)}. El primero sale el ${next.label} ${later} a las ${first}.`);
			} else if (!list.length) notices.push("No encontré buses que hagan este viaje. Prueba con más transbordos, otra hora o un lugar cercano.");
			else if (Math.min(...list.map((j) => j.departs)) - from >= LATE_START_S) notices.push(`A las ${clock(from)} todavía no hay servicio para este viaje. El primero sale a las ${first}.`);

			let fresh: Freshness = { status: "unavailable" };
			if (buses && !later) {
				fresh = buses.fresh;
				await attachLive(options, date, buses, readyAt);
				if (fresh.status !== "live") notices.push("No hay datos en vivo en este momento. Los horarios son los programados.");
			} else if (req.live === false) notices.push("Consulta de horarios programados, sin solicitar datos en vivo.");
			else if (!live) notices.push("Horarios programados. Los buses en vivo aparecen cuando el viaje sale en los próximos 90 minutos.");
			return {
				origin: origin.place, destination: destination.place, originAlternatives: origin.alternatives, destinationAlternatives: destination.alternatives,
				date, time: clock(from), options, notices, realtime: fresh, feed: net.feed.source, attribution: [net.attribution, places.attribution],
			};
		},

		async arrivals(query, { route, limit = 10 } = {}) {
			const { index, alternatives } = findStop(query);
			const only = route ? new Set(findRoutes(route).map((r) => r.id)) : undefined;
			const stop = net.stops[index];
			const station = stop.isStation ? index : stop.parent;
			// A station means all its platforms; a street stop, just itself.
			const targets = stop.isStation ? net.stops.flatMap((s, i) => (s.parent === station ? [i] : [])) : [index];
			const calls = targets.flatMap((s) => net.stops[s].at).filter(([pattern, position]) => {
				const p = net.patterns[pattern];
				return position < p.s.length - 1 && (!only || only.has(net.routes[p.r].id));
			});
			const routes = [...new Map(calls.map(([pattern, position]) => {
				const r = net.routes[net.patterns[pattern].r];
				const [code, headsign] = [net.sign(pattern, position), net.headsign(pattern, position)];
				return [`${code}>${headsign}`, { routeId: r.id, route: code, system: r.system, color: r.color, headsign }];
			})).values()].sort((a, b) => a.route.localeCompare(b.route, "es", { numeric: true }));
			const now = nowS();
			const { date, seconds } = bogota(now);
			const [{ fresh: official, tracks, gone }, cancelled] = await Promise.all([fleet(date), realtime.cancelled(net, date)]);
			let fresh = official;
			const out: Arrival[] = [];
			if (fresh.status === "live") {
				const positions = new Map<number, number[]>();
				for (const [pattern, position] of calls) positions.set(pattern, [...(positions.get(pattern) ?? []), position]);
				for (const { v, t } of tracks) {
					const position = positions.get(t.pattern)?.find((i) => i >= t.next);
					const arrival = position === undefined ? undefined : liveArrival(v, t, position, now);
					if (arrival && Date.parse(arrival.at) / 1000 - now <= ARRIVALS_WINDOW_S) out.push(arrival);
				}
			} else {
				const answer = await croma?.arrivals(stop.id);
				if (answer) {
					fresh = answer.realtime;
					for (const a of answer.arrivals) {
						const r = net.routeById(a.routeId);
						if (!r?.patterns.length || a.at < now - 60 || (only && !only.has(r.id))) continue;
						out.push({ routeId: r.id, route: r.code, system: r.system, color: r.color, headsign: net.headsign(r.patterns[0]), at: isoBogota(a.at), min: Math.max(0, Math.round((a.at - now) / 60)), basis: "live", ...(a.vehicleId ? { vehicleId: a.vehicleId } : {}) });
					}
				}
			}
			const covered = new Set(fresh.source === "croma" ? out.map((a) => a.routeId) : []);
			const day = dayOf(date, seconds, cancelled);
			for (const [pattern, position] of calls) {
				const p = net.patterns[pattern];
				const r = net.routes[p.r];
				if (covered.has(r.id)) continue;
				const { fixed, headways } = departuresOf(p, day);
				const add = (start: number, passes: number) => {
					if (passes < seconds || passes > seconds + ARRIVALS_WINDOW_S || gone(p.r, start)) return;
					out.push({ routeId: r.id, route: net.sign(pattern, position), system: r.system, color: r.color, headsign: net.headsign(pattern, position), at: isoBogota(epochOf(date, passes)), min: Math.round((passes - seconds) / 60), basis: "scheduled" });
				};
				for (const { start, factor } of fixed) add(start, start + p.t[position] * factor);
				for (const [a, b, headway] of headways) for (let start = a, n = 0; start < b && n < 2000; start += headway, n++) add(start, start + p.t[position]);
			}
			const count = Math.min(Math.max(1, Math.floor(limit) || 10), 50);
			return { stop: net.stopRef(index), arrivals: out.sort((a, b) => a.at.localeCompare(b.at) || a.route.localeCompare(b.route)).slice(0, count), routes, realtime: fresh, alternatives, ...(serviceDay(net.services, date).estimated ? { notice: estimatedNotice(date) } : {}) };
		},

		async vehicles({ route, bbox, near } = {}) {
			const only = route ? new Set(findRoutes(route).map((r) => r.id)) : undefined;
			if ((bbox && !bbox.every(Number.isFinite)) || (near && ![near.lat, near.lon, near.radiusM].every(Number.isFinite))) throw new TripError("invalid_input", "La zona del mapa no es válida.");
			const official = await realtime.vehicles();
			const now = nowS();
			const inside = (v: { lat: number; lon: number }) =>
				(!bbox || (v.lon >= bbox[0] && v.lat >= bbox[1] && v.lon <= bbox[2] && v.lat <= bbox[3])) && (!near || metersBetween([v.lon, v.lat], [near.lon, near.lat]) <= near.radiusM);
			if (official.realtime.status !== "live" && route) {
				const answer = await croma?.vehicles(route);
				if (answer)
					return {
						realtime: answer.realtime,
						vehicles: answer.vehicles.flatMap((v): Vehicle[] => {
							const r = net.routeById(v.routeId);
							return r && only!.has(r.id) && inside(v) ? [{ ...v, route: r.code, system: r.system, color: r.color, at: v.at ?? answer.realtime.at ?? isoBogota(now) }] : [];
						}),
					};
			}
			return {
				realtime: official.realtime,
				vehicles: official.vehicles.flatMap((v): Vehicle[] => {
					const r = v.trip.routeId ? net.routeById(v.trip.routeId) : undefined;
					if (!r || (only && !only.has(r.id)) || !inside(v)) return [];
					const t = track(net, v, now);
					return [{
						id: v.id, routeId: r.id, route: t ? net.sign(t.pattern, t.next) : r.code, system: r.system, color: r.color, ...(t ? { headsign: net.headsign(t.pattern, t.next) } : {}),
						lat: round(v.lat), lon: round(v.lon), ...(v.bearing === undefined ? {} : { bearing: v.bearing }), ...(v.speed === undefined ? {} : { speedKmh: Math.round(v.speed * KMH) }),
						at: isoBogota(v.at), ...(t ? { nextStopId: net.stops[net.patterns[t.pattern].s[t.next]].id } : {}),
					}];
				}),
			};
		},

		async alerts({ route, stop } = {}) {
			const only = route ? new Set(findRoutes(route).map((r) => r.id)) : undefined;
			let stops: Set<string> | undefined;
			if (stop) {
				const { index } = findStop(stop);
				const parent = net.stops[index].isStation ? index : -2;
				stops = new Set(net.stops.filter((s, i) => i === index || s.parent === parent).map((s) => s.id));
			}
			const { alerts, realtime: fresh } = await realtime.alerts();
			return { realtime: fresh, alerts: alerts.filter((a) => a.entities.some((e) => (!only || only.has(e.routeId ?? "")) && (!stops || stops.has(e.stopId ?? "")))).map(toAlert) };
		},

		async route(code) {
			const found = findRoutes(code);
			const [first] = found;
			// Variants of one direction differ in a few stops or run on other days: show the one that runs the most.
			const trips = (p: number) => Object.values(net.patterns[p].v).reduce((sum, list) => sum + list.length, 0) + (net.patterns[p].fq ? 1000 : 0);
			const main = new Map<string, number>();
			for (const pattern of found.flatMap((r) => r.patterns)) {
				const key = `${net.stops[net.patterns[pattern].s[0]].name}>${net.headsign(pattern)}`;
				const other = main.get(key);
				if (other === undefined || trips(pattern) > trips(other)) main.set(key, pattern);
			}
			const directions = [...main.values()].sort((a, b) => trips(b) - trips(a)).map((pattern) => ({
				routeId: net.routes[net.patterns[pattern].r].id, headsign: net.headsign(pattern), stops: net.patterns[pattern].s.map((s) => net.stopRef(s)), geometry: net.geometry(pattern),
			}));
			const asked = code.trim().toUpperCase();
			return { routeId: first.id, route: first.codes.includes(asked) && first.system !== "cable" ? asked : first.code, name: first.name, system: first.system, color: first.color, directions };
		},

		async network() {
			const seen = new Set<string>();
			const routes = net.routes.filter((r) => r.patterns.length && !seen.has(r.code) && seen.add(r.code)).map((r) => ({ routeId: r.id, route: r.code, name: r.name, system: r.system, color: r.color }));
			return { stations: places.stations(), routes, feed: net.feed.source };
		},
	};
}
