import { fleet } from "@/lib/core";
import { endpoint, LIVE } from "@/lib/http";
import { queries } from "@/lib/schema";

export const GET = endpoint(queries.vehicles, LIVE, async ({ routes, bbox, limit }) => {
	const { vehicles, realtime } = await fleet(routes ?? [], bbox);
	return { vehicles: vehicles.slice(0, limit), total: vehicles.length, realtime };
});
