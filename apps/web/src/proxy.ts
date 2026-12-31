import { NextResponse, type NextRequest } from "next/server";

const TILES = "https://tiles.openfreemap.org";
const dev = process.env.NODE_ENV === "development";

export function proxy(request: NextRequest) {
	try {
		decodeURIComponent(request.nextUrl.pathname);
	} catch {
		return new NextResponse("Dirección no válida.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
	}
	const nonce = btoa(crypto.randomUUID());
	const csp = [
		"default-src 'self'",
		`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
		"style-src 'self' 'unsafe-inline'",
		`img-src 'self' data: blob: ${TILES}`,
		`connect-src 'self' ${TILES}${dev ? " ws:" : ""}`,
		"worker-src 'self' blob:",
		"font-src 'self'",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'",
	].join("; ");
	const headers = new Headers(request.headers);
	headers.set("x-nonce", nonce);
	headers.set("Content-Security-Policy", csp);
	const response = NextResponse.next({ request: { headers } });
	response.headers.set("Content-Security-Policy", csp);
	return response;
}

export const config = { matcher: ["/((?!api/|_next/|agentes/vista|.*\\.(?:ico|png|jpe?g|svg|webp|webmanifest|txt|xml|woff2|js|css|map)$|opengraph-image).*)"] };
