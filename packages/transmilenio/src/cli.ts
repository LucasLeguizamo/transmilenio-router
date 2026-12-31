#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { createTransmilenio } from "./index.ts";
import { routeSummary, tripSummary } from "./summary.ts";
import { alertsView, arrivalsView, clean, placesView, type Style, tripView, vehiclesView } from "./terminal.ts";
import { routeText } from "./text-output.ts";

const HELP = `transmilenio: trips on TransMilenio and SITP (Bogotá), with live buses

Usage
  transmilenio trip "<origin>" "<destination>"   Plan a trip
  transmilenio arrivals "<stop>"                 Next buses at a station or stop
  transmilenio buses <route>                     Where the buses of a route are
  transmilenio route <route>                     Stops and directions of a route
  transmilenio alerts                            Service alerts in force
  transmilenio places "<text>"                   Find a place and its id
  transmilenio mcp                               MCP server over stdio, for assistants

You can also type tm instead of transmilenio. Answers are in Spanish.

Options
  --date YYYY-MM-DD     trip: day of the trip (today)
  --time HH:MM          trip: departure time (now)
  --option N            trip: option to show in detail (1)
  --max-transfers N     trip: from 0 to 3 (3)
  --trunk-only          trip: stations only, no street buses
  --no-live             trip: schedules only
  --summary             trip: with --json, leave out geometry and intermediate stops
  --stop TEXT           alerts: station or stop
  --route CODE          arrivals, alerts: only this route
  --limit N             arrivals (1-50), places (1-20): how many results
  --watch               arrivals, buses: refresh every 15 seconds
  --json                Answer in JSON
  -h, --help            This help
  -v, --version         Version

Examples
  tm trip "San Felipe" "Centro Comercial Santa Fe"
  tm trip "Calle 76 con Carrera 20" "Aeropuerto El Dorado" --time 06:30
  tm arrivals "Avenida Chile" --route B16 --watch

Data: TransMilenio S.A. (CC-BY-SA-4.0) and OpenStreetMap contributors (ODbL). Unofficial project.`;

/** Wrong command line: exit code 2. Anything that fails while running: 1. */
class UsageError extends Error {}

const OPTIONS = {
	date: { type: "string" }, time: { type: "string" }, option: { type: "string" }, "max-transfers": { type: "string" }, "trunk-only": { type: "boolean" },
	"no-live": { type: "boolean" }, summary: { type: "boolean" }, stop: { type: "string" },
	route: { type: "string" }, limit: { type: "string" }, watch: { type: "boolean" }, json: { type: "boolean" },
	help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
} as const;
/** Operands and options of each command. */
const COMMANDS: Record<string, { operands: string[]; options: (keyof typeof OPTIONS)[] }> = {
	trip: { operands: ["<origin>", "<destination>"], options: ["date", "time", "option", "max-transfers", "trunk-only", "no-live", "summary"] },
	arrivals: { operands: ["<stop>"], options: ["route", "limit", "watch"] },
	buses: { operands: ["<route>"], options: ["watch"] },
	route: { operands: ["<route>"], options: [] },
	alerts: { operands: [], options: ["route", "stop"] },
	places: { operands: ["<text>"], options: ["limit"] },
	mcp: { operands: [], options: [] },
};

function parse() {
	try {
		return parseArgs({ options: OPTIONS, allowPositionals: true });
	} catch (error) {
		const option = /'(-[^' ]+)/.exec((error as Error).message)?.[1];
		throw new UsageError(option ? `Unknown option ${option}, or its value is missing.` : "Unknown options.");
	}
}

function integer(value: string | undefined, name: string, min: number, max: number): number | undefined {
	if (value === undefined) return undefined;
	const n = Number(value);
	if (!/^\d+$/.test(value) || n < min || n > max) throw new UsageError(`--${name} must be a number from ${min} to ${max}.`);
	return n;
}

function style(): Style {
	const { NO_COLOR, FORCE_COLOR } = process.env;
	const plain = NO_COLOR ? true : FORCE_COLOR ? FORCE_COLOR === "0" : !process.stdout.isTTY;
	const depth = plain ? 1 : process.stdout.isTTY ? process.stdout.getColorDepth() : FORCE_COLOR === "3" ? 24 : 8;
	return { depth, width: Math.max(40, Math.min(process.stdout.columns ?? 100, 100)) };
}

