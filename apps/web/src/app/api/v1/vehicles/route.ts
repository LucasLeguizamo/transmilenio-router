import { tm } from "@/lib/core";
import { endpoint, LIVE } from "@/lib/http";
import { queries } from "@/lib/schema";

export const GET = endpoint(queries.vehicles, LIVE, async ({ routes, bbox, limit }) => {
	const found = await Promise.all((routes ?? [undefined]).map((route) => tm.vehicles({ route, bbox })));
	const vehicles = [...new Map(found.flatMap((f) => f.vehicles).map((v) => [v.id, v])).values()];
	return { vehicles: vehicles.slice(0, limit), total: vehicles.length, realtime: found[0].realtime };
});
