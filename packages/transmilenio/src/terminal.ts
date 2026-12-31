// Terminal views of the contract objects. Pure functions: value in, text out.
import type { Alert, Freshness, Place, RideLeg, StopRef, Transmilenio, TripOption, TripPlan, Vehicle } from "./contract.ts";
import { alertsText, hour, LABELS, plural, stopRoutes, vehiclesText, wait, where } from "./text-output.ts";

export interface Style {
	/** Bits of color of the output: 1 means none. */
	depth: number;
	width: number;
}

/** Feed and user text could carry escape sequences that move the cursor or rewrite the screen. */
export const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim();

// biome-ignore lint/suspicious/noControlCharactersInRegex: it matches our own color codes
const ANSI = /\x1b\[[\d;]*m/g;
const size = (text: string) => [...text.replace(ANSI, "")].length;
const pad = (text: string, width: number) => text + " ".repeat(Math.max(0, width - size(text)));

/** Wraps on spaces without breaking color codes. `indent` starts every line after the first. */
function wrap(text: string, width: number, indent: string): string {
	const lines = [""];
	for (const word of text.split(" ")) {
		const line = lines[lines.length - 1];
		if (size(line) && size(line) + 1 + size(word) > width) lines.push(indent + word);
		else lines[lines.length - 1] = line ? `${line} ${word}` : word;
	}
	return lines.join("\n");
}

const rgb = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) : [85, 85, 85]);

export function painter({ depth }: Style) {
	const on = depth > 1;
	const code = (open: string) => (text: string) => (on ? `\x1b[${open}m${text}\x1b[0m` : text);
	const cell = (n: number) => Math.round((n / 255) * 5);
	const color = (hex: string, layer: 38 | 48) => {
		const [r, g, b] = rgb(hex);
		return depth >= 24 ? `${layer};2;${r};${g};${b}` : `${layer};5;${16 + 36 * cell(r) + 6 * cell(g) + cell(b)}`;
	};
	return {
		bold: code("1"), dim: code("2"), live: code("1;32"), warn: code("33"),
		ink: (hex: string, text: string) => (depth >= 8 ? code(color(hex, 38))(text) : text),
		badge(route: string, hex: string) {
			if (depth < 8) return on ? code("7;1")(` ${clean(route)} `) : `[${clean(route)}]`;
			const [r, g, b] = rgb(hex).map((n) => (n / 255) ** 2.2);
			return code(`1;${color(hex, 48)};${0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "38;5;16" : "38;5;231"}`)(` ${clean(route)} `);
		},
	};
}
type Paint = ReturnType<typeof painter>;

function state(p: Paint, r: Freshness): string {
	if (r.status === "live") return p.live(`● En vivo${r.at ? `, datos de las ${hour(r.at)}` : ""}`);
	return p.warn(r.status === "stale" ? `○ Datos en vivo atrasados${r.at ? ` (última señal ${hour(r.at)})` : ""}. Horarios programados` : "○ Horarios programados, sin datos en vivo");
}

const places = (p: Paint, list: Place[]) => {
	const width = Math.max(...list.map((x) => size(clean(x.name))));
	return list.map((x) => `  ${pad(clean(x.name), width)}  ${p.dim(clean(x.detail))}  ${p.dim(x.id)}`);
};

const rides = (o: TripOption) => o.legs.filter((leg): leg is RideLeg => leg.type === "ride");

function diagram(p: Paint, style: Style, plan: TripPlan, o: TripOption): string[] {
	const out: string[] = [];
	const row = (time: string, rail: string, text: string) => out.push(...wrap(`  ${pad(time, 5)}  ${rail}  ${text}`.replace(/ {2}/g, " \u00a0"), style.width, `         ${rail === "●" || rail.includes("●") ? " " : rail}  `).replace(/\u00a0/g, " ").split("\n"));
	const stop = (s: StopRef) => `${p.bold(clean(s.name))}${where(s) ? `  ${p.dim(where(s))}` : ""}`;
	row(o.departs, "○", p.bold(clean(plan.origin.name)));
	for (const leg of o.legs) {
		if (leg.type === "walk") {
			row("", p.dim("┊"), p.dim(leg.transfer && leg.from === leg.to ? `Cambia de paradero o vagón, ${leg.min} min` : `Camina ${leg.min} min (${leg.meters} m)`));
			continue;
		}
		const dot = p.ink(leg.color, "●");
		const rail = p.ink(leg.color, "┃");
		row(leg.departs, dot, stop(leg.board));
		row("", rail, `${p.badge(leg.route, leg.color)} hacia ${clean(leg.headsign)}`);
		if (leg.live?.length && leg.basis === "scheduled") row("", rail, p.dim(`Programado a las ${leg.departs}`));
		row("", rail, leg.live?.length ? `${p.live("En vivo:")} ${leg.live.map((a) => (a.min <= 0 ? "llegando" : `en ${a.min} min`)).join(", ")}` : p.dim(`Programado a las ${leg.departs}`));
		row("", rail, p.dim(`${plural(leg.stops.length - 1, "parada")}, ${leg.min} min`));
		for (const a of leg.alerts ?? []) row("", rail, p.warn(`Aviso: ${clean(a.title)}. ${clean(a.text)}`));
		row(leg.arrives, dot, stop(leg.alight));
	}
	row(o.arrives, "◉", p.bold(clean(plan.destination.name)));
	return out;
}

