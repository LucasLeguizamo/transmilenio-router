import { MAX_BODY, mcp } from "@/lib/mcp";

export const maxDuration = 30;

// Public, read-only data and no credentials: any origin may call, as with the JSON API.
const CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Methods": "POST, OPTIONS",
	"Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name",
	"Access-Control-Expose-Headers": "Mcp-Session-Id",
};

const refuse = (status: number, code: number, message: string, headers = {}) =>
	Response.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status, headers: { ...CORS, ...headers } });

export async function POST(request: Request) {
	if (!(Number(request.headers.get("content-length")) <= MAX_BODY)) return refuse(413, -32600, "Request body too large");
	const body = await request.text();
	if (body.length > MAX_BODY) return refuse(413, -32600, "Request body too large");
	let parsedBody: unknown;
	try {
		parsedBody = JSON.parse(body);
	} catch {
		return refuse(400, -32700, "Parse error");
	}
	// A batch would turn one request into hundreds of trips. Current protocol versions do not have them.
	if (Array.isArray(parsedBody)) return refuse(400, -32600, "Batches are not supported");
	const response = await mcp.fetch(new Request(request.url, { method: "POST", headers: request.headers, body }), { parsedBody });
	const headers = new Headers(response.headers);
	for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
	headers.set("Cache-Control", "no-store");
	return new Response(response.body, { status: response.status, headers });
}

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
export const GET = () => refuse(405, -32000, "Use POST (MCP Streamable HTTP)", { Allow: "POST, OPTIONS" });
