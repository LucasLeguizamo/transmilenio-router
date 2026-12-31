import { openApi } from "@/lib/schema";

export const GET = (request: Request) =>
	Response.json(openApi(new URL(request.url).origin), { headers: { "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });
