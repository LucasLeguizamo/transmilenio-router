import assert from "node:assert/strict";
import { test } from "node:test";
import { Croma } from "../src/croma.ts";
import { createTransmilenio } from "../src/index.ts";
import { Network } from "../src/network.ts";
import { decodeFeed } from "../src/protobuf.ts";
import { track } from "../src/realtime.ts";
import { at, type Bus, empty, encode, feeds, fixture, positions, RECORDED_AT } from "./helpers.ts";

const net = Network.load();
const DATE = "2027-01-20";
const NOW = at(DATE, "10:00") / 1000;
const b16 = net.findRoutes("B16")[0];
const pattern = b16.patterns.toSorted((a, b) => net.patterns[b].s.length - net.patterns[a].s.length)[0];
const p = net.patterns[pattern];
const stop = (i: number) => net.stops[p.s[i]];
/** A B16 between two of its stops, that has served the first one. */
const bus = (last: number, share: number, more: Partial<Bus> = {}): Bus => ({
	id: `bus${last}`, routeId: b16.id, stopId: stop(last).id, sequence: last + 1, at: NOW,
	lat: stop(last).lat + (stop(last + 1).lat - stop(last).lat) * share, lon: stop(last).lon + (stop(last + 1).lon - stop(last).lon) * share, ...more,
});
const engine = (files: Parameters<typeof feeds>[0], now = () => NOW * 1000) => {
	const source = feeds({ "alerts.pb": empty(NOW), "tripupdates.pb": empty(NOW), ...files });
	return { tm: createTransmilenio({ fetch: source.fetch, now }), calls: source.calls };
};

test("decodes the recorded feeds of 30 December 2026", () => {
	const { vehicles, at: header } = decodeFeed(fixture("positions.pb"));
	assert.equal(header, RECORDED_AT);
	assert.equal(vehicles.length, 41);
	assert.deepEqual(vehicles[0], { id: "524010", trip: { tripId: "CE2DFG003.2.12783", startTime: undefined, startDate: "20261230", cancelled: false, routeId: "12783" }, lat: vehicles[0].lat, lon: vehicles[0].lon, bearing: undefined, speed: undefined, stopSequence: 13, stopId: "52653", at: 1798681593 });
	assert.ok(vehicles.every((v) => v.lat > 4.4 && v.lat < 4.9 && v.lon > -74.3 && v.lon < -73.9));
	const { trips } = decodeFeed(fixture("tripupdates.pb"));
	assert.deepEqual([trips.length, trips.filter((t) => t.cancelled).length], [60, 19]);
	assert.equal(decodeFeed(fixture("alerts.pb")).alerts.length, 6);
});

test("broken bytes are an error, never a hang", () => {
	const good = fixture("positions.pb");
	assert.throws(() => decodeFeed(new Uint8Array()));
	assert.throws(() => decodeFeed(new TextEncoder().encode("<html>Bad gateway</html>")));
	assert.throws(() => decodeFeed(good.subarray(0, good.length - 7)));
});

test("a bus is after the stop the feed names, and time runs forward from there", () => {
	const [halfway] = decodeFeed(positions(NOW, [bus(8, 0.5)])).vehicles;
	const t = track(net, halfway, NOW)!;
	assert.equal(net.patterns[t.pattern].s[t.next], p.s[9]);
	assert.ok(t.eta(t.next) > NOW && t.eta(t.next + 1) > t.eta(t.next));
	const near = track(net, decodeFeed(positions(NOW, [bus(8, 0.9)])).vehicles[0], NOW)!;
	assert.ok(near.eta(near.next) < t.eta(t.next), "closer means sooner");
	const here = track(net, decodeFeed(positions(NOW, [bus(8, 0)])).vehicles[0], NOW)!;
	assert.equal(net.patterns[here.pattern].s[here.next], p.s[8], "still at the stop");
});

test("arrivals mix live and scheduled and say which is which", async () => {
	const { tm } = engine({ "positions.pb": positions(NOW, [bus(7, 0.5), bus(10, 0.5)]) });
	const { arrivals, realtime } = await tm.arrivals(`stop:${stop(9).id}`, { route: "B16", limit: 20 });
	assert.equal(realtime.status, "live");
	const live = arrivals.filter((a) => a.basis === "live");
	assert.deepEqual(live.map((a) => a.vehicleId), ["bus7"], "the bus that already passed is not coming");
	assert.ok(arrivals.some((a) => a.basis === "scheduled"));
	assert.ok(arrivals.every((a, i) => i === 0 || a.min >= arrivals[i - 1].min));
	const { vehicles } = await tm.vehicles({ route: "B16" });
	assert.equal(vehicles.find((v) => v.id === "bus7")?.nextStopId, stop(8).id);
});

