import { beforeEach, expect, it, vi } from "vitest";
import type { Transmilenio } from "transmilenio";
import { createFixture } from "./fixture";

const tm = vi.hoisted(() => ({}) as Transmilenio);
Object.assign(tm, createFixture());
vi.mock("transmilenio", () => ({ createTransmilenio: () => tm }));

const trips = await import("@/app/api/v1/trips/route");
const arrivals = await import("@/app/api/v1/arrivals/route");
const vehicles = await import("@/app/api/v1/vehicles/route");

const url = (path: string) => new Request(`http://localhost/api/v1/${path}`);
beforeEach(() => vi.restoreAllMocks());

it("plans the golden case and keeps it out of shared caches", async () => {
	const res = await trips.GET(url("trips?origin=San+Felipe&destination=Centro+Comercial+Santa+Fe"));
	expect(res.status).toBe(200);
	expect(res.headers.get("cache-control")).toBe("private, no-store");
	const plan = await res.json();
	expect(plan.destination.lat).toBeCloseTo(4.7625, 3);
	expect(plan.destinationAlternatives[0].name).toBe("Santa Fe");
});

it("takes a rider's position in the body, bounded", async () => {
	const post = (body: string, length = body.length) =>
		trips.POST(new Request("http://localhost/api/v1/trips", { method: "POST", body, headers: { "content-length": String(length) } }));
	expect((await post(JSON.stringify({ origin: "point:4.66,-74.06", destination: "poi:2" }))).status).toBe(200);
	expect((await post("{")).status).toBe(400);
	expect((await post(JSON.stringify({ origin: "x".repeat(3000), destination: "Suba" }))).status).toBe(400);
});

it("answers every error in one shape, without internals", async () => {
	const bad = await arrivals.GET(url("arrivals"));
	expect(bad.status).toBe(400);
	expect((await bad.json()).error.code).toBe("bad_request");

	vi.spyOn(console, "error").mockImplementation(() => {});
	vi.spyOn(tm, "arrivals").mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1"));
	const down = await arrivals.GET(url("arrivals?stop=stop:7103"));
	expect(down.status).toBe(503);
	expect(down.headers.get("cache-control")).toBe("no-store");
	expect(await down.text()).not.toContain("ECONNREFUSED");
});

it("merges the buses of several routes without repeating any", async () => {
	const res = await vehicles.GET(url("vehicles?routes=12061,13271&limit=3"));
	const body = await res.json();
	expect(body.vehicles).toHaveLength(3);
	expect(body.total).toBe(4);
	expect(res.headers.get("cache-control")).toContain("s-maxage=10");
});
