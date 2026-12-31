import { createTransmilenio, type Freshness, type Transmilenio, type Vehicle } from "transmilenio";

/** One instance per process: it holds the network index and the 15 s cache of the live feeds. */
const shared = globalThis as { tm?: Transmilenio };
export const tm = (shared.tm ??= createTransmilenio({ cromaApiKey: process.env.CROMA_API_KEY || undefined }));

/** Buses of several routes in one answer. */
export async function fleet(routes: string[], bbox?: [number, number, number, number]): Promise<{ vehicles: Vehicle[]; realtime: Freshness }> {
	const found = await Promise.all((routes.length ? routes : [undefined]).map((route) => tm.vehicles({ route, bbox })));
	return { vehicles: [...new Map(found.flatMap((f) => f.vehicles).map((v) => [v.id, v])).values()], realtime: found[0].realtime };
}
