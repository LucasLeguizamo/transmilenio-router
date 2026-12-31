import { headers } from "next/headers";

/** Public origin: the production domain when the host sets it, or the one being visited. */
export async function siteUrl(): Promise<string> {
	const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? (await headers()).get("host") ?? "localhost:3000";
	return `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
}
