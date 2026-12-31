import type { Place, RideLeg, System, TripOption } from "transmilenio";

/** The GTFS file paints every route in a pure primary. These are the same hues as the paint on the street. */
const PAINT: Record<string, string> = { ff0000: "#c8141d", "0000ff": "#0a4a9c", "00ff00": "#0b7a3b" };

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
	const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Background and text of a route badge, always at 4.5:1 or better. Feed colors are untrusted text. */
export function routePaint(color: string): { bg: string; ink: string } {
	const hex = color.replace("#", "").toLowerCase();
	const bg = PAINT[hex] ?? (/^[0-9a-f]{6}$/.test(hex) ? `#${hex}` : "#4d4d4d");
	return { bg, ink: 1.05 / (luminance(bg) + 0.05) >= 4.5 ? "#ffffff" : "#171717" };
}

export const SYSTEM: Record<System, string> = {
	trunk: "TransMilenio",
	feeder: "Alimentador",
	dual: "Dual",
	zonal: "SITP zonal",
	cable: "TransMiCable",
};

export const LABEL: Record<TripOption["label"], string> = {
	recommended: "La que más te sirve",
	fastest: "Llega antes",
	fewest_transfers: "Menos transbordos",
	least_walking: "La que menos camina",
	alternative: "Otra opción",
};

/** "17:05" to "5:05 p. m.". GTFS hours can pass 24 after midnight. */
export function clock(hhmm: string): string {
	const [h, m] = hhmm.split(":").map(Number);
	const h24 = h % 24;
	return `${h24 % 12 || 12}:${String(m).padStart(2, "0")} ${h24 < 12 ? "a." : "p."} m.`;
}

const BOGOTA = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const clockAt = (iso: string) => {
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? "" : clock(BOGOTA.format(d));
};

const DAY = new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
export const day = (date: string) => DAY.format(new Date(`${date}T12:00:00Z`));
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());

export function duration(min: number): string {
	const m = Math.round(min);
	return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

export const distance = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

export const transfers = (n: number) => (n === 0 ? "Sin transbordos" : n === 1 ? "1 transbordo" : `${n} transbordos`);

export function metersBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
	const rad = Math.PI / 180;
	const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
	return Math.hypot(x, (b.lat - a.lat) * rad) * 6_371_000;
}

export const rides = (o: TripOption) => o.legs.filter((l): l is RideLeg => l.type === "ride");

/** `StopRef` has the bare GTFS id. Everything that takes a place wants "stop:<id>". */
export const stopPlace = (s: { id: string }) => `stop:${s.id}`;
export const slug = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** "/estacion/calle-72-10023". The id at the end finds the stop: names repeat and change. */
export const stopHref = (s: { id: string; name: string }) => `/estacion/${[slug(s.name), encodeURIComponent(s.id)].filter(Boolean).join("-")}`;
export const stopId = (param: string) => param.replace(/^stop:/, "").split("-").at(-1)!.slice(0, 40);
/** "/ruta/b11": the code on the bus, which is what people search for. */
export const routeHref = (code: string) => `/ruta/${encodeURIComponent(code.toLowerCase())}`;

/** Link to the same trip with one end replaced by the reading the rider meant. */
export function tripHref(from: Pick<Place, "id" | "name">, to: Pick<Place, "id" | "name">, when?: { date: string; time: string }): string {
	const q = new URLSearchParams({ de: from.name, a: to.name, o: from.id, d: to.id });
	if (when) {
		q.set("salida", "hora");
		q.set("fecha", when.date);
		q.set("hora", when.time);
	}
	return `/?${q}`;
}

/** The same trip keeps its key when its times change. */
export const optionKey = (o: TripOption) => rides(o).map((r) => `${r.routeId}@${r.board.id}`).join(">") || "walk";

/** The course of a bus in Google Maps. It takes 9 points between the ends, so the streets in between are its own guess. */
export function googleMapsRoute(stops: { lat: number; lon: number }[]): string {
	const at = (s: { lat: number; lon: number }) => `${s.lat},${s.lon}`;
	const inner = stops.slice(1, -1);
	const n = Math.min(9, inner.length);
	const waypoints = Array.from({ length: n }, (_, i) => at(inner[Math.floor(((i + 0.5) * inner.length) / n)])).join("|");
	return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", origin: at(stops[0]), destination: at(stops.at(-1)!), ...(waypoints ? { waypoints } : {}), travelmode: "driving" })}`;
}
export const googleMapsPlace = (s: { lat: number; lon: number }) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `${s.lat},${s.lon}` })}`;
