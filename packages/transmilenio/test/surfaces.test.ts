import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { getToolUiResourceUri, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/app-bridge";
import type { TripPlan } from "../src/contract.ts";
import { createTransmilenio } from "../src/index.ts";
import { arrivalsView, tripView, vehiclesView } from "../src/terminal.ts";
import { tripText } from "../src/text-output.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const OFFLINE = ["--import", new URL("./no-network.mjs", import.meta.url).href, CLI];
const cli = (...args: string[]) => spawnSync(process.execPath, [...OFFLINE, ...args], { encoding: "utf8", env: { PATH: process.env.PATH } });
const golden = { origin: "San Felipe", destination: "Centro Comercial Santa Fe", date: "2027-01-20", time: "10:00" };
const goldenArgs = ["trip", golden.origin, golden.destination, "--date", golden.date, "--time", golden.time];

test("MCP over stdio: tools, a trip, an ambiguous place, an error and the views", async () => {
	const client = new Client({ name: "test", version: "1.0.0" });
	await client.connect(new StdioClientTransport({ command: process.execPath, args: [...OFFLINE, "mcp"], stderr: "ignore" }));
	try {
		const { tools } = await client.listTools();
		assert.deepEqual(tools.map((t) => t.name), ["plan_trip", "search_places", "stop_arrivals", "live_buses", "service_alerts", "route_info"]);
		assert.ok(tools.every((t) => t.annotations?.readOnlyHint && t.outputSchema && t.description));

		// The client checks structuredContent against the output schema.
		const trip = await client.callTool({ name: "plan_trip", arguments: golden });
		const plan = trip.structuredContent as unknown as TripPlan;
		const text = (trip.content[0] as { text: string }).text;
		assert.ok(plan.destination.lat > 4.75);
		assert.match(text, /Origen: .*\[(?:poi|stop):/);
		assert.match(text, /horarios del itinerario programados/i);
		assert.ok(text.indexOf("Si el destino") < text.indexOf("Recomendada"));
		assert.match(text, /Recomendada: \d+ min/);
		assert.match(text, /Si el destino es otro lugar[\s\S]*\[poi:/);
		assert.ok(!JSON.stringify(plan).includes("geometry"), "geometry is for the view");
		assert.ok(JSON.stringify(plan).length < 12_000);
		assert.ok((trip._meta as { "transmilenio/plan": TripPlan })["transmilenio/plan"].options[0].legs[0].geometry);

		const again = await client.callTool({ name: "plan_trip", arguments: { ...golden, destination: plan.destination.id } });
		assert.deepEqual((again.structuredContent as unknown as TripPlan).destinationAlternatives, []);

		const board = await client.callTool({ name: "stop_arrivals", arguments: { stop: "Avenida Chile" } });
		assert.equal((board.structuredContent as { realtime: { status: string } }).realtime.status, "unavailable");

		const unknown = await client.callTool({ name: "plan_trip", arguments: { ...golden, origin: "zzqqxx" } });
		assert.ok(unknown.isError);
		assert.match((unknown.content[0] as { text: string }).text, /\[place_not_found\].*No encontré/);

		const route = await client.callTool({ name: "route_info", arguments: { route: "B18" } });
		assert.ok(!route.isError);
		assert.ok(!JSON.stringify(route.structuredContent).includes("geometry"));
		assert.match((route.content[0] as { text: string }).text, /Calle 72/);
		assert.match((route.content[0] as { text: string }).text, /Algunas variantes pueden pasar por otras paradas/);

		const { resources } = await client.listResources();
		assert.equal(resources.length, 2);
		for (const tool of tools) {
			const uri = getToolUiResourceUri(tool);
			if (!uri) continue;
			const [view] = (await client.readResource({ uri })).contents as { mimeType: string; text: string }[];
			assert.equal(view.mimeType, RESOURCE_MIME_TYPE);
			assert.match(view.text, /default-src 'none'/);
			const [sdk, own, ...more] = [...view.text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
			assert.ok(sdk.includes("ui/initialize") && own.includes("McpApps.App") && !more.length, "the official SDK, then our code");
			assert.ok(!/(?:src|href)=|innerHTML|insertAdjacentHTML|https?:\/\/(?!www\.w3\.org)/.test(view.text.replace(sdk, () => "")), "self-contained and built without HTML strings");
		}
	} finally {
		await client.close();
	}
});

test("CLI: a trip as text and as JSON", () => {
	const text = cli(...goldenArgs);
	assert.equal(text.status, 0, text.stderr);
	assert.match(text.stdout, /Centro Comercial Santafé/);
	assert.match(text.stdout, /¿Vas a otro lugar\?/);
	assert.ok(!text.stdout.includes("\u001b"), "no colors in a pipe");
	const json = JSON.parse(cli(...goldenArgs, "--json").stdout) as TripPlan;
	assert.ok(json.options[0].legs.length && json.destinationAlternatives.length);
	const compact = cli(...goldenArgs, "--json", "--summary", "--no-live");
	assert.equal(compact.status, 0, compact.stderr);
	assert.ok(!compact.stdout.includes("geometry"));
	assert.ok(compact.stdout.includes("stopCount"));
	assert.ok(compact.stdout.length < JSON.stringify(json).length);
	const unknown = cli("trip", "zzqqxx", golden.destination, "--json");
	assert.equal(JSON.parse(unknown.stderr).code, "place_not_found");
	const route = cli("route", "B18", "--json");
	assert.equal(route.status, 0, route.stderr);
	assert.ok(JSON.parse(route.stdout).directions[0].stops.length);
	const { routes } = JSON.parse(cli("arrivals", "Calle 72", "--json", "--limit", "1").stdout) as { routes: { route: string; headsign: string }[] };
	assert.ok(routes.some((r) => r.route === "B18") && new Set(routes.map((r) => `${r.route}>${r.headsign}`)).size === routes.length, "every route of the station, once per direction");
});

test("CLI: exit codes, and problems go to stderr", () => {
	for (const [args, status] of [[[], 2], [["ruta"], 2], [["trip", "a"], 2], [["trip", "a", "b", "--watch"], 2], [["arrivals", "x", "--limit", "0"], 2], [["--foo"], 2], [["toString"], 2], [["buses", "ZZ9"], 1], [["alerts"], 1], [["--help"], 0]] as const) {
		const run = cli(...args);
		assert.equal(run.status, status, `${args.join(" ")}: ${run.stderr}`);
		if (status === 2) assert.ok(!run.stdout && run.stderr, args.join(" "));
	}
});

test("terminal views fit the width, and feed text cannot control the terminal", async () => {
	const plan = await createTransmilenio().planTrip(golden);
	const hostile = structuredClone(plan);
	hostile.destination.name = "Mall\u001b[2J\u0007\r\nfake";
	// biome-ignore lint/suspicious/noControlCharactersInRegex: colors are stripped to measure the text
	const bare = tripView(hostile, { depth: 24, width: 60 }).replace(/\x1b\[[\d;]*m/g, "");
	for (const control of ["\u001b", "\u0007", "\r"]) assert.ok(!bare.includes(control));
	assert.ok(tripView(plan, { depth: 24, width: 80 }).includes("\u001b[1;48;2;"));
	assert.ok(!tripView(plan, { depth: 1, width: 80 }).includes("\u001b"));
	assert.match(tripText(plan), /TransMilenio S\.A\. \(CC-BY-SA-4\.0\)/);
	assert.match(vehiclesView("B18", { vehicles: [], realtime: { status: "stale" } }, new Map(), { depth: 1, width: 80 }), /atrasados/);
	const stop = { id: "1", name: "X", lat: 0, lon: 0 };
	assert.match(arrivalsView({ stop, arrivals: [], routes: [], realtime: { status: "unavailable" }, alternatives: [] }, { depth: 1, width: 80 }), /sin datos en vivo[\s\S]*No hay buses/);
});
