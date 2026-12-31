import { tm } from "@/lib/core";
import { endpoint } from "@/lib/http";
import { queries } from "@/lib/schema";

// Typed text can be a home address, so only the rider's own browser may keep it.
export const GET = endpoint(queries.places, "private, max-age=300", async ({ q, limit }) => ({ places: await tm.searchPlaces(q, limit) }));
