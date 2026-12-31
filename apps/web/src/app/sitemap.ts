import type { MetadataRoute } from "next";
import { tm } from "@/lib/core";
import { stopHref } from "@/lib/format";
import { siteUrl } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const base = await siteUrl();
	const { stations, routes } = await tm.network();
	const paths = ["/", "/agentes", ...stations.map((s) => stopHref({ id: s.id.replace("stop:", "") })), ...routes.map((r) => `/ruta/${encodeURIComponent(r.routeId)}`)];
	return paths.map((p) => ({ url: base + p }));
}
