import { tm } from "@/lib/core";
import { endpoint } from "@/lib/http";
import { queries } from "@/lib/schema";

export const GET = endpoint(queries.alerts, "public, max-age=0, s-maxage=60, stale-while-revalidate=60", async ({ limit, ...filter }) => {
	const { alerts, realtime } = await tm.alerts(filter);
	return { alerts: alerts.slice(0, limit), total: alerts.length, realtime };
});
