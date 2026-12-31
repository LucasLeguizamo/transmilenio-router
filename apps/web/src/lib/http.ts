import type { z } from "zod";

const STATUS = { bad_request: 400, not_found: 404, unavailable: 503 } as const;
type Code = keyof typeof STATUS;

export const fail = (code: Code, message: string) =>
	Response.json({ error: { code, message } }, { status: STATUS[code], headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });

const RIDER: Record<string, Code> = { place_not_found: "not_found", route_not_found: "not_found", invalid_input: "bad_request", out_of_range: "bad_request" };

/** Errors a rider can fix (`TripError` in the core) carry a code and a Spanish message. Anything else stays private. */
export function publicError(e: unknown): { code: Code; message: string } {
	const err = e as { name?: unknown; code?: unknown; message?: unknown } | null;
	const code = err?.name === "TripError" ? RIDER[String(err.code)] : undefined;
	return code ? { code, message: String(err?.message) } : { code: "unavailable", message: "No pudimos consultar los datos en este momento. Intenta de nuevo en un minuto." };
}

/** Validates the query, runs the lookup and answers with one error shape and one cache policy. */
export function endpoint<S extends z.ZodType>(schema: S, cache: string, run: (query: z.output<S>) => Promise<object>) {
	return async (request: Request) => {
		const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
		if (!parsed.success) return fail("bad_request", parsed.error.issues.map((i) => [i.path.join("."), i.message].filter(Boolean).join(": ")).join("; "));
		return answer(cache, () => run(parsed.data));
	};
}

export async function answer(cache: string, run: () => Promise<object>) {
	try {
		return Response.json(await run(), { headers: { "Cache-Control": cache, "Access-Control-Allow-Origin": "*" } });
	} catch (e) {
		const { code, message } = publicError(e);
		// The request is not logged: it can hold where a rider lives.
		if (code === "unavailable") console.error("api:", e instanceof Error ? e.name : "error");
		return fail(code, message);
	}
}

export const LIVE = "public, max-age=0, s-maxage=10, stale-while-revalidate=10";
