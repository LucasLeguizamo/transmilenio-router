/** Structured data for search engines. Names come from the feed: "<" is escaped so they cannot close the tag. */
export function JsonLd({ data }: { data: object }) {
	return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c") }} />;
}

/** The path to a page, from the home. `trail` is [name, absolute URL]. */
export const breadcrumbs = (trail: [string, string][]) => ({
	"@type": "BreadcrumbList",
	itemListElement: trail.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
});
