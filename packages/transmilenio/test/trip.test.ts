import assert from "node:assert/strict";
import { test } from "node:test";
import type { RideLeg, TripOption, TripPlan } from "../src/contract.ts";
import { createTransmilenio } from "../src/index.ts";
import { Network } from "../src/network.ts";
import { departuresOf } from "../src/router.ts";
import { at, empty, feeds } from "./helpers.ts";

const now = at("2027-01-19", "12:00");
const tm = createTransmilenio({ fetch: feeds({}).fetch, now: () => now });
const WEEKDAY = "2027-01-20";
const SUNDAY = "2027-01-24";
const HOLIDAY = "2027-01-01"; // a Friday
const golden = { origin: "San Felipe", destination: "Centro Comercial Santa Fe" };
const rides = (o: TripOption) => o.legs.filter((l): l is RideLeg => l.type === "ride");
const min = (time: string) => +time.slice(0, 2) * 60 + +time.slice(3);

/** What must be true of any plan. */
function check(plan: TripPlan) {
	assert.ok(plan.options.length > 0, "no options");
	assert.equal(plan.options.filter((o) => o.recommended).length, 1);
	assert.equal(new Set(plan.options.map((o) => o.id)).size, plan.options.length);
	for (const o of plan.options) {
		assert.equal((min(o.arrives) - min(o.departs) + 1440) % 1440, o.durationMin);
		assert.equal(o.transfers, Math.max(0, rides(o).length - 1));
		for (const [i, leg] of o.legs.entries()) {
			assert.ok(!(leg.type === "walk" && o.legs[i + 1]?.type === "walk"), "two walks in a row");
			if (leg.type !== "ride") continue;
			assert.equal(leg.stops[0].id, leg.board.id);
			assert.equal(leg.stops.at(-1)!.id, leg.alight.id);
			assert.ok(leg.geometry.length > 1);
			assert.equal(leg.live, undefined, "a trip outside the live window has no live data");
		}
	}
	assert.equal(plan.attribution.length, 2);
}

test("golden case: San Felipe to the mall, direct and without a long walk", async () => {
	const plan = await tm.planTrip({ ...golden, date: WEEKDAY, time: "10:00" });
	check(plan);
	assert.match(plan.destination.name, /Santaf[eé]/);
	assert.ok(plan.destination.lat > 4.75);
	const best = plan.options[0];
	assert.ok(best.recommended && best.durationMin <= 60 && best.transfers <= 1 && best.walkMin <= 25, JSON.stringify([best.durationMin, best.transfers, best.walkMin]));
	assert.ok(plan.options.some((o) => o.transfers === 0), "a direct bus exists");
	assert.ok(plan.options.every((o) => o.durationMin <= best.durationMin * 1.8), "no absurd options");
	assert.equal(plan.realtime.status, "unavailable");
	assert.ok(plan.notices.some((n) => /programados/.test(n)));
});

test("golden case backwards", async () => {
	const plan = await tm.planTrip({ origin: golden.destination, destination: golden.origin, date: WEEKDAY, time: "10:00" });
	check(plan);
	assert.ok(plan.origin.lat > 4.75 && plan.options[0].durationMin <= 60 && plan.options[0].walkMin <= 25);
});

test("Sunday and holiday use their own timetable", async () => {
	const ask = async (date: string) => { const p = await tm.planTrip({ ...golden, date, time: "10:00" }); check(p); return p.options.map((o) => `${o.departs}-${o.arrives} ${rides(o).map((r) => r.route)}`).join("; "); };
	const [weekday, sunday, holiday] = await Promise.all([WEEKDAY, SUNDAY, HOLIDAY].map(ask));
	assert.equal(holiday, sunday);
	assert.notEqual(weekday, sunday);
});

test("after midnight the buses of the night before still count", async () => {
	const plan = await tm.planTrip({ origin: "Portal Norte", destination: "Calle 100", date: WEEKDAY, time: "00:05" });
	check(plan);
	assert.ok(plan.options.every((o) => !o.date), "same service night");
});

test("no more service: the first trip of the next day, and it says so", async () => {
	const plan = await tm.planTrip({ ...golden, trunkOnly: true, date: SUNDAY, time: "23:58" });
	check(plan);
	assert.ok(plan.options.every((o) => o.date === "2027-01-25"));
	assert.ok(plan.notices.some((n) => /Ya no hay buses.*lunes/.test(n)), plan.notices.join());
});

test("before the first bus it says when service starts", async () => {
	const plan = await tm.planTrip({ ...golden, trunkOnly: true, date: WEEKDAY, time: "02:30" });
	check(plan);
	assert.ok(plan.notices.some((n) => /todavía no hay servicio/.test(n)), plan.notices.join());
});

test("transfers and trunk limits are respected", async () => {
	const ask = { origin: "Portal Usme", destination: "Suba", date: WEEKDAY, time: "08:00" };
	const direct = await tm.planTrip({ ...ask, maxTransfers: 0 });
	assert.ok(direct.options.every((o) => o.transfers === 0));
	const trunk = await tm.planTrip({ ...ask, trunkOnly: true });
	check(trunk);
	assert.ok(trunk.options.every((o) => rides(o).every((r) => ["trunk", "dual", "cable"].includes(r.system))));
});

