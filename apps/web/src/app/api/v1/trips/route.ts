import { tm } from "@/lib/core";
import { answer, endpoint, fail } from "@/lib/http";
import { queries, tripBody } from "@/lib/schema";

// Places can be somebody's home: trips are never kept by a shared cache.
const PRIVATE = "private, no-store";
const MAX_BODY = 2_000;

export const GET = endpoint(queries.trips, PRIVATE, (q) => tm.planTrip(q));

export async function POST(request: Request) {
	if (Number(request.headers.get("content-length") ?? MAX_BODY + 1) > MAX_BODY) return fail("bad_request", "Body too large");
	const parsed = tripBody.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return fail("bad_request", "Send origin and destination as JSON");
	return answer(PRIVATE, () => tm.planTrip(parsed.data));
}