async function main() {
	const { values, positionals } = parse();
	const version = () => (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
	if (values.version) return console.log(version());
	const [name, ...operands] = positionals;
	if (values.help || name === "help") return console.log(HELP);
	if (!name) throw new UsageError("Missing command.");
	const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
	if (!command) throw new UsageError(`Unknown command "${clean(name)}".`);
	if (operands.length !== command.operands.length || operands.some((o) => !o.trim())) throw new UsageError(`Usage: transmilenio ${[name, ...command.operands].join(" ")}${operands.length > command.operands.length && command.operands.length ? '. Put names with spaces in quotes' : ""}`);
	for (const option of Object.keys(values) as (keyof typeof OPTIONS)[]) if (option !== "json" && !command.options.includes(option)) throw new UsageError(`--${option} does not work with ${name}.`);

	if (values.summary && !values.json) throw new UsageError("--summary needs --json.");

	const tm = createTransmilenio({ cromaApiKey: process.env.CROMA_API_KEY || undefined });
	if (name === "mcp") {
		const [{ serveStdio }, { createMcpServer }] = await Promise.all([import("@modelcontextprotocol/server/stdio"), import("./mcp.ts")]);
		serveStdio(() => createMcpServer(tm), { onerror: (error) => console.error("[transmilenio]", error.message) });
		return;
	}

	const out = style();
	const limit = integer(values.limit, "limit", 1, name === "places" ? 20 : 50);
	const [first, second] = operands;
	/** Runs the command once: the contract object and its terminal view. */
	const run = async (): Promise<[data: unknown, view: string]> => {
		switch (name) {
			case "trip": {
				const selected = (integer(values.option, "option", 1, 9) ?? 1) - 1;
				const plan = await tm.planTrip({ origin: first, destination: second, date: values.date, time: values.time, maxTransfers: integer(values["max-transfers"], "max-transfers", 0, 3), trunkOnly: values["trunk-only"], live: values["no-live"] ? false : undefined });
				if (selected && selected >= plan.options.length) throw new UsageError(`This trip has only ${plan.options.length} options.`);
				if (!plan.options.length) process.exitCode = 1;
				return [values.summary ? tripSummary(plan) : plan, values.json ? "" : tripView(plan, out, selected)];
			}
			case "arrivals": {
				const result = await tm.arrivals(first, { route: values.route, limit });
				return [result, values.json ? "" : arrivalsView(result, out)];
			}
			case "buses": {
				const result = await tm.vehicles({ route: first });
				if (result.realtime.status === "unavailable") process.exitCode = 1;
				if (values.json) return [result, ""];
				const { directions } = await tm.route(first);
				return [result, vehiclesView(first, result, new Map(directions.flatMap((d) => d.stops.map((s) => [s.id, s.name]))), out)];
			}
			case "route": {
				const result = routeSummary(await tm.route(first));
				return [result, routeText(result).split("\n").map(clean).join("\n")];
			}
			case "alerts": {
				const result = await tm.alerts({ route: values.route, stop: values.stop });
				if (result.realtime.status === "unavailable") process.exitCode = 1;
				return [result, values.json ? "" : alertsView(result, out)];
			}
			default: {
				const list = await tm.searchPlaces(first, limit);
				if (!list.length) process.exitCode = 1;
				return [list, values.json ? "" : placesView(first, list, out)];
			}
		}
	};

	if (values.watch) process.once("SIGINT", () => process.exit(0));
	while (true) {
		const [data, view] = await run();
		if (values.json) console.log(JSON.stringify(data, null, values.watch ? undefined : 2));
		else console.log(`${values.watch && process.stdout.isTTY ? "\x1b[H\x1b[2J" : ""}${view}`);
		if (!values.watch) return;
		process.exitCode = 0;
		if (!values.json && process.stdout.isTTY) console.log("\nSe actualiza cada 15 segundos. Ctrl+C para salir.");
		await sleep(15_000);
	}
}

// `tm ... | head` closes the pipe early: that is not an error.
process.stdout.on("error", (error: NodeJS.ErrnoException) => process.exit(error.code === "EPIPE" ? 0 : 1));
main().catch((error: unknown) => {
	const usage = error instanceof UsageError || (error instanceof Error && "code" in error && error.code === "invalid_input");
	const known = usage || (error instanceof Error && error.name === "TripError");
	const message = known ? clean((error as Error).message) : "Algo falló de nuestro lado. Intenta de nuevo en un momento.";
	const json = process.argv.slice(2).includes("--json");
	if (json) console.error(JSON.stringify({ code: error instanceof Error && "code" in error && known ? error.code : usage ? "invalid_input" : "internal_error", message }));
	else console.error(message);
	if (!known && process.env.DEBUG) console.error(error);
	if (usage && !json) console.error("See transmilenio --help");
	process.exitCode = usage ? 2 : 1;
});
