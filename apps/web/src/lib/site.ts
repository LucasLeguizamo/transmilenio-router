import type { Metadata } from "next";
import { headers } from "next/headers";

/** Public origin: the production domain when the host sets it, or the one being visited. */
export async function siteUrl(): Promise<string> {
	// Always read, so no page is prerendered: its scripts need the nonce of each request.
	const visited = (await headers()).get("host");
	const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? visited ?? "localhost:3000";
	return `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
}

export const SITE = "¿Qué bus me sirve?";

/** Metadata of an indexable page. A page that sets openGraph drops the one of the layout, picture included, so it goes whole. */
export const pageMeta = (path: string, title: string, description: string): Metadata => ({
	title,
	description,
	alternates: { canonical: path },
	openGraph: { title, description, url: path, siteName: SITE, locale: "es_CO", type: "website", images: [{ url: "/opengraph-image.png", width: 1200, height: 630 }] },
});
