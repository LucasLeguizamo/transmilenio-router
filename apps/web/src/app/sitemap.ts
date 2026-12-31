import type { MetadataRoute } from "next";
import { tm } from "@/lib/core";
import { routeHref, stopHref, stopId } from "@/lib/format";
import { siteUrl } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const base = await siteUrl();
	const { stations, routes } = await tm.network();
	const paths = ["/", "/mapa", "/rutas", "/estaciones", "/agentes", ...stations.map((s) => stopHref({ ...s, id: stopId(s.id) })), ...routes.map((r) => routeHref(r.route))];
	return paths.map((p) => ({ url: base + p }));
}
