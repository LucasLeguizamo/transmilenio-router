import { mcp } from "@/lib/mcp";

const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";

/** The same view that Claude or ChatGPT draw in the chat, read from our own MCP server. */
export async function GET(request: Request) {
	const rpc = { jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "ui://transmilenio/trip.html" } };
	const response = await mcp.fetch(
		new Request(new URL("/api/mcp", request.url), {
			method: "POST",
			headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
			body: JSON.stringify(rpc),
		}),
	);
	const { result } = JSON.parse((await response.text()).replace(/^[\s\S]*?(?=\{)/, "")) as { result: { contents: { text: string }[] } };
	return new Response(result.contents[0].text, {
		headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": CSP, "X-Frame-Options": "SAMEORIGIN", "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=3600" },
	});
}