export function tripView(plan: TripPlan, style: Style, selected = 0): string {
	const p = painter(style);
	const out = [`${p.bold(clean(plan.origin.name))} → ${p.bold(clean(plan.destination.name))}`, p.dim(`Origen: ${clean(plan.origin.detail)} [${clean(plan.origin.id)}]`), p.dim(`Destino: ${clean(plan.destination.detail)} [${clean(plan.destination.id)}]`), state(p, plan.realtime), ""];
	const chosen = plan.options[selected];
	if (chosen) {
		const label = Math.max(...plan.options.map((o) => LABELS[o.label].length));
		plan.options.forEach((o, i) => {
			const signs = rides(o).map((r) => p.badge(r.route, r.color)).join(" ") || "A pie";
			const line = `${i === selected ? "▸" : " "} ${i + 1}  ${pad(LABELS[o.label], label)}  ${pad(`${o.durationMin} min`, 7)} ${o.departs} a ${o.arrives}  ${pad(`${o.walkMin} min a pie`, 12)}`;
			const text = i === selected ? p.bold(line) : line;
			out.push(...(size(line) + 2 + size(signs) > style.width ? [text, `     ${signs}`] : [`${text}  ${signs}`]));
		});
		out.push("");
		if (chosen.date) out.push(p.warn(`Sale el ${chosen.date}`), "");
		out.push(...diagram(p, style, plan, chosen), "");
		if (plan.options.length > 1) out.push(p.dim(`Otra opción: agrega --option ${selected === 0 ? 2 : 1}`));
	}
	for (const [title, list] of [["¿Sales de otro lugar? Usa su id como origen:", plan.originAlternatives], ["¿Vas a otro lugar? Usa su id como destino:", plan.destinationAlternatives]] as const)
		if (list.length) out.push("", title, ...places(p, list));
	const notices = plan.notices.filter((n) => !n.includes("puede ser varios lugares"));
	if (notices.length) out.push("", ...notices.map((n) => wrap(clean(n), style.width, "")));
	out.push("", ...plan.attribution.map((a) => p.dim(wrap(a, style.width, ""))));
	return out.join("\n");
}

export function placesView(query: string, list: Place[], style: Style): string {
	return list.length ? places(painter(style), list).join("\n") : `No encontré lugares para "${clean(query)}".`;
}

export function arrivalsView(r: Awaited<ReturnType<Transmilenio["arrivals"]>>, style: Style): string {
	const p = painter(style);
	const badges = r.arrivals.map((a) => p.badge(a.route, a.color));
	const width = Math.max(0, ...badges.map(size));
	const target = Math.max(0, ...r.arrivals.map((a) => size(clean(a.headsign))));
	const rows = r.arrivals.map((a, i) => {
		const min = a.basis === "live" ? p.live(pad(wait(a.min), 8)) : pad(wait(a.min), 8);
		return `  ${pad(badges[i], width)}  ${pad(clean(a.headsign), Math.min(target, Math.max(12, style.width - width - 34)))}  ${min}  ${p.dim(`${hour(a.at)} ${a.basis === "live" ? "en vivo" : "programado"}`)}`;
	});
	return [
		`${p.bold(clean(r.stop.name))}${where(r.stop) ? `  ${p.dim(where(r.stop))}` : ""}`, state(p, r.realtime), ...(r.notice ? [p.warn(r.notice)] : []), "",
		...(rows.length ? rows : ["  No hay buses en los próximos 90 minutos."]),
		...stopRoutes(r.routes).flatMap((line) => ["", p.dim(wrap(clean(line), style.width, ""))]),
		...(r.alternatives.length ? ["", "¿Buscabas otro paradero? Usa su id:", ...places(p, r.alternatives)] : []),
	].join("\n");
}

export function vehiclesView(route: string, { vehicles, realtime }: { vehicles: Vehicle[]; realtime: Freshness }, stops: Map<string, string>, style: Style): string {
	const p = painter(style);
	if (!vehicles.length) return realtime.status === "live" ? `No hay buses de la ruta ${clean(route)} en la vía ahora.` : vehiclesText(vehicles, realtime, 0);
	const rows = vehicles.map((v) => {
		const next = v.nextStopId && stops.get(v.nextStopId);
		return `  ${p.badge(v.route, v.color)} ${v.headsign ? `hacia ${clean(v.headsign)}` : ""}${next ? `, próxima parada ${p.bold(clean(next))}` : ""}  ${p.dim(`${v.lat}, ${v.lon} a las ${hour(v.at)}`)}`;
	});
	const head = realtime.status === "live" ? state(p, realtime) : p.warn(`○ Posiciones atrasadas${realtime.at ? `, de las ${hour(realtime.at)}` : ""}`);
	return [p.bold(`${plural(vehicles.length, "bus", "buses")} en la vía`), head, "", ...rows].join("\n");
}

export function alertsView({ alerts, realtime }: { alerts: Alert[]; realtime: Freshness }, style: Style): string {
	const p = painter(style);
	if (!alerts.length || realtime.status !== "live") return alertsText(alerts, realtime).split("\n").map(clean).join("\n");
	return alerts.map((a) => `${p.warn("▲")} ${p.bold(clean(a.title))}${a.until ? p.dim(`  hasta las ${hour(a.until)}`) : ""}\n  ${wrap(clean(a.text), style.width - 2, "  ")}`).join("\n\n");
}
