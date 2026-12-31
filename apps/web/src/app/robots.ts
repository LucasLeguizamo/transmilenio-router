import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default async function robots(): Promise<MetadataRoute.Robots> {
	return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${await siteUrl()}/sitemap.xml` };
}
