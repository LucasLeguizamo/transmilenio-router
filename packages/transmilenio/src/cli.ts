#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { createTransmilenio } from "./index.ts";
import { routeSummary, tripSummary } from "./summary.ts";
import { alertsView, arrivalsView, clean, placesView, type Style, tripView, vehiclesView } from "./terminal.ts";
import { routeText } from "./text-output.ts";

const HELP = `transmilenio: cómo llegar en TransMilenio y SITP, con buses en vivo

Uso
  transmilenio ruta "<origen>" "<destino>"   Planea un viaje
  transmilenio llegadas "<estación>"         Próximos buses en una estación o paradero
  transmilenio buses <ruta>                  Dónde están los buses de una ruta
  transmilenio recorrido <ruta>              Paradas y sentidos de una ruta
  transmilenio alertas                       Avisos vigentes del servicio
  transmilenio lugares "<texto>"             Busca un lugar y su id
  transmilenio mcp                           Servidor MCP por stdio, para asistentes

También puedes escribir tm en vez de transmilenio.

Opciones
  --fecha AAAA-MM-DD    ruta: día del viaje (hoy)
  --hora HH:MM          ruta: hora de salida (ahora)
  --opcion N            ruta: opción que quieres ver en detalle (1)
  --transbordos N       ruta: máximo de transbordos, de 0 a 3 (3)
  --troncal             ruta: solo estaciones, sin buses de calle
  --sin-en-vivo         ruta: consulta solo horarios programados
  --paradero TEXTO      alertas: estación o paradero
  --resumen             ruta: con --json, omite geometría y paradas intermedias
  --ruta CÓDIGO         llegadas, alertas: solo esa ruta
  --limite N            llegadas (1-50), lugares (1-20): cuántos resultados
  --watch               llegadas, buses: actualiza cada 15 segundos
  --json                Respuesta en JSON
  -h, --help            Esta ayuda
  -v, --version         Versión

Ejemplos
  tm ruta "San Felipe" "Centro Comercial Santa Fe"
  tm ruta "Calle 76 con Carrera 20" "Aeropuerto El Dorado" --hora 06:30
  tm llegadas "Avenida Chile" --ruta B16 --watch

Datos: TransMilenio S.A. (CC-BY-SA-4.0) y colaboradores de OpenStreetMap (ODbL). Proyecto no oficial.`;

/** Wrong command line: exit code 2. Anything that fails while running: 1. */
class UsageError extends Error {}

const OPTIONS = {
	fecha: { type: "string" }, hora: { type: "string" }, opcion: { type: "string" }, transbordos: { type: "string" }, troncal: { type: "boolean" },
	"sin-en-vivo": { type: "boolean" }, resumen: { type: "boolean" }, paradero: { type: "string" },
	ruta: { type: "string" }, limite: { type: "string" }, watch: { type: "boolean" }, json: { type: "boolean" },
	help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
} as const;
/** Operands and options of each command. */
const COMMANDS: Record<string, { operands: string[]; options: (keyof typeof OPTIONS)[] }> = {
	ruta: { operands: ["<origen>", "<destino>"], options: ["fecha", "hora", "opcion", "transbordos", "troncal", "sin-en-vivo", "resumen"] },
	llegadas: { operands: ["<estación>"], options: ["ruta", "limite", "watch"] },
	buses: { operands: ["<ruta>"], options: ["watch"] },
	recorrido: { operands: ["<ruta>"], options: [] },
	alertas: { operands: [], options: ["ruta", "paradero"] },
	lugares: { operands: ["<texto>"], options: ["limite"] },
	mcp: { operands: [], options: [] },
};

function parse() {
	try {
		return parseArgs({ options: OPTIONS, allowPositionals: true });
	} catch (error) {
		const option = /'(-[^' ]+)/.exec((error as Error).message)?.[1];
		throw new UsageError(option ? `No entiendo la opción ${option}, o le falta su valor.` : "No entiendo esas opciones.");
	}
}

function integer(value: string | undefined, name: string, min: number, max: number): number | undefined {
	if (value === undefined) return undefined;
	const n = Number(value);
	if (!/^\d+$/.test(value) || n < min || n > max) throw new UsageError(`--${name} debe ser un número entre ${min} y ${max}.`);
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
	if (values.help || name === "help" || name === "ayuda") return console.log(HELP);
	if (!name) throw new UsageError("Falta el comando.");
	const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
	if (!command) throw new UsageError(`No existe el comando "${clean(name)}".`);
	if (operands.length !== command.operands.length || operands.some((o) => !o.trim())) throw new UsageError(`Uso: transmilenio ${[name, ...command.operands].join(" ")}${operands.length > command.operands.length && command.operands.length ? '. Escribe entre comillas los nombres con espacios' : ""}`);
	for (const option of Object.keys(values) as (keyof typeof OPTIONS)[]) if (option !== "json" && !command.options.includes(option)) throw new UsageError(`La opción --${option} no sirve con ${name}.`);

	if (values.resumen && !values.json) throw new UsageError("--resumen requiere --json.");

	const tm = createTransmilenio({ cromaApiKey: process.env.CROMA_API_KEY || undefined });
	if (name === "mcp") {
		const [{ serveStdio }, { createMcpServer }] = await Promise.all([import("@modelcontextprotocol/server/stdio"), import("./mcp.ts")]);
		serveStdio(() => createMcpServer(tm), { onerror: (error) => console.error("[transmilenio]", error.message) });
		return;
	}

	const out = style();
	const limit = integer(values.limite, "limite", 1, name === "lugares" ? 20 : 50);
	const [first, second] = operands;
	/** Runs the command once: the contract object and its terminal view. */
	const run = async (): Promise<[data: unknown, view: string]> => {
		switch (name) {
			case "ruta": {
				const selected = (integer(values.opcion, "opcion", 1, 9) ?? 1) - 1;
				const plan = await tm.planTrip({ origin: first, destination: second, date: values.fecha, time: values.hora, maxTransfers: integer(values.transbordos, "transbordos", 0, 3), trunkOnly: values.troncal, live: values["sin-en-vivo"] ? false : undefined });
				if (selected && selected >= plan.options.length) throw new UsageError(`Este viaje solo tiene ${plan.options.length} opciones.`);
				if (!plan.options.length) process.exitCode = 1;
				return [values.resumen ? tripSummary(plan) : plan, values.json ? "" : tripView(plan, out, selected)];
			}
			case "llegadas": {
				const result = await tm.arrivals(first, { route: values.ruta, limit });
				return [result, values.json ? "" : arrivalsView(result, out)];
			}
			case "buses": {
				const result = await tm.vehicles({ route: first });
				if (result.realtime.status === "unavailable") process.exitCode = 1;
				if (values.json) return [result, ""];
				const { directions } = await tm.route(first);
				return [result, vehiclesView(first, result, new Map(directions.flatMap((d) => d.stops.map((s) => [s.id, s.name]))), out)];
			}
			case "recorrido": {
				const result = routeSummary(await tm.route(first));
				return [result, routeText(result).split("\n").map(clean).join("\n")];
			}
			case "alertas": {
				const result = await tm.alerts({ route: values.ruta, stop: values.paradero });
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
	if (usage && !json) console.error("Mira la ayuda con: transmilenio --help");
	process.exitCode = usage ? 2 : 1;
});
