import { endpoint } from "@/lib/http";
import { mapLayer, mapRoutes } from "@/lib/layers";
import { queries } from "@/lib/schema";

/** Changes only with a new timetable, and that is a new deploy. */
const DAY = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400";

export const GET = endpoint(queries.map, DAY, ({ layer, routes }) => (layer ? mapLayer(layer) : mapRoutes(routes!)));