const ridesOf = (plan: Awaited<ReturnType<ReturnType<typeof createTransmilenio>["planTrip"]>>, routeId: string) =>
	plan.options.flatMap((option) => option.legs.flatMap((ride) => (ride.type === "ride" && ride.routeId === routeId ? [{ option, ride }] : [])));
const clockIn = (min: number) => new Date((NOW + min * 60 - 5 * 3600) * 1000).toISOString().slice(11, 16);

test("the live bus sets the departure, the arrival and the duration of the trip", async () => {
	const ask = (file: Uint8Array) => engine({ "positions.pb": file }).tm.planTrip({ origin: `stop:${stop(9).id}`, destination: `stop:${stop(12).id}`, maxTransfers: 0 });
	const plan = await ask(positions(NOW, [bus(8, 0.9)]));
	assert.equal(plan.realtime.status, "live");
	const [{ option, ride }] = ridesOf(plan, b16.id);
	assert.deepEqual([option.basis, ride.basis, ride.live?.[0].vehicleId], ["live", "live", "bus8"]);
	assert.ok(Math.abs(Date.parse(ride.live![0].at) / 1000 - at(DATE, ride.departs) / 1000) <= 30, "boards when the bus comes");
	assert.ok(ridesOf(await ask(empty(NOW)), b16.id).every((r) => r.ride.basis === "scheduled" && r.option.basis === "scheduled"), "no bus, no live times");
	// The same bus far behind: the plan does not promise the time of the timetable.
	const late = ridesOf(await ask(positions(NOW, [bus(1, 0.5)])), b16.id);
	assert.ok(late.every(({ ride: r }) => r.departs > clockIn(5)), JSON.stringify(late.map((r) => r.ride.departs)));
});

test("a trip that should be on the street and has no bus is not offered, unless its route has no buses in the feed", async () => {
	const scheduled = async (file: Uint8Array) => (await engine({ "positions.pb": file }).tm.arrivals(`stop:${stop(9).id}`, { route: b16.id, limit: 50 })).arrivals.filter((a) => a.basis === "scheduled").map((a) => a.min);
	const [some, none] = [await scheduled(positions(NOW, [bus(13, 0.5)])), await scheduled(empty(NOW))];
	assert.ok(none[0] < 10 && some[0] > none[0] && some.length < none.length, JSON.stringify({ some, none }));
});

test("SITP street buses are live at the stop and in the trip, like TransMilenio", async () => {
	const route = net.routeById("14071")!; // A610-H610
	const { s } = net.patterns[route.patterns[0]];
	const [from, next, board, alight] = [19, 20, 20, 28].map((i) => net.stops[s[i]]);
	const street: Bus = { id: "sitp", routeId: route.id, stopId: from.id, sequence: 20, at: NOW, lat: (from.lat + next.lat) / 2, lon: (from.lon + next.lon) / 2 };
	const { tm } = engine({ "positions.pb": positions(NOW, [street]) });
	const { arrivals } = await tm.arrivals(`stop:${board.id}`, { limit: 30 });
	assert.ok(arrivals.some((a) => a.vehicleId === "sitp" && a.system === "zonal" && a.basis === "live"));
	const plan = await tm.planTrip({ origin: `stop:${board.id}`, destination: `stop:${alight.id}`, date: DATE, time: "10:00" });
	assert.ok(ridesOf(plan, route.id).some(({ ride }) => ride.basis === "live" && ride.live?.[0].vehicleId === "sitp"), "the trip rides the live SITP bus");
});

test("an old feed is stale: nothing in it is shown as live", async () => {
	const { tm } = engine({ "positions.pb": positions(NOW - 600, [bus(7, 0.5, { at: NOW - 600 })]) });
	const { arrivals, realtime } = await tm.arrivals(`stop:${stop(9).id}`, { route: "B16" });
	assert.equal(realtime.status, "stale");
	assert.ok(arrivals.length > 0 && arrivals.every((a) => a.basis === "scheduled"));
	const plan = await tm.planTrip({ origin: "San Felipe", destination: "cc Santa Fe" });
	assert.equal(plan.realtime.status, "stale");
	assert.ok(plan.options.every((o) => o.legs.every((l) => l.type === "walk" || !l.live?.length)));
});

test("a bus silent for minutes is dropped from a fresh feed", async () => {
	const { tm } = engine({ "positions.pb": positions(NOW, [bus(7, 0.5, { at: NOW - 900 })]) });
	assert.equal((await tm.vehicles({ route: "B16" })).vehicles.length, 0);
});

