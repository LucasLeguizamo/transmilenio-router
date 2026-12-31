import { tm } from "@/lib/core";
import { endpoint, LIVE } from "@/lib/http";
import { queries } from "@/lib/schema";

export const GET = endpoint(queries.arrivals, LIVE, ({ stop, ...opts }) => tm.arrivals(stop, opts));
