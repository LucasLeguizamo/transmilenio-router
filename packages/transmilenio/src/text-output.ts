// Plain Spanish text of every answer: what an agent reads out loud and hosts without a UI show.
import type { routeSummary } from "./summary.ts";
import type { Alert, Freshness, Place, RideLeg, StopRef, Transmilenio, TripOption, TripPlan, Vehicle } from "./contract.ts";

export const LABELS: Record<TripOption["label"], string> = {
	recommended: "Recomendada", fastest: "Llega antes", fewest_transfers: "Menos transbordos", least_walking: "Camina menos", alternative: "Otra opción",
};

export const hour = (iso: string) => iso.slice(11, 16);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const wait = (min: number) => (min <= 0 ? "llegando" : `${min} min`);

/** Where to stand: car and door in a station, stop code on the street. */
export const where = (s: StopRef) => (s.car ? `vagón ${s.car}${s.door ? `, puerta ${s.door}` : ""}` : s.code ? `paradero ${s.code}` : "");
const place = (s: StopRef) => `${s.name}${where(s) ? ` (${where(s)})` : ""}`;

export const freshness = (r: Freshness) =>
	r.status === "live" ? `Datos en vivo${r.at ? ` de las ${hour(r.at)}` : ""}${r.source === "croma" ? " (Croma)" : ""}.`
	: r.status === "stale" ? `Los datos en vivo están atrasados${r.at ? ` (última señal a las ${hour(r.at)})` : ""}: estos horarios son los programados.`
	: "Sin datos en vivo en este momento: estos horarios son los programados.";

const liveText = (ride: RideLeg) => (ride.live?.length ? `. Buses en vivo: ${ride.live.map((a) => (a.min <= 0 ? "llegando" : `en ${a.min} min`)).join(", ")}` : "");

const listPlaces = (list: Place[]) => list.map((p) => `- ${p.name} (${p.detail}) [${p.id}]`);

export function optionText(o: TripOption, i: number): string[] {
	const lines = [`${i + 1}. ${LABELS[o.label]}: ${o.durationMin} min, sales ${o.departs} y llegas ${o.arrives}${o.basis === "live" ? ", según los buses en vivo" : ""}${o.date ? ` del ${o.date}` : ""}. ${o.transfers ? plural(o.transfers, "transbordo") : "Sin transbordos"}, ${o.walkMin} min a pie.`];
	for (const leg of o.legs) {
		if (leg.type === "walk") lines.push(leg.transfer && leg.from === leg.to ? `   - Cambia de paradero o vagón en ${leg.to} (${leg.min} min)` : `   - Camina ${leg.min} min hasta ${leg.to}`);
		else {
			lines.push(`   - Toma ${leg.route} hacia ${leg.headsign} en ${place(leg.board)} a las ${leg.departs} (${leg.basis === "live" ? "en vivo" : "programado"}); baja en ${leg.alight.name} a las ${leg.arrives} (${plural(leg.stops.length - 1, "parada")})${liveText(leg)}`);
			for (const a of leg.alerts ?? []) lines.push(`     Aviso: ${a.title}. ${a.text}`);
		}
	}
	return lines;
}

export function tripText(p: TripPlan): string {
	const out = [`Origen: ${p.origin.name} (${p.origin.detail}) [${p.origin.id}]`, `Destino: ${p.destination.name} (${p.destination.detail}) [${p.destination.id}]`, `Viaje el ${p.date} desde las ${p.time}.${p.options.some((o) => o.basis === "live") ? "" : " Horarios del itinerario programados."}`];
	for (const [name, list] of [["origen", p.originAlternatives], ["destino", p.destinationAlternatives]] as const)
		if (list.length) out.push("", `Si el ${name} es otro lugar, pide el viaje de nuevo con su id:`, ...listPlaces(list));
	p.options.forEach((o, i) => { out.push("", ...optionText(o, i)); });
	out.push("", ...p.notices.filter((n) => !n.includes("puede ser varios lugares")));
	if (p.realtime.status !== "unavailable") out.push(freshness(p.realtime));
	out.push(p.attribution.join(". "));
	return out.join("\n");
}

export function placesText(query: string, list: Place[]): string {
	return list.length ? [`Lugares para "${query}":`, ...listPlaces(list)].join("\n") : `No encontré lugares para "${query}".`;
}

/** Codes of the routes of a stop, each one once. */
export const stopRoutes = (routes: { route: string }[]) => (routes.length ? [`Rutas que paran aquí: ${[...new Set(routes.map((r) => r.route))].join(", ")}.`] : []);

export function arrivalsText({ stop, arrivals, routes, realtime, alternatives, notice }: Awaited<ReturnType<Transmilenio["arrivals"]>>): string {
	const rows = arrivals.map((a) => `- ${a.route} hacia ${a.headsign}: ${wait(a.min)} (${hour(a.at)}, ${a.basis === "live" ? "en vivo" : "programado"})`);
	return [
		`Próximos buses en ${place(stop)} [stop:${stop.id}]:`,
		...(alternatives.length ? ["Otros paraderos con nombre parecido:", ...listPlaces(alternatives)] : []),
		"", freshness(realtime), ...(notice ? [notice] : []), ...(rows.length ? rows : ["No hay buses en los próximos 90 minutos."]),
		...stopRoutes(routes),
	].join("\n");
}

export function vehiclesText(vehicles: Vehicle[], realtime: Freshness, total: number): string {
	if (!vehicles.length) {
		if (realtime.status === "live") return "No hay buses reportando su posición en esta consulta.";
		if (realtime.status === "stale") return "Los datos de posiciones están atrasados. No hay posiciones para esta consulta.";
		return "No hay posiciones de buses disponibles en este momento.";
	}
	const rows = vehicles.map((v) => `- ${v.route}${v.headsign ? ` hacia ${v.headsign}` : ""}: ${v.lat}, ${v.lon} (${hour(v.at)})`);
	return [`${plural(total, "bus", "buses")} en la vía${total > vehicles.length ? `, muestro ${vehicles.length}` : ""}:`, ...rows, realtime.status === "live" ? freshness(realtime) : `Las posiciones están atrasadas${realtime.at ? `: son de las ${hour(realtime.at)}` : ""}.`].join("\n");
}

export function alertsText(alerts: Alert[], realtime: Freshness): string {
	if (realtime.status === "unavailable") return "No pude consultar los avisos del servicio en este momento.";
	if (!alerts.length && realtime.status === "live") return "No hay avisos vigentes en los datos oficiales.";
	const rows = alerts.map((a) => `- ${a.title}. ${a.text}${a.until ? ` Hasta las ${hour(a.until)}.` : ""}`);
	if (realtime.status === "stale") rows.unshift("Los datos de avisos están atrasados.");
	return rows.join("\n");
}

export function routeText(route: ReturnType<typeof routeSummary>): string {
	return [
		`Ruta ${route.route}: ${route.name}. Recorridos representativos según los horarios publicados. Algunas variantes pueden pasar por otras paradas.`,
		...route.directions.flatMap((direction) => [
			"", `Hacia ${direction.headsign} (${direction.stops.length} paradas):`,
			...direction.stops.map((stop, i) => `${i + 1}. ${place(stop)} [stop:${stop.id}]`),
		]),
		"", "Datos: TransMilenio S.A. (CC-BY-SA-4.0).",
	].join("\n");
}