test("random trips across the city keep every rule", async () => {
	const names = ["Portal Américas", "Unicentro", "Museo del Oro", "Kennedy", "Usaquén", "Fontibón", "Portal Tunal", "Mirador del Paraíso", "Universidad Nacional", "Engativá", "4.6097,-74.0817"];
	for (const [i, origin] of names.entries()) {
		const plan = await tm.planTrip({ origin, destination: names[(i + 4) % names.length], date: WEEKDAY, time: ["06:30", "12:10", "17:45"][i % 3] });
		check(plan);
	}
});

test("next door is a walk, not a bus", async () => {
	const plan = await tm.planTrip({ origin: "4.6668,-74.0530", destination: "4.6675,-74.0535", date: WEEKDAY, time: "10:00" });
	assert.deepEqual(plan.options.map((o) => o.legs.map((l) => l.type)), [["walk"]]);
});

test("bad dates and times explain themselves", async () => {
	for (const [bad, code] of [[{ date: "2027-02-30" }, "invalid_input"], [{ date: "mañana" }, "invalid_input"], [{ time: "25:00" }, "invalid_input"], [{ date: "2035-01-01" }, "out_of_range"]] as const)
		await assert.rejects(tm.planTrip({ ...golden, ...bad }), { name: "TripError", code });
});

test("with the live feeds down the schedule still answers, and is never called live", async () => {
	const down = createTransmilenio({ fetch: feeds({}).fetch, now: () => at(WEEKDAY, "10:00") });
	const plan = await down.planTrip(golden);
	assert.equal(plan.realtime.status, "unavailable");
	assert.ok(plan.options.length && plan.options.every((o) => rides(o).every((r) => !r.live?.length)));
	assert.ok(plan.notices.some((n) => /No hay datos en vivo/.test(n)));
	const board = await down.arrivals("Avenida Chile");
	assert.ok(board.arrivals.length > 0 && board.arrivals.every((a) => a.basis === "scheduled"));
});

test("route and network list real stops and stations", async () => {
	const route = await tm.route("b16");
	assert.equal(route.route, "B16");
	assert.ok(route.directions[0].stops.length > 5 && route.directions[0].geometry.length > 5);
	await assert.rejects(tm.route("ZZ9"), { code: "route_not_found" });
	const { stations, routes } = await tm.network();
	assert.ok(stations.length > 100 && routes.length > 500 && routes.every((r) => /^#[0-9a-f]{6}$/i.test(r.color)));
});

test("an empty live feed is live data with no buses", async () => {
	const seconds = at(WEEKDAY, "10:00") / 1000;
	const quiet = createTransmilenio({ fetch: feeds({ "positions.pb": empty(seconds), "alerts.pb": empty(seconds), "tripupdates.pb": empty(seconds) }).fetch, now: () => seconds * 1000 });
	const plan = await quiet.planTrip(golden);
	assert.equal(plan.realtime.status, "live");
	assert.ok(plan.options.every((o) => rides(o).every((r) => r.live?.length === 0)));
});

test("no trip at all is an answer, not a crash", async () => {
	const plan = await tm.planTrip({ origin: "Usme Centro", destination: "Unicentro", maxTransfers: 0, date: WEEKDAY, time: "10:00" });
	assert.deepEqual(plan.options, []);
	assert.ok(plan.notices.some((n) => /No encontré buses/.test(n)), plan.notices.join());
	await assert.rejects(tm.planTrip({ origin: "Portal Norte", destination: "Portal Norte" }), { code: "invalid_input" });
});

test("at night it says when to leave, not to wait hours at a stop, and the first departure is the first", async () => {
	for (const [destination, time] of [["Unicentro", "00:30"], ["Portal Usme", "23:10"]]) {
		const plan = await tm.planTrip({ origin: "Portal Norte", destination, date: WEEKDAY, time });
		check(plan);
		assert.ok(plan.options[0].waitMin < 45, `${plan.options[0].waitMin} min waiting`);
		assert.equal(/primero sale .*a las (\d\d:\d\d)/.exec(plan.notices.join("\n"))?.[1], plan.options.map((o) => o.departs).sort()[0]);
	}
});

test("a holiday the feed does not list yet uses the last holiday's timetable and says so", async () => {
	const trip = { origin: "Portal Norte", destination: "Portal Usme", time: "05:00" };
	const [reyes, listed] = [await tm.planTrip({ ...trip, date: "2027-01-11" }), await tm.planTrip({ ...trip, date: HOLIDAY })];
	assert.deepEqual(reyes.options.map((o) => o.id), listed.options.map((o) => o.id));
	assert.ok(reyes.notices.some((n) => /festivo/.test(n)));
	assert.ok(!listed.notices.some((n) => /festivo/.test(n)));
	const holiday = createTransmilenio({ fetch: feeds({}).fetch, now: () => at("2027-01-11", "10:00") });
	assert.match((await holiday.arrivals("Portal Norte")).notice ?? "", /festivo/);
});

test("a trip keeps its own running time from the official timetable", () => {
	// Weekday A610-H610 of 15:13 in GTFS_20261230: stop 132 at 19:52:53. With hourly averages it was 40 minutes early.
	const net = Network.load();
	const p = net.routeById("14071")!.patterns.map((i) => net.patterns[i]).find((x) => x.v["1"]?.includes(54_780) && net.stops[x.s[131]]?.id === "52498")!;
	const trip = departuresOf(p, { active: ["1"] }).fixed.find((x) => x.start === 54_780)!;
	assert.ok(Math.abs(trip.start + p.t[131] * trip.factor - 71_573) < 5);
});
