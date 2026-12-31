import type { Transmilenio } from "transmilenio";
import { expect, it, vi } from "vitest";
import { createFixture } from "./fixture";

const tm = vi.hoisted(() => ({}) as Transmilenio);
Object.assign(tm, createFixture());
vi.mock("transmilenio", () => ({ createTransmilenio: () => tm }));
const { GET, POST } = await import("@/app/api/mcp/route");

const post = (body: string) =>
	POST(new Request("http://localhost/api/mcp", { method: "POST", body, headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "Content-Length": String(body.length) } }));
const call = (method: string, params = {}) => ({ jsonrpc: "2.0", id: 1, method, params });
const read = async (r: Response) => JSON.parse((await r.text()).replace(/^[\s\S]*?(?=\{)/, ""));

it("plans the golden case over Streamable HTTP", async () => {
	const { result } = await read(await post(JSON.stringify(call("tools/call", { name: "plan_trip", arguments: { origin: "San Felipe", destination: "Centro Comercial Santa Fe" } }))));
	expect(result.structuredContent.destination.lat).toBeCloseTo(4.7625, 2);
	expect(result.structuredContent.destinationAlternatives[0].name).toBe("Santa Fe");
});

it("refuses batches, oversized bodies and broken JSON before doing any work", async () => {
	const spy = vi.spyOn(tm, "planTrip");
	expect((await post(JSON.stringify(Array(200).fill(call("tools/list"))))).status).toBe(400);
	expect((await post(JSON.stringify(call("tools/call", { name: "plan_trip", arguments: { origin: "x".repeat(40_000), destination: "Suba" } })))).status).toBe(413);
	expect((await post("{")).status).toBe(400);
	expect(GET().status).toBe(405);
	expect(spy).not.toHaveBeenCalled();
});

it("serves each view with its own script and styles", async () => {
	const [trip, arrivals] = await Promise.all(
		["trip", "arrivals"].map(async (name) => (await read(await post(JSON.stringify(call("resources/read", { uri: `ui://transmilenio/${name}.html` }))))).result.contents[0].text as string),
	);
	expect(trip).not.toBe(arrivals);
	for (const html of [trip, arrivals]) {
		expect(html).toContain("--bg:");
		expect(html).toContain("ui/initialize");
	}
});