test("requests are coalesced, cached 15 seconds, and one failure keeps the last good feed", async () => {
	let clock = NOW * 1000;
	let broken = false;
	const { tm, calls } = engine({ "positions.pb": () => { if (broken) throw new Error("down"); return positions(NOW, [bus(7, 0.5)]); } }, () => clock);
	const asked = () => calls.filter((c) => c === "positions.pb").length;
	await Promise.all([tm.vehicles(), tm.vehicles(), tm.vehicles()]);
	assert.equal(asked(), 1);
	clock += 14_000;
	await tm.vehicles();
	assert.equal(asked(), 1);
	clock += 2000;
	broken = true;
	assert.equal((await tm.vehicles()).vehicles.length, 1);
	assert.equal(asked(), 2);
	clock += 300_000;
	assert.equal((await tm.vehicles()).realtime.status, "stale");
});

test("alerts that ended are not in force", async () => {
	const alert = (id: string, from: number, to: number): [number, Parameters<typeof encode>[0]] => [2, [[1, id], [5, [[1, [[1, from], [2, to]]], [5, [[2, b16.id]]], [7, 4], [10, [[1, [[1, "Cierre\u001b[31m vía"]]]]]]]]];
	const feed = encode([[1, [[1, "2.0"], [3, NOW]]], alert("now", NOW - 100, NOW + 100), alert("over", NOW - 900, NOW - 100)]);
	const { tm } = engine({ "positions.pb": empty(NOW), "alerts.pb": feed });
	const { alerts } = await tm.alerts({ route: "B16" });
	assert.deepEqual(alerts.map((a) => a.id), ["now"]);
	assert.match(alerts[0].title, /Desvío en la ruta B16/);
	assert.ok(!alerts[0].text.includes("\u001b"));
});

test("Croma is only asked when the official feed is down, within a hard budget", async () => {
	let paid = 0;
	const fetch = (async (input: string | URL | Request) => {
		if (!String(input).startsWith("https://api.croma.run/")) throw new Error("down");
		paid++;
		return Response.json({ data: { live: true, as_of: new Date(NOW * 1000).toISOString(), arrivals: [{ route_id: b16.id, predicted_at: new Date((NOW + 240) * 1000).toISOString(), basis: "realtime" }, { route_id: b16.id, predicted_at: new Date((NOW + 60) * 1000).toISOString(), basis: "scheduled" }] } });
	}) as typeof globalThis.fetch;
	const tm = createTransmilenio({ fetch, now: () => NOW * 1000, cromaApiKey: "test", cromaMaxCallsPerDay: 1 });
	const first = await tm.arrivals(`stop:${stop(9).id}`, { route: "B16" });
	assert.equal(first.realtime.source, "croma");
	assert.deepEqual(first.arrivals.filter((a) => a.basis === "live").map((a) => a.min), [4]);
	await tm.arrivals(`stop:${stop(9).id}`, { route: "B16" });
	const other = await tm.arrivals(`stop:${stop(10).id}`, { route: "B16" });
	assert.equal(other.realtime.status, "unavailable");
	await tm.planTrip({ origin: "San Felipe", destination: "cc Santa Fe" });
	assert.equal(paid, 1);

	const healthy = createTransmilenio({ fetch: (async (input: string | URL | Request) => { if (String(input).includes("croma")) paid++; return new Response(Buffer.from(empty(NOW))); }) as typeof globalThis.fetch, now: () => NOW * 1000, cromaApiKey: "test" });
	await healthy.arrivals(`stop:${stop(9).id}`);
	assert.equal(paid, 1);
});

test("Croma is not paid again while it has no live data, and free answers do not use the budget", async () => {
	let now = NOW * 1000;
	let calls = 0;
	let reply = () => Response.json({ data: { live: false } });
	const croma = new Croma({ apiKey: "test", maxCallsPerDay: 2, now: () => now, fetch: (async () => { calls++; return reply(); }) as typeof globalThis.fetch });
	await croma.arrivals("1");
	await croma.arrivals("2");
	assert.equal(calls, 1, "paused after an answer that is not live");
	now += 5 * 60_000;
	reply = () => Response.json({ data: { live: true, arrivals: [] } }, { headers: { "X-Cache": "HIT" } });
	for (const id of ["3", "4", "5"]) assert.ok(await croma.arrivals(id));
	reply = () => Response.json({ data: { live: true, arrivals: [] } });
	assert.ok(await croma.arrivals("6"));
	assert.equal(await croma.arrivals("7"), undefined, "budget spent: two paid calls");
	assert.equal(calls, 5);
});

