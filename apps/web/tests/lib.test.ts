import { describe, expect, it } from "vitest";
import { clock, clockAt, distance, duration, googleMapsRoute, routeHref, routePaint, stopHref, stopId, tripHref } from "@/lib/format";
import { publicError } from "@/lib/http";
import { mapHref, parseMap } from "@/lib/map";
import { findRoutes } from "@/components/RoutePicker";
import { openApi, parsePage, queries } from "@/lib/schema";

const lum = (hex: string) => {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe("format", () => {
	it("keeps route badges readable on any feed color", () => {
		for (const c of ["#ff0000", "0000FF", "#00ff00", "#ffd100", "#e30613", "#00aeef", "#ffffff", "#000000", "red;}", ""]) {
			const { bg, ink } = routePaint(c);
			const [a, b] = [lum(bg), lum(ink)].sort((x, y) => y - x);
			expect((a + 0.05) / (b + 0.05), c).toBeGreaterThanOrEqual(4.5);
		}
	});
	it("speaks 12-hour Bogotá time", () => {
		expect(clock("00:05")).toBe("12:05 a. m.");
		expect(clock("12:30")).toBe("12:30 p. m.");
		expect(clock("25:10")).toBe("1:10 a. m.");
		expect(clockAt("2026-10-27T22:32:00Z")).toBe("5:32 p. m.");
		expect(clockAt("nonsense")).toBe("");
	});
	it("gives every route and stop one readable address", () => {
		expect([routeHref("B11"), routeHref("6-5C")]).toEqual(["/ruta/b11", "/ruta/6-5c"]);
		expect(stopHref({ id: "10023", name: "Av. Jiménez - CL 13" })).toBe("/estacion/av-jimenez-cl-13-10023");
		for (const id of ["10023", "cable_tunal"]) for (const param of [id, `stop:${id}`, stopHref({ id, name: "Calle 72" }).slice(10)]) expect(stopId(param)).toBe(id);
	});
	it("shares a map with the same routes and layers", () => {
		const read = (href: string) => parseMap(Object.fromEntries(new URL(href, "https://x.co").searchParams), ["B11", "291", "6-5C"], ["Suba"]);
		const view = { on: ["zonal", "buses"] as const, routes: ["B11", "6-5C"], area: "Suba" };
		expect(read(mapHref({ ...view, on: [...view.on] }))).toEqual(view);
		expect(read(mapHref({ on: [], routes: [], area: "" })).on).toEqual([]);
		expect(read("/mapa").on).toEqual(["trunk", "cable", "portals", "stations"]);
		expect(read("/mapa?rutas=b11,nope,B11&localidad=x")).toEqual({ on: [], routes: ["B11"], area: "" });
	});
	it("suggests routes by code, then by where they go", () => {
		const routes = ["B1:Portal Norte", "B12:P. Norte", "291:Suba Américas", "C25:Portal Suba"].map((r) => ({ route: r.split(":")[0], name: r.split(":")[1], color: "" }));
		const codes = (q: string) => findRoutes(routes, q).map((r) => r.route);
		expect([codes("b1"), codes("americas"), codes("suba"), codes("su"), codes(" ")]).toEqual([["B1", "B12"], ["291"], ["291", "C25"], [], []]);
	});
	it("fits a route in the points that Google Maps accepts", () => {
		const q = new URL(googleMapsRoute(Array.from({ length: 102 }, (_, i) => ({ lat: 4 + i / 1000, lon: -74 })))).searchParams;
		expect([q.get("origin"), q.get("destination")]).toEqual(["4,-74", "4.101,-74"]);
		expect(q.get("waypoints")!.split("|")).toHaveLength(9);
		expect(new URL(googleMapsRoute([{ lat: 4, lon: -74 }, { lat: 5, lon: -74 }])).searchParams.has("waypoints")).toBe(false);
	});
	it("rounds durations and distances", () => {
		expect([duration(44.4), duration(60), duration(95)]).toEqual(["44 min", "1 h", "1 h 35 min"]);
		expect([distance(3), distance(412), distance(1240)]).toEqual(["10 m", "410 m", "1,2 km"]);
	});
	it("keeps the chosen time when a place is corrected", () => {
		const href = tripHref({ id: "poi:1", name: "San Felipe" }, { id: "poi:3", name: "Santa Fe" }, { date: "2026-10-27", time: "17:30" });
		expect(parsePage(Object.fromEntries(new URLSearchParams(href.slice(2))))).toEqual({ de: "San Felipe", a: "Santa Fe", o: "poi:1", d: "poi:3", salida: "hora", fecha: "2026-10-27", hora: "17:30" });
	});
});

describe("input limits", () => {
	it("treats a malformed shared link as an empty one", () => {
		expect(parsePage({ de: "x".repeat(500), a: ["Suba", "Usme"], hora: "99:99", fecha: "2026-02-31", salida: "nunca" })).toEqual({ de: "", a: "Suba", o: "", d: "", salida: "ahora", fecha: undefined, hora: undefined });
	});
	it("bounds what one request can ask for", () => {
		const bad = (r: { success: boolean }) => expect(r.success).toBe(false);
		bad(queries.trips.safeParse({ origin: "a", destination: "Suba" }));
		bad(queries.trips.safeParse({ origin: "Suba", destination: "Usme", maxTransfers: "9" }));
		bad(queries.places.safeParse({ q: "Suba", limit: "1000" }));
		bad(queries.vehicles.safeParse({}));
		bad(queries.vehicles.safeParse({ routes: "1,2,3,4,5,6,7" }));
		bad(queries.vehicles.safeParse({ bbox: "-75,4,-73,5" }));
		bad(queries.vehicles.safeParse({ bbox: "-74.1,4.6,oops,4.7" }));
		expect(queries.vehicles.parse({ routes: "B16, B16,KA334" })).toEqual({ routes: ["B16", "KA334"], limit: 150 });
	});
});

it("shows rider errors and hides internal ones", () => {
	const rider = Object.assign(new Error("No encontramos «Xyz»."), { name: "TripError", code: "place_not_found" });
	expect(publicError(rider)).toEqual({ code: "not_found", message: "No encontramos «Xyz»." });
	const secret = publicError(new Error("ENOENT /srv/data"));
	expect(secret.code).toBe("unavailable");
	expect(secret.message).not.toContain("ENOENT");
});

it("documents every endpoint with its real limits", () => {
	const doc = openApi("https://example.com");
	expect(Object.keys(doc.paths)).toEqual(["trips", "places", "arrivals", "vehicles", "alerts", "map"].map((p) => `/api/v1/${p}`));
	const trips = doc.paths["/api/v1/trips"].get as { parameters: { name: string; required: boolean; schema: object }[] };
	expect(trips.parameters.filter((p) => p.required).map((p) => p.name)).toEqual(["origin", "destination"]);
	expect(trips.parameters[0].schema).toMatchObject({ type: "string", maxLength: 120 });
});