test("Croma works with only a key, as the web and the CLI create it", async () => {
	const fetch = (async (input: string | URL | Request) => {
		if (!String(input).startsWith("https://api.croma.run/")) throw new Error("down");
		return Response.json({ data: { live: true, arrivals: [] } });
	}) as typeof globalThis.fetch;
	assert.equal((await createTransmilenio({ fetch, cromaApiKey: "test" }).arrivals(`stop:${stop(9).id}`)).realtime.source, "croma");
});

test("Croma buses keep the time of their own position, and silent ones are dropped", async () => {
	const row = (vehicle_id: string, seconds: number) => ({ vehicle_id, route_id: b16.id, latitude: 4.7, longitude: -74.05, reported_at: new Date((NOW - seconds) * 1000).toISOString() });
	const croma = new Croma({ apiKey: "test", now: () => NOW * 1000, fetch: (async () => Response.json({ data: { live: true, vehicles: [row("fresh", 20), row("silent", 900)] } })) as typeof globalThis.fetch });
	assert.deepEqual((await croma.vehicles("B16"))?.vehicles.map((v) => [v.id, v.at]), [["fresh", new Date((NOW - 20) * 1000).toISOString()]]);
});

test("a rejected Croma key is not tried again", async () => {
	let calls = 0;
	const croma = new Croma({ apiKey: "bad", now: () => NOW * 1000, fetch: (async () => { calls++; return new Response("{}", { status: 401 }); }) as typeof globalThis.fetch });
	assert.equal(await croma.arrivals("1"), undefined);
	assert.equal(await croma.arrivals("2"), undefined);
	assert.equal(calls, 1);
});

test("after midnight a night bus belongs to the day before: cancelled it disappears, live it shows once", async () => {
	const now = at("2027-01-06", "00:01");
	const route = net.routeById("13279")!; // S43, its last trip leaves at 24:00
	const pattern = net.patterns[route.patterns.find((p) => Object.values(net.patterns[p].v).some((list) => list.includes(86_400)))!];
	const [first, second, third] = pattern.s.map((s) => net.stops[s]);
	const trip = [[2, "24:00:00"], [3, "20270105"], [5, route.id]] as [number, string][];
	const cancelled = encode([[1, [[1, "2.0"], [3, now / 1000]]], [2, [[1, "x"], [3, [[1, [...trip, [4, 3]]]]]]]]);
	const bus = positions(now / 1000, [{ id: "BUS1", routeId: route.id, stopId: first.id, lat: (first.lat + second.lat) / 2, lon: (first.lon + second.lon) / 2, at: now / 1000 - 5, sequence: 1, startTime: "24:00:00", startDate: "20270105" }]);
	const ask = async (files: Record<string, Uint8Array>) =>
		(await createTransmilenio({ now: () => now, fetch: feeds({ "positions.pb": empty(now / 1000), "tripupdates.pb": empty(now / 1000), "alerts.pb": empty(now / 1000), ...files }).fetch }).arrivals(`stop:${third.id}`, { route: route.code, limit: 50 })).arrivals.map((a) => a.basis);
	const planned = await ask({});
	assert.ok(planned.length >= 1);
	assert.equal((await ask({ "tripupdates.pb": cancelled })).length, planned.length - 1);
	// Asked at 23:50 the trip moves to the next day, and the cancelled buses of the night must stay out.
	const before = at("2027-01-05", "23:50");
	const hms = (t: number) => [t / 3600, (t / 60) % 60, t % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
	const starts = [...new Set(route.patterns.flatMap((p) => Object.values(net.patterns[p].v).flat()))].filter((t) => t >= 22 * 3600);
	const evening = createTransmilenio({ now: () => before, fetch: feeds({
		"positions.pb": empty(before / 1000), "alerts.pb": empty(before / 1000),
		"tripupdates.pb": encode([[1, [[1, "2.0"], [3, before / 1000]]], ...starts.map((t): [number, [number, string | [number, [number, string | number][]][]][]] => [2, [[1, `x${t}`], [3, [[1, [[2, hms(t)], [3, "20270105"], [5, route.id], [4, 3]]]]]]])]),
	}).fetch });
	const next = await evening.planTrip({ origin: `stop:${third.id}`, destination: `stop:${net.stops[pattern.s.at(-1)!].id}`, maxTransfers: 0 });
	assert.ok(!next.options.some((o) => o.legs.some((l) => l.type === "ride" && l.routeId === route.id && l.departs < "02:00")), "a cancelled night bus is in the plan");
	const live = await ask({ "positions.pb": bus });
	assert.equal(live.length, planned.length);
	assert.equal(live.filter((basis) => basis === "live").length, 1);
});
